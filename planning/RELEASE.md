# Stage 5 · Local verification

The owner took responsibility for hosting. The delivered app runs on a trusted single-user machine via Docker Compose. The remote pilot has not started. Keep both published ports on loopback. The local app has no login. Hosting, access control and physical iPhone verification remain separate pilot prerequisites.

| Criteria | Local result | Evidence |
| --- | --- | --- |
| AC-01–06 | Pass | Calendar setup, draft edits, cascade confirmation, validation, ordering, reload and snapshot isolation. See editor, draft and PostgreSQL suites. |
| AC-07–11, AC-18 | Pass | [Commitment checks](STAGE-2.md), concurrency, workload cap, delayed rollover and database protections. |
| AC-12–17, AC-19–21, AC-31 | Pass | Agenda order, actual minutes, pending totals, exceptions, undo, automatic closure across versions, corrections and stale requests. See outcomes, sessions and corrections suites. |
| AC-22 | Pass by inspection | All execution is voluntary self-report. No integrations, blocking or verification claims. |
| AC-23–27 | Pass | Empty, current and historical cycles, isolated labels, pooled counts, half-up rounding, 75% to 67%, and recomputation after correction. |
| AC-28–29 | Pass for local Chrome | Keyboard, confirmation and validation flows at narrow and desktop sizes, injected write failures and restart persistence. |
| AC-30 | Pass | Configured calendar boundaries, travel, daylight saving, lock and withdrawal tests. |
| AC-32 | Local checks passed, remote unverified | Loopback bindings, origin checks, restricted database grants, synthetic-note log checks. Remote authentication is outside this delivery. |
| AC-33 | Pass | [Encrypted recovery rehearsal](RECOVERY.md) and corrupt archive rejection using disposable databases. |

Reproduce with `npm run up`, `npm test`, `npm run test:db`, `npm run test:browser`, `node tests/editor.mjs`, `npm run test:role` and `npm run test:recovery`. Chrome and Docker are required. Browser automation covers the full draft-to-review flow and next revision with synthetic data. The running Compose instance was separately checked for healthy containers, successful API responses and navigation across all three views. A manual owner walkthrough and real-device pilot are still pending.
