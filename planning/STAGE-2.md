# Stage 2 acceptance record

The checks use synthetic constitutions. See [local setup](../LOCAL.md) for commands. The production-build browser check uses a separate random PostgreSQL schema and refuses to write unless the connected database returns its test marker.

| Criteria | Evidence |
| --- | --- |
| AC-04, AC-09 | Clone an active version, change department, duration and recurrence, queue its replacement and verify earlier session labels, dates, minutes and version references remain intact. See `tests/sessions.integration.ts`. Report rendering is checked in Stage 4. |
| AC-07 | Verify daily and whole-week totals, a clipped first week and the 1,440-minute limit even for weekdays outside that first week. See `tests/draft.test.ts` and `tests/postgres.integration.ts`. |
| AC-08 | Reject an empty plan, invalid dates, missing confirmation and immediate replacements. Cancel a browser confirmation and verify zero committed versions, then confirm and reload. See `tests/commitment.mjs`. |
| AC-10, AC-30 | Check withdrawal audit and new draft identity, calendar locks, first activation, stale withdrawal at midnight, version reuse with a saved draft, configured-zone DST and delayed replacement. See the integration suites. |
| AC-11 | Race immediate and future commitments. Reconcile concurrently, replay the same dates and compare session IDs. PostgreSQL enforces unique version slots and occurrence keys. |
| AC-18 | Reject unsupported edit actions at the API. Reject direct update and deletion of committed snapshots and session baselines, plus occurrence insertion outside the applicable schedule. |

Session generation stops at the configured local date. A version change after an absence splits generation at the effective date. Empty days advance the same cursor. Daily outcome reconciliation belongs to Stage 3.
