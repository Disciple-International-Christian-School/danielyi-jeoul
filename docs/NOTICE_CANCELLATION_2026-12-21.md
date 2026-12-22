# December 21, 2026 incident handoff — cancellations after notice cutoff

**Language / 언어:** [English](NOTICE_CANCELLATION_2026-12-21.md) | [한국어](NOTICE_CANCELLATION_2026-12-21.ko.md)

## December 22 production correction

The [migration](../supabase/migrations/20261221225042_seondo_cancellation_reconciliation.sql) in [PR #94](https://github.com/Disciple-International-Christian-School/danielyi-jeoul/pull/94) passed rollback rehearsal and was applied. On an individual cancellation with merit spending at today's original cutoff, the trigger reproduces that student's original allocation before releasing and reassigning credits. The cancellation, page updates, allocations and journal commit together. Scope denial, source drift, settlement, a later cutoff, unresolved cancellations, completed submissions, expired or changed deadlines affecting the replay require review. Frozen group cancellations and cancelling positive points remain outside automatic replay.

Immediately after installation the ledger, submissions, batches, entries, allocations and groups had identical fingerprints. A separately approved correction covered December 21 only. We reproduced 29 original rows for 12 students, then checked all 18 changes against the approved plan under lock, rehearsed with rollback and repeated the guards on commit.

- Thirteen cancelled obligations released 23 merits. Nine were reassigned, restoring 14 net merits. Five completed obligations lost nine base pages in total. Submission flags and times, ledger, scheduled records, cutoff and publication metadata were unchanged. An internal journal retains all 18 before/after effective pages and allocations. Existing paper copies remain unchanged.
- Before the next cutoff, a discipline-role SQL probe found 79 live and 79 print preview entries with identical IDs and pages. All 18 active scheduled records remained. After offsets the scheduled group changed from 15 visible entries and 26 pages to 11 entries and 19 pages. These counts describe the verification snapshot.
- Isolated CI covered both cancellation/cutoff orders, scope rejection, changed deadlines, inconsistent source data, retries and group cancellation. The first authenticated UI cancellation and the next actual cutoff still require observation.

## December 22 follow-up · 00:02 KST

[PR #91](https://github.com/Disciple-International-Christian-School/danielyi-jeoul/pull/91) reached Netlify production at `03251d0`. It adds duplicate warnings and single-record safeguards. Replay was still under review at this point. At 00:02 KST the latest cutoff was December 21. Check again before deciding on any correction. No student records were changed in this follow-up.

A single cancellation updates only the selected row. The cancelled rows came from two separate saves with the same occurrence date, reason and points. The activity log cannot establish the operator’s intent. Separately, the cutoff had already fixed the merit allocations. Even cancelling one complete group after cutoff would require a review of those allocations.

### Group cancellation · database rollout completed on December 22

- In **Demerit entry → Group history and cancellation**, choose the occurrence date, then verify the KST input timestamp, group number, class, count, reason and per-student points. Only the original discipline account can see and cancel its own in-scope groups for today or a future day. Clicking a button requires a second confirmation.
- The [applied migration](../supabase/migrations/20261221153115_group_penalty_cancellation.sql) saves exact point IDs inside the existing group writer. Cancellation covers new demerits only. Never infer older groups using time, date or reason alone. Leave historical and scheduled incident records untouched. A changed, partially cancelled, settled, submitted, allocated or frozen group requires review. Never work around a block by deleting its members individually.
- [Rollback tests](../supabase/tests/group_penalty_cancellation.sql) cover duplicate submissions, two identical groups, scope and ownership, stale members and frozen state. Local two-connection tests covered both cutoff orders and concurrent cancellations. Browser tests used simulated responses. The production schema rehearsal rolled back successfully, and the approved migration `20261221153115` was applied and recorded in the live ledger. The new history and cancellation RPCs passed SQL role probes, including denial of unknown group IDs. Anonymous execution and direct table access are denied.
- The author foreign key now matches the existing point ledger: retiring an account preserves its receipt with a null author. The new table was empty after migration, and no student records, old notices or allocations were modified. [PR #92](https://github.com/Disciple-International-Christian-School/danielyi-jeoul/pull/92) carries the UI and migration file. Check the published deploy and the first authorized real use. Preserve the group table if the UI must be rolled back. Replay was pending at this checkpoint.

### Historical group receipts · December 22

The approved [historical receipt migration](../supabase/migrations/20261221154611_historical_penalty_groups.sql) restored 24 consistent pre-feature INSERT audit transactions with 425 original members. Each group receives a new receipt number. The historical parent request ID is unknown and remains null. The original audit transaction ID, timestamp, anchor audit ID, point IDs and student UUIDs are retained internally. A group required uniform original data, one distinct student and request ID per member, and an extant ledger record per audited insert. Seven older transactions without request IDs and 14 other transactions did not meet this criterion and were excluded.

The existing group history can show either a specific occurrence date or the latest 100 receipts. Historical receipts are read-only, even if every member is active. The original active discipline account can view its receipts within current scope. Class labels are a snapshot of the roster at restoration, since INSERT audit data does not contain original class placement. Three groups could not be assigned a single verified grade from that roster. For those groups the UI displays an unknown class and scope access uses every original student's current grade.

At application the historic groups contained 305 active and 120 cancelled records, with 5 fully cancelled and 6 partly cancelled groups. Point, reflection, notice and allocation fingerprints were identical before and after application. Production rollback rehearsal and post-apply role checks passed; [disposable tests](../supabase/tests/historical_penalty_groups.sql) verified two same-content groups, partial cancellation, missing request exclusion, date filtering, ownership, scope and continued live entry and cancellation. All 24 receipts are visible under the original authors’ current scopes. A mocked browser verified restored counts, read-only controls, recent and date filters, live cancellation controls and mobile width. No old point or allocation was restored, cancelled or edited. Replay was pending at this checkpoint.

## Follow-up after 23:00 KST

**No production rollout.** At 23:01 the next cutoff had not occurred. The intent of the scheduled group remains unknown. After matching all 42 original page and allocation records, we projected the following group alone at 00:01 the next day, assuming no further inputs.

| Next-day group scenario | Visible records | Base pages | Merits used |
| --- | ---: | ---: | ---: |
| Separate event with existing allocations | 15 | 26 | 8 |
| Separate event after replaying the previous cancellations | 11 | 19 | 15 |
| Same event with the scheduled group excluded | 0 | 0 | 0 |

Excluding the remaining possible duplicate from the previous day leaves the second row unchanged. The comparison includes completed submissions. **The automatic correction proposal does not alter completed obligations.** The incident requires staff review and separate approval.

- Student detail no longer reads the school-wide notice for a card label. Group entry checks how many active records share the date, type, reason and value before saving. Concurrent submissions can still race.
- The [replay migration](../supabase/migrations/20261221225042_seondo_cancellation_reconciliation.sql) was subsequently applied. When a new cancellation releases merits, it replays that student's same-day initial cutoff rows and journals the previous and revised pages and allocations. Pre-cutoff and unallocated cancellations keep existing behavior. Cancelling merits and bulk historical repairs are out of scope.
- Review manually when a later cutoff, settlement, unresolved cancellation or baseline mismatch is detected, or a changed obligation is submitted or overdue. See the rollout above.
- The [disposable database checks](../supabase/tests/notice_cancellation.sql) and [query refresh checks](../scripts/test-point-refresh.mjs) do not measure production load. Cache counts across 16 consecutive cancellations cannot establish that production timeouts are resolved.

## Earlier cancellations corrected after the December 22 cutoff

The 08:33:42 KST cutoff added another batch. The replay matched all 75 original base-page counts and allocations including this batch. Publication was still pending when the correction ran. These results supersede the remaining-credit dates and counts in the pre-cutoff simulation below.

- After a rollback rehearsal the approved correction repeated its guards and committed. Eleven cancelled obligations released 14 merits, of which eight offset other penalties and four expired. After today's allocation order, two December 18 merits remain valid through December 24. No new merits were issued.
- Five completed obligations lost six base pages in total. One unsubmitted obligation went from two base pages to zero. Its unpublished four-page doubled copy left both lists. The previous day's published carryover remained intact. The journal recorded 20 original entries and one current carryover.
- The frozen list changed from 87 entries and 227 pages to 86 and 223. The live list changed from 88 entries and 228 pages to 87 and 224. One separate one-page entry created after cutoff explains the difference. All remaining IDs and pages on both lists matched. Ledger, submissions and timestamps, batch and publication metadata, weekly training, monthly committee, unrelated entries and allocations had matching fingerprints.
- Reprint today's frozen list if an earlier paper copy exists. The correction did not publish or print a notice.

## Earlier cutoffs reviewed on December 22 before the morning cutoff

Eleven penalties cancelled from November 24 through December 17 retained 14 merits. The replay matched all 71 initial page counts and per-credit allocations for nine affected students from their first affected cutoff through December 21. It reserved earlier spending and respected occurrence dates, entry order, school-day validity and the same-day exception. Carryovers consumed no additional merits. We then excluded the 11 cancelled obligations and replayed the same cutoffs.

- Eight merits would offset other obligations. Five submitted records would lose six base pages in total, and one unsubmitted record would fall from two base pages to zero. Doubled copies are excluded from the base-page reduction. The records do not establish the work actually completed.
- The unsubmitted record was still visible as four doubled pages in the live and preview lists. Correcting that item alone would remove one of the 79 entries. A separate penalty for the same student remains valid.
- Three merits directly attached to cancelled obligations were still valid. Replaying the order changes which credits are spent. Of six remaining merits, four have expired and one each would remain valid through December 22 and 23. Do not issue new credits.
- One cancellation after weekly close would change the recalculated weekly net from −10 to −8. The training threshold still applies. No eligibility change was identified. The December monthly settlement remains open.
- This review was read-only. Before a correction, check the latest cutoff, submissions, original penalty identifiers, allocation differences, carryovers and approval scope. Keep identifiers and names out of public records.

## Where to resume

Confirm the intent of the scheduled December 22 entry and the remaining possible duplicate from the previous day with staff. Keep both intact pending review. The earlier correction is complete. Keep identities and raw logs out of public artifacts.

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
