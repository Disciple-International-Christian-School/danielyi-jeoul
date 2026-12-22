# Weekly Ledger and Daily Operations — Implementation Checklist

**Language / 언어:** [English](IMPLEMENTATION_TODO.md) | [한국어](IMPLEMENTATION_TODO.ko.md)

## Priority operational issue

[December 21 handoff on post-cutoff cancellations](NOTICE_CANCELLATION_2026-12-21.md)

- [x] Implement author-only cancellation of new group penalties and test cutoff ordering on an isolated database.
- [x] Apply and verify the group RPCs in production (`20261221153115`).
- [x] Restore 24 evidenced historical groups as read-only receipts and verify unchanged source ledger, reflections, notices and merit allocations.
- [ ] Verify the first authorized live UI use.
- [ ] Check the next cutoff and scheduled entry intent. Preserve submission history.
- [x] Simulate merit reallocation and page counts for both scheduled entry scenarios.
- [x] Deploy same-day replay (`20261221225042`) and verify both lock orders. Complete the approved December 21 repair, restoring 14 net merits while preserving submissions. Live and preview lists matched.
- [x] Replay the 11 earlier cancellations across later cutoffs and inspect carryovers and settlement eligibility. See the incident handoff for the December 22 snapshot.
- [x] Apply the authorized earlier correction after the December 22 cutoff. Verify zero remaining spending on the 11 cancelled penalties. Removing one doubled obligation reduced each list by four pages. The two remaining merits are valid through December 24.
- [ ] Reproduce read load and timeouts during repeated cancellations and add regression coverage.

## Original cut-over checklist

Historical checklist for the October 26 cut-over: final secondary-school weekly balances through October 25 replace old events in official aggregation; daily events/automatic merits accumulate from October 26. Elementary data and original audit events are preserved. Later [reset](OPERATIONS_2026-10-27.md), [merit](DEPARTMENT_MERITS.md), and [rule](DISCIPLINE_RULES.md) decisions supersede the relevant initial state.

- [x] Preserve eight weeks/898 original rows, 873 linked balances, and 22 unlinked rows separately.
- [x] Apply weekly-ledger/source/revision/idempotent-import schema.
- [x] Exclude 170 superseded secondary events from official totals and historical reflections from current obligations.
- [x] Start the October 26 settlement; verify daily/weekly/term reads and elementary/current-day 40-event preservation.
- [x] Provide historical date/week reads, student trends, term totals, and inactive-student history.
- [x] Provide multi-tab XLSX import, preview, anomaly/partial-file rejection, and import history.
- [x] Require manual reasons, prevent retry duplication, and support recent-save undo.
- [x] Extend reflections to next-day 17:00; weekend occurrences to Monday 17:00; preserve legacy RPC compatibility.
- [x] Add page-local announcement drafting and print preview.
- [x] Fix new-department mode and verify automatic-award rerun/concurrency safety.
- [x] Compare source rules and application catalog; differences are in [history/backfill](HISTORY_AND_BACKFILL.md).
- [ ] Verify remote CI/production deployment for that feature rollout (local type/build and DB rule/permission checks were complete at this checkpoint).
- [ ] Perform authenticated device acceptance of entry, undo, import, student reads, and printing.

## Separate follow-ups

- [ ] Resolve five unlinked historical identities and review the original 100-point merit; preservation/review markers are complete.
- [ ] Decide catalog normalization and blank source scores; preserve existing items/manual entry meanwhile.
- [ ] Confirm new department rules/memberships; creation behavior is fixed.
- [ ] Confirm previously pending student Auth/PIN provisioning without committing identities or credentials.
- [ ] Confirm individual staff-account assignees.
- [ ] Connect the shared read API to SP/student dashboards; this feature covered DaS and the shared backend only.

## Teacher point entry (November 2026)
1. Verify staff identity, school-day calendar, point ledger and notice consumers.
2. Stage teacher requests, serialize cancellation and posting, and post once to the existing ledger.
3. Connect teacher forms, personal history and the discipline team's weekly report.
4. Rehearse SQL with rollback and run regression, type and build checks before rollout.

Teacher activity is grouped by entry date. Discipline uses the actual posting date.

Branch verification: phases 1–4 implemented. The applied migration is in
`supabase/migrations/20261124110151_teacher_points.sql`. The shared schema rehearsal was rolled back.
Disposable database tests cover duplicate submissions, concurrent cancellation and posting,
calendar changes, delayed jobs, retries and actor preservation. Browser checks use synthetic
teacher and student records. Team reports use the existing SEONDO console role.

- [x] Apply production migration `20261124110151_teacher_points` on November 24 and deploy the matching frontend. [PR #59](https://github.com/Disciple-International-Christian-School/danielyi-jeoul/pull/59)
- [x] Verify a registered teacher can sign in and load the student selector and personal history after the callback fix. [PR #60](https://github.com/Disciple-International-Christian-School/danielyi-jeoul/pull/60)
- [x] Verify the first production midnight run on November 25. The job succeeded with zero due entries.
- [ ] Verify the first real teacher entry posts once to the student ledger on its scheduled school day. See the [development journal](DEVELOPMENT_JOURNAL.md) for the rollout evidence.

## Find a pending reflection by name

On the reflection page, entering part of a student name shows pending records in the selected staff scope, including double submissions. An A or B suffix narrows the results. Staff can use the date and reason to choose the record to mark as submitted. Clearing the search restores the previous status tab.
