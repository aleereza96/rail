# Specification review for owner approval

The five source files remain unchanged. The following recommendations are pending. The first two address conflicting wording. The others settle edge cases where different implementations could produce different histories.

| ID | Source and issue | Proposed decision and observable result |
| --- | --- | --- |
| D1 | MVP AC-23 requires cycles “with committed sessions, including empty cycles”. A session query cannot find an empty cycle. | List every cycle covered by an activated constitution through today. If a Friday start precedes a Saturday boundary and only Mondays are scheduled, Friday remains selectable with zero counts and “Not enough recorded sessions”. Before activation show no cycle. |
| D2 | Principles P2 allows exceptions “at any time”. AC-19 refers to any pending session. Domain §§1–3 permits future materialization and also limits execution. | Allow immediate excuses on today's pending sessions. Future dates are preview only. Past dates reconcile first, then permit correction to Excused with both correction and exception reasons. Confirm this limit on advance exceptions. |
| D3 | Domain §§1–2 and AC-07/08 distinguish a shortened first cycle from a weekly preview without specifying the first cycle key or validation horizon. | Use the preceding or same configured boundary as cycle_start and clip visibility to effective_from. Show the actual initial range and a separate full recurring week. Reject an overloaded Monday even if starting Tuesday. On a boundary, “next” means seven days later. |
| D4 | Domain §§1,3 freezes settings at first activation. AC-10 allows withdrawal. Changing settings while queued could shift a confirmed start. | Freeze settings while queued. Permit changes after withdrawal only before first activation. Preserve the withdrawn snapshot and audit, copying contents into an editable draft with a fresh identity. |
| D5 | Domain §3 describes changing to another outcome. AC-21 also implies correcting mistaken values. A mistaken same-day completion cannot become Missed yet. | Allow same-outcome corrections such as 50 to 55 minutes with audit. Keep all corrections terminal. If no work occurred and no exception applies, correct to Missed after close. Flag this waiting period for owner confirmation. |
| D6 | AC-14 asks Today to distinguish Missed, but Domain §3 forbids Missed today. | Use shared outcome labels, show zero missed today and expose closed dates in Review. Never offer a same-day Missed button. |
| D7 | Domain §4 specifies nearest integer without a tie rule. | Round positive halves up. One completion in eight qualifying sessions displays 13% alongside 1/8. |

The roadmap treats the 14-day manual trial in Product §7 as research. The four-week product pilot starts after the MVP checks. Neither the illustrative routine nor the 80% target becomes a product rule.
