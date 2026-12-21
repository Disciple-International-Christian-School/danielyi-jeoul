import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
import { QueryClient, QueryObserver } from '@tanstack/react-query';
import { createClient } from '@supabase/supabase-js';

// Exercise the real PostgREST request builder and query cache without a school account.
const calls = [];
let affected = 1;
const supabase = createClient('https://fixture.invalid', 'test', {
  auth: { persistSession: false, autoRefreshToken: false },
  global: { fetch: async (url, options) => {
    calls.push({ url: new URL(url), method: options.method, body: options.body });
    if (url.toString().endsWith('/rpc/cancel_penalty_group')) {
      return new Response(JSON.stringify(affected), { status: 200, headers: { 'content-type': 'application/json' } });
    }
    return new Response(null, {
      status: options.method === 'PATCH' ? 204 : 200,
      headers: { 'content-range': '*/' + affected },
    });
  } },
});
const cache = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity, retry: false } } });
const source = readFileSync('src/lib/api.ts', 'utf8');
const js = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText;
const api = {};
vm.runInNewContext(js, {
  exports: api,
  require: name => name === './supabase' ? { supabase } : name === '@tanstack/react-query'
    ? { useQueryClient: () => cache, useMutation: options => options } : {},
});

affected = 2;
assert.equal(await api.countMatchingPoints(['a','b'], 'NEGATIVE', 'Example', 2, '2026-11-30'), 2);
const check = calls.pop();
assert.equal(check.method, 'HEAD');
assert.deepEqual(Object.fromEntries(check.url.searchParams), {
  select: 'id', recorded_at: 'eq.2026-11-30', type: 'eq.NEGATIVE', points: 'eq.2',
  item: 'eq.Example', deleted_at: 'is.null', superseded_by_import_id: 'is.null',
  core_student_id: 'in.(a,b)',
});

const counts = {};
const watch = queryKey => {
  const key = queryKey[0];
  counts[key] = 0;
  cache.setQueryData(queryKey, []);
  return new QueryObserver(cache, {
    queryKey, queryFn: async () => { counts[key]++; return []; },
  }).subscribe(() => {});
};
const unsubscribe = [
  watch(['students', 'sample']), watch(['point-records', { studentRef: 'sample' }]),
  watch(['discipline-history', 'sample']), watch(['discipline-roster']),
];
const inactive = [['seondo-notice', 'sample'], ['reflections'], ['point-records', {type: 'POSITIVE'}]];
for (const key of inactive) cache.setQueryData(key, []);
const cancel = api.useDeletePointRecord();
affected = 1;
for (let id=1; id<=16; id++) {
  await cancel.mutationFn({ id });
  await cancel.onSuccess();
}
assert.equal(calls.length, 16);
assert.ok(calls.every(c => c.method === 'PATCH' && c.url.searchParams.get('deleted_at') === 'is.null'));
assert.deepEqual(counts, { students: 16, 'point-records': 16, 'discipline-history': 16, 'discipline-roster': 0 });
for (const key of inactive) assert.equal(cache.getQueryState(key).isInvalidated, true);
affected = 0;
await assert.rejects(cancel.mutationFn({id: 1}), /취소를 확인하지 못했습니다/);
// One group, one server decision, one refresh per mounted query regardless of size.
calls.length = 0;
unsubscribe.push(watch(['penalty-groups','author','day']));
const batch = api.useCancelPenaltyGroup();
assert.equal(batch.retry, false);
const receipt = { id: '42', size: 16 };
affected = 16;
const previous = counts.students;
assert.equal(await batch.mutationFn(receipt), 16);
await batch.onSettled();
assert.equal(calls.length, 1);
assert.equal(calls[0].method, 'POST');
assert.equal(calls[0].url.pathname, '/rest/v1/rpc/cancel_penalty_group');
assert.deepEqual(JSON.parse(calls[0].body), { p_group_id: '42' });
assert.equal(counts.students, previous + 1);
assert.equal(counts['penalty-groups'], 1);
affected = 0;
assert.equal(await batch.mutationFn(receipt), 0);
affected = 1;
await assert.rejects(batch.mutationFn(receipt), /취소 결과를 확인하지 못했습니다/);
for (const stop of unsubscribe) stop();
cache.clear();
console.log('Point changes: duplicate check, 16 individual cancellations, one batch, cache refresh and stale write checks passed.');
