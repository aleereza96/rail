# Approved product decisions · RAIL v0.1

The owner approved D1–D7, including today-only exceptions and audited same-day undo. The issues below describe the original wording. The [domain](../docs/DOMAIN.md) and [MVP](../docs/MVP.md) now incorporate the decisions. The owner also approved [T1–T12](DESIGN.md).

| ID | Original issue | Approved decision and observable result |
| --- | --- | --- |
| D1 | MVP AC-23 requires cycles “with committed sessions, including empty cycles”. A session query cannot find an empty cycle. | List every cycle covered by an activated constitution through today. If a Friday start precedes a Saturday boundary and only Mondays are scheduled, Friday remains selectable with zero counts and “Not enough recorded sessions”. Before activation show no cycle. |
| D2 | Principles P2 allows exceptions “at any time”. AC-19 refers to any pending session. Domain §§1–3 permit future materialization and also limit execution. | Allow immediate excuses on today's pending sessions. Future dates are preview only. Past dates reconcile first, then permit correction to Excused with both correction and exception reasons. |
| D3 | Domain §§1–2 and AC-07/08 distinguish a shortened first cycle from a weekly preview without specifying the first cycle key or validation horizon. | Use the preceding or same configured boundary as cycle_start and clip visibility to effective_from. Show the actual initial range and a separate full recurring week. Reject an overloaded Monday even if starting Tuesday. On a boundary, “next” means seven days later. |
| D4 | Domain §§1 and 3 freeze settings at first activation. AC-10 allows withdrawal. Changing settings while queued could shift a confirmed start. | Freeze settings while queued. Permit changes after withdrawal only before first activation. Preserve the withdrawn snapshot and audit, copying contents into an editable draft with a fresh identity. |
| D5 | Domain §3 left same-outcome edits and mistaken declarations unclear (AC-21). | Allow audited value corrections such as 50 to 55 minutes. A reasoned undo of today’s Completed, Partial or Excused recording restores Pending and keeps history. Never reopen a past session. |
| D6 | AC-14 asks Today to distinguish Missed, but Domain §3 forbids Missed today. | Use shared outcome labels, show zero missed today and expose closed dates in Review. Never offer a same-day Missed button. |
| D7 | Domain §4 specifies nearest integer without a tie rule. | Round positive halves up. One completion in eight qualifying sessions displays 13% alongside 1/8. |

The roadmap treats the 14-day manual trial in Product §7 as research. The four-week product pilot starts after the MVP checks and private iPhone access verification. Neither the illustrative routine nor the 80% target becomes a product rule.

The owner approved logging extra work on Today and showing it in Review (AC-12, AC-23 and AC-34). For example, an extra entry for Side project on Wednesday records the minutes worked that day. Tuesday's scheduled miss remains part of the adherence calculation.
