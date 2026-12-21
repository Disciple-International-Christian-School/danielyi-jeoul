#!/usr/bin/env bash
# Only invoked by the isolated CI Postgres service.
set -euo pipefail
export PGHOST=localhost PGUSER=postgres
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
common="select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000100',true),set_config('test.role','lead',true),set_config('test.scope','ALL',true),set_config('test.today','2026-11-30',true);"
close="select private.seondo_notice_action_at(false,'2026-11-30 09:00+09');"
cancel="update public.point_records set deleted_at=now() where id=101;"
for order in cutoff-first cancel-first; do
  db="replay_${order//-/_}"
  createdb -T postgres "$db"
  psql -d "$db" -v ON_ERROR_STOP=1 -c BEGIN \
    -f supabase/migrations/20261209002252_optimize_frozen_seondo_notice_reads.sql \
    -f supabase/tests/fixtures/notice_cancellation_scope.sql \
    -f supabase/migrations/20261221225042_seondo_cancellation_reconciliation.sql \
    -f <(sed '/^-- Before cutoff/,$d' supabase/tests/notice_cancellation.sql) -c COMMIT
  if [[ $order == cutoff-first ]]; then first=$close; second=$cancel; else first=$cancel; second=$close; fi
  PGAPPNAME=replay-first psql -d "$db" -v ON_ERROR_STOP=1 -c "begin; $common $first select pg_sleep(6); commit;" >"$work/first" 2>&1 &
  a=$!
  ready=0
  for i in {1..50}; do
    if [[ $(psql -d "$db" -Atc "select count(*) from pg_stat_activity where application_name='replay-first' and wait_event='PgSleep'") == 1 ]]; then ready=1; break; fi
    sleep .1
  done
  if [[ $ready != 1 ]]; then cat "$work/first"; exit 1; fi
  PGAPPNAME=replay-second psql -d "$db" -v ON_ERROR_STOP=1 -c "begin; set local lock_timeout='15s'; $common $second commit;" >"$work/second" 2>&1 &
  b=$!
  blocked=0
  for i in {1..30}; do
    if [[ $(psql -d "$db" -Atc "select count(*) from pg_stat_activity where application_name='replay-second' and wait_event_type='Lock'") == 1 ]]; then blocked=1; break; fi
    sleep .1
  done
  wait "$a" || { cat "$work/first"; exit 1; }
  wait "$b" || { cat "$work/second"; exit 1; }
  [[ $blocked == 1 ]]
  expected=0
  if [[ $order == cutoff-first ]]; then expected=2; fi
  psql -d "$db" -v ON_ERROR_STOP=1 -c "begin; $common
    do \$\$ begin
      assert (select deleted_at is not null from public.point_records where id=101);
      assert private.seondo_merit_allocated(103)=2;
      assert (select pages from discipline.seondo_notice_entries where reflection_id=102)=0;
      assert not exists(select from discipline.seondo_merit_allocations where reflection_id=101);
      assert (select count(*) from discipline.seondo_cancellation_history)=$expected;
    end \$\$;
    $cancel
    do \$\$ begin assert (select count(*) from discipline.seondo_cancellation_history)=$expected; end \$\$;
    rollback;"
  dropdb "$db"
done
