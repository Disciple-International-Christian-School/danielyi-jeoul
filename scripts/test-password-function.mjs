import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
const source = readFileSync('supabase/functions/change-admin-password/index.ts', 'utf8').replace(/^import .*;\n/gm, '');
const code = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText;
async function exercise({ active = true, valid = true, authStatus = 200, table = 'computer_supervisors', stateFails = false } = {}) {
  const calls = [];
  let handler;
  const client = { auth: { getUser: async () => ({ data: { user: valid ? { id: 'verified-user' } : null }, error: null }), updateUser: () => { throw Error('No SDK session'); } }, from(name) {
    const query = { select() { return query; }, eq() { return query; }, maybeSingle: async () => ({ data: name === table ? { id: 1, is_active: active } : null, error: null }), update(values) { calls.push({ kind: 'state', values }); return query; }, single: async () => ({ data: stateFails ? null : { id: 1 }, error: stateFails ? { message: 'failed' } : null }) };
    return query;
  } };
  vm.runInNewContext(code, { Response, Request, Date, JSON, createClient: () => client, Deno: { env: { get: key => ({ SUPABASE_URL: 'https://example.supabase.co', SUPABASE_ANON_KEY: 'public-key', SUPABASE_SERVICE_ROLE_KEY: 'server-only' })[key] }, serve: fn => { handler = fn; } }, fetch: async (url, options) => { calls.push({ kind: 'auth', url, options }); return new Response(JSON.stringify(authStatus === 200 ? { id: 'verified-user' } : { msg: 'Auth rejected password' }), { status: authStatus }); } });
  const response = await handler(new Request('https://function.test', { method: 'POST', headers: { Authorization: 'Bearer caller-token', 'Content-Type': 'application/json' }, body: JSON.stringify({ password: 'ExamplePassword1!' }) }));
  return { response, calls };
}
for (const table of ['admins', 'computer_supervisors']) {
  const { response, calls } = await exercise({ table });
  assert.equal(response.status, 200);
  assert.deepEqual(calls.map(c => c.kind), ['auth', 'state']);
  assert.equal(calls[0].url, 'https://example.supabase.co/auth/v1/user');
  assert.equal(calls[0].options.headers.Authorization, 'Bearer caller-token');
  assert.equal(calls[0].options.headers.apikey, 'public-key');
  assert.equal(calls[1].values.must_change_password, false);
}
for (const options of [{ active: false }, { valid: false }]) {
  const { response, calls } = await exercise(options);
  assert.ok([401, 403].includes(response.status)); assert.equal(calls.length, 0);
}
const rejected = await exercise({ authStatus: 400 });
assert.equal(rejected.response.status, 400); assert.equal(rejected.calls.length, 1);
const failed = await exercise({ stateFails: true });
assert.equal(failed.response.status, 500); assert.equal((await failed.response.json()).passwordChanged, true);
console.log('Password function: caller-token update, both profiles, denied callers and failure ordering passed.');
