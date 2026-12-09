# Daniel's Scale production performance audit · December 9, 2026 KST

**Language / 언어:** [English](PERFORMANCE_AUDIT_2026-12-09.md) | [한국어](PERFORMANCE_AUDIT_2026-12-09.ko.md)

## Production observations

PR #77 moved merit and demerit student selection to the discipline roster. The screenshot after refresh shows the fixed build `76344df`, and the error screenshot shows its predecessor `2a3f497`. The roster API returned successfully in its one post-deploy sample. The separate student summary, reflection, and notice endpoints continued to return 5xx. At 09:01 KST the Supabase health advisor reported an 11.86% Data API 5xx rate across 118 shared-project requests, with elevated errors in both observation periods. [PR #77](https://github.com/Disciple-International-Christian-School/danielyi-jeoul/pull/77)

## Edge logs

Counts cover requests with the production site as their source. They exclude OPTIONS and may include several calls from a single page visit. The pre-deploy window ran from 07:45 to 08:53:48 KST and the post-deploy window from 08:53:48 to 08:59:44 KST. Successful P95 uses upstream gateway timing. The shorter post-deploy window provides an immediate check. [Supabase logs](https://supabase.com/dashboard/project/jgrzsfomcwfiukkaqtos/logs/explorer)

| API | Pre-deploy 5xx / requests | Post-deploy 5xx / requests | Pre-deploy successful P95 |
|---|---:|---:|---:|
| `v_student_summary` | 25/82 | 6/7 | 7.67 s |
| `get_seondo_notice` | 9/173 | 4/26 | 6.71 s |
| `v_reflections` | 1/238 | 4/35 | 6.64 s |
| `v_discipline_students` | — | 0/1 | — |
| `point_items` | 0/24 | 0/10 | 0.42 s |

Before the #76 frontend release at 08:37:57 KST, the student summary returned 13 errors. In that comparison window the notice endpoint had zero errors in 150 calls and reflections had zero in 206. An earlier baseline had a student summary P95 of 5.69 seconds. The timeline confirms that the summary was slow first. The individual effects of the database access policy and concurrent request volume require separate measurement.

## Findings by screen

| Priority | Screen | Finding |
|---|---|---|
| Highest | SEONDO dashboard | The first render waits for the student summary, reflection history, and today's notice. Reflection loading also requests today's notice. Any of these failures surfaces a page-level error. |
| Highest | Reflection queue | It downloads history in serial batches of 500 before fetching the notice again. The browser applies the name and tab filters after loading the full result. |
| Highest | Print notices | Daily, weekly, and monthly views depend on the notice RPC. A December 8 notice read timed out at six seconds under the live SEONDO lead role. A separate December 9 sample completed in 1.55 seconds. The historical query also joins the reflection view for its second-deadline calculation. |
| High | Student roster | The list uses identity, name, grade, and homeroom fields. Its initial read runs the full points and reflection summary. |
| High | Student detail | Reads the summary, sanctions, and current notice status. The daily history API had a successful P95 of 4.45 seconds over ten timed responses. The summary error counts combine list and detail queries. |
| Monitor | Merit and demerit entry | Both use the roster API. One post-deploy roster request returned in 471 ms. Successful write observations came from existing production traffic. |
| Monitor | Dormitory dashboard and sanctions | The sanctions list had no 5xx in 14 observed requests. The registration form still uses the student summary for selection. The SASAENG role could read all 173 roster rows in one 27 ms database sample. |
| Monitor | Teacher portal and team history | History refreshes every 30 seconds and fetches in groups of 500. Six timed successes had a P95 of 1.90 seconds during the report window. An earlier sample had no 5xx for 16 homeroom portal and six teacher student-list requests. |
| Monitor | Point items, department merits, admin accounts, Core setup, audit log | The requests observed returned no 5xx. Core setup launches several parallel reads. Some comparison views had no measured successful latency. The audit log had one timed sample. |
| Limited evidence | Login, weekly import, test profiles | Three login token requests had no 5xx. The import and test profiles were checked through routing and source. |

## Implementation order

1. Share a single notice response for each session, assigned scope, and KST date. The browser allows three automatic query retries and refreshes these reads every 60 seconds. Preserve a same-date, same-scope result with a visible refresh status if a background read fails. Printing and publishing require a verified current response.
2. Measure historical snapshots, today's actionable queue, and submitted history separately. The first 500 reflections took 1.61 seconds in one live lead-role sample. The estimated planner costs were 176 for the roster, 4,743 for reflections, and 25,575 for the summary. Verify the G8/G9 boundary, absent access outside an assigned grade, the dormitory role, doubled deadlines, and live and frozen notices before changing the reads.
3. Load student selection and the student roster from the narrow roster projection. Audit dashboard and student detail metrics independently.

The audit checked app HTML on the production routes and representative student detail and test profile paths. Database checks used read-only role contexts and existing logs. Signed-in browser checks across all menus, printing, submissions, and saves remain unverified. No production changes were made during the audit.

## Sources

- [Production route code](https://github.com/Disciple-International-Christian-School/danielyi-jeoul/blob/76344df43bca46be004a78d6120c84894f95ae9d/src/App.tsx)
- [Production data queries](https://github.com/Disciple-International-Christian-School/danielyi-jeoul/blob/76344df43bca46be004a78d6120c84894f95ae9d/src/lib/api.ts)
- [Historical notice query](https://github.com/Disciple-International-Christian-School/danielyi-jeoul/blob/76344df43bca46be004a78d6120c84894f95ae9d/supabase/migrations/20261120153500_cancelled_notice_live_queue.sql)
- [Reflection and notice policies](https://github.com/Disciple-International-Christian-School/danielyi-jeoul/pull/76)
