# December 21, 2026 incident handoff — cancellations after notice cutoff

**Language / 언어:** [English](NOTICE_CANCELLATION_2026-12-21.md) | [한국어](NOTICE_CANCELLATION_2026-12-21.ko.md)

**Open. Read-only investigation and simulation completed.** Last checked around 22:46 KST on December 21 against `main` at `bfa107a`. This investigation made no changes to the ledger, submissions, published notices, allocations, functions or deployment. Josh has not approved production corrections.

## December 22 follow-up · 00:02 KST

[PR #91](https://github.com/Disciple-International-Christian-School/danielyi-jeoul/pull/91) reached Netlify production at `03251d0`. It adds duplicate warnings and single-record safeguards. The replay SQL is still a proposal. At 00:02 KST the latest cutoff was December 21. Check again before deciding on any correction. No student records were changed in this follow-up.

A single cancellation updates only the selected row. The cancelled rows came from two separate saves with the same occurrence date, reason and points. The activity log cannot establish the operator’s intent. Separately, the cutoff had already fixed the merit allocations. Even cancelling one complete group after cutoff would require a review of those allocations.

### Group cancellation · database rollout completed on December 22

- In **Demerit entry → Group history and cancellation**, choose the occurrence date, then verify the KST input timestamp, group number, class, count, reason and per-student points. Only the original discipline account can see and cancel its own in-scope groups for today or a future day. Clicking a button requires a second confirmation.
- The [applied migration](../supabase/migrations/20261221153115_group_penalty_cancellation.sql) saves exact point IDs inside the existing group writer. Cancellation covers new demerits only. Never infer older groups using time, date or reason alone. Leave historical and scheduled incident records untouched. A changed, partially cancelled, settled, submitted, allocated or frozen group requires review. Never work around a block by deleting its members individually.
- [Rollback tests](../supabase/tests/group_penalty_cancellation.sql) cover duplicate submissions, two identical groups, scope and ownership, stale members and frozen state. Local two-connection tests covered both cutoff orders and concurrent cancellations. Browser tests used simulated responses. The production schema rehearsal rolled back successfully, and the approved migration `20261221153115` was applied and recorded in the live ledger. The new history and cancellation RPCs passed SQL role probes, including denial of unknown group IDs. Anonymous execution and direct table access are denied.
- The author foreign key now matches the existing point ledger: retiring an account preserves its receipt with a null author. The new table was empty after migration, and no student records, old notices or allocations were modified. [PR #92](https://github.com/Disciple-International-Christian-School/danielyi-jeoul/pull/92) carries the UI and migration file. Check the published deploy and the first authorized real use. Preserve the group table if the UI must be rolled back. The separate replay proposal remains unapplied.

### Historical group receipts · December 22

The approved [historical receipt migration](../supabase/migrations/20261221154611_historical_penalty_groups.sql) restored 24 consistent pre-feature INSERT audit transactions with 425 original members. Each group receives a new receipt number. The historical parent request ID is unknown and remains null. The original audit transaction ID, timestamp, anchor audit ID, point IDs and student UUIDs are retained internally. A group required uniform original data, one distinct student and request ID per member, and an extant ledger record per audited insert. Seven older transactions without request IDs and 14 other transactions did not meet this criterion and were excluded.

The existing group history can show either a specific occurrence date or the latest 100 receipts. Historical receipts are read-only, even if every member is active. The original active discipline account can view its receipts within current scope. Class labels are a snapshot of the roster at restoration, since INSERT audit data does not contain original class placement. Three groups could not be assigned a single verified grade from that roster. For those groups the UI displays an unknown class and scope access uses every original student's current grade.

At application the historic groups contained 305 active and 120 cancelled records, with 5 fully cancelled and 6 partly cancelled groups. Point, reflection, notice and allocation fingerprints were identical before and after application. Production rollback rehearsal and post-apply role checks passed; [disposable tests](../supabase/tests/historical_penalty_groups.sql) verified two same-content groups, partial cancellation, missing request exclusion, date filtering, ownership, scope and continued live entry and cancellation. All 24 receipts are visible under the original authors’ current scopes. A mocked browser verified restored counts, read-only controls, recent and date filters, live cancellation controls and mobile width. No old point or allocation was restored, cancelled or edited. The separate replay proposal remains unapplied.

## Follow-up after 23:00 KST

**No production rollout.** At 23:01 the next cutoff had not occurred. The intent of the scheduled group remains unknown. After matching all 42 original page and allocation records, we projected the following group alone at 00:01 the next day, assuming no further inputs.

| Next-day group scenario | Visible records | Base pages | Merits used |
| --- | ---: | ---: | ---: |
| Separate event with existing allocations | 15 | 26 | 8 |
| Separate event after replaying the previous cancellations | 11 | 19 | 15 |
| Same event with the scheduled group excluded | 0 | 0 | 0 |

Excluding the remaining possible duplicate from the previous day leaves the second row unchanged. The comparison includes completed submissions. **The automatic correction proposal does not alter completed obligations.** The incident requires staff review and separate approval.

- Student detail no longer reads the school-wide notice for a card label. Group entry checks how many active records share the date, type, reason and value before saving. Concurrent submissions can still race.
- The [SQL proposal](../supabase/proposals/notice_cancellation.sql) stays outside migrations. When a new cancellation releases merits, it replays that student's same-day initial cutoff rows and journals the previous and revised pages and allocations. Pre-cutoff and unallocated cancellations keep existing behavior. Cancelling merits and bulk historical repairs are out of scope.
- Review manually when a later cutoff, settlement, unresolved cancellation or baseline mismatch is detected, or a changed obligation is submitted or overdue. Before rollout, test actual role scopes and concurrent edits and cutoffs, then prepare a governed migration and ledger entry.
- The [disposable database checks](../supabase/tests/notice_cancellation.sql) and [query refresh checks](../scripts/test-point-refresh.mjs) do not measure production load. Cache counts across 16 consecutive cancellations cannot establish that production timeouts are resolved.

## Where to resume

1. **Check whether the December 22 notice has closed.** At 17:54 on December 21 another group entry with the same reason and value was scheduled for the next day. It includes students with merits tied to cancelled penalties. Confirm with the discipline team whether this is a separate event. Keep it out of the December 21 replay and leave it in place pending clarification.
2. Before the next cutoff, compare the current preview with the correction scenario using read-only data and report the difference. If the cutoff has passed, trace later allocations, submissions, carryovers and weekly settlements as well. Preserve the published snapshot and avoid invoking the cutoff RPC for testing.
3. Ask Josh to confirm which event to retain, how to handle one possible duplicate, how to correct completed obligations and which credits to restore. Obtain explicit approval for the specific student record changes. Exclude students, class identifiers, individual record IDs and raw logs from public issues and PRs.

## Observations by time

| KST | Observation |
| --- | --- |
| Dec 18 at 18:43 and Dec 21 at 08:24 | Two group penalties with the same reason and value of two points were entered for December 21. |
| 08:45:41 and 08:46:05 | The notice closed and was then published. |
| 09:35 and 10:24–10:30 | One separate cancellation preceded 16 individual cancellations across the two groups. Five came from the first entry and eleven from the second. One student retained both records. |
| Around 13:33 | The printed notice data and live queue each contained 93 records school-wide. No new ledger inserts occurred from 10:31 through this check. |
| Around 22:46 | Both lists contained 63 records school-wide and none pending for the affected class. Staff recorded all five review candidates as submitted after the first deadline and within the second. Submission status does not establish actual work completed. |

The allocation total still includes 21 merit points tied to cancelled group penalties and one tied to the separate cancellation. All 22 remain within their validity window on the following day. **The 22 points are gross allocations.** Reapply eligible credits to surviving obligations before determining the net balance to restore. The comparison excludes a separate cancellation in another class.

## Reproducing the afternoon comparison

- Read the original cutoff from `discipline.seondo_notice_batches`. Reconcile first regular rows in `seondo_notice_entries` with `reflection_records`, `point_records` and `seondo_merit_allocations`. Avoid charging carryovers or doubled entries again. Cross-check creation time, occurrence date, reason, value and internal student key to distinguish the two groups.
- Follow the [offset function](../supabase/migrations/20261130101311_same_day_merit_offsets.sql) for each student in ascending penalty value, creation time and ledger ID order. Deduct prior batches' usage. Preserve the same-day exception and five-school-day validity rule, excluding merits received after the original cutoff. The live function skips frozen rows, so replay historical calculations separately.
- All 42 original page counts and allocations matched before excluding the 17 cancelled records. These are afternoon scenarios before submissions. They do not describe the evening queue or authorize changes.

| Afternoon comparison for the affected class | Students | Visible records | Base pages | Merits used |
| --- | ---: | ---: | ---: | ---: |
| Visible after cancellations with original allocations | 10 | 12 | 24 | 52 |
| Replay excluding cancellations and reallocating credits | 6 | 7 | 15 | 39 |
| Also exclude one possible duplicate | 6 | 7 | 15 | 37 |

Five obligations would drop by nine base pages in total. One student retains another obligation, so the number of students changes by four. Preserve submission history and avoid blanket credit grants.

## Confirmed behavior and separate performance issue

- [Deletion](../src/lib/api.ts) in `useDeletePointRecord` sets `deleted_at` and invalidates reads. The [notice query](../supabase/migrations/20261209002252_optimize_frozen_seondo_notice_reads.sql) excludes cancelled sources. The [allocation function](../supabase/migrations/20261118024206_seondo_unified_live_reflection_pages.sql) `private.seondo_merit_allocated` sums allocations without checking cancellation. Other frozen penalties retain their pages. Agreement between screens does not prove that balances are correct.
- From 10:26 to 10:35 the shared database logged 69 statement timeouts. HTTP 500 responses separately totaled nine for `v_student_summary`, seven for `get_seondo_notice` and three for `v_reflections`. These measures overlap. All 16 cancellation writes succeeded. Later samples showed no further 500s on these reads. The causal role of repeated cancellations in the read load remains unproven. See the [December 9 performance audit](PERFORMANCE_AUDIT_2026-12-09.md).

## Verification and closure

- Follow the [discipline rules](DISCIPLINE_RULES.md). Preserve historical publication evidence separately from corrected effective obligations. Check allocations, remaining pages, completed submissions and downstream decisions together. Ignoring cancelled allocations alone leaves frozen page differences unresolved.
- Use synthetic cases for cancellations before and after cutoff, mixed batches, retries, full and partial offsets, late submissions, next-day entries and carryovers. Verify no double spending or restoration, and no changes to unrelated students or dates.
- Test performance separately. Measure overlapping reads from [student detail](../src/App.tsx) `refreshDetail` and post-delete invalidation. Compare request counts and latency for individual and batch cancellation.
- Rehearse any approved correction with rollback before committing it. Recheck the ledger, usable merits, dashboard, reflection queue, notice and print, following cutoff and settlements. Record the differences before closing the issue and update the [checklist](IMPLEMENTATION_TODO.md).

## December 22 review checkpoint

The December 21 initial cutoff was still the latest at 02:17 KST. A read-only replay reproduced all 29 relevant original canonical obligations for 12 affected students. Of the cancelled allocations, 13 rows tied up 23 merits. Reallocating by the original rule would reduce five already-submitted obligations by nine base pages and restore 14 net merits. Keeping completed obligations fixed would instead restore 23 merits. Neither option has been written; approval must identify the records and submission policy. Eleven cancelled allocations totalling 14 points in earlier cutoffs remain a separate review.

This candidate adds a statement-level cutoff lock before ledger row locks, the production grade scope check, original-source checks and settlement guards to the existing replay proposal. The CI tests check both cutoff/cancellation orders, scope denial, retry protection and existing group cancellation. It does not authorize historical changes, alter scheduled records or enable cancellation of frozen groups. Deployment requires successful disposable tests and a production rollback rehearsal.
