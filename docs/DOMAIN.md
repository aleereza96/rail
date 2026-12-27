# RAIL v0.1 — Domain model

Logical product model; not a database schema. Field names and implementation details may change in the technical design, but relationships, transitions and invariants are normative.

## 1. Time and cycles

- A cycle is seven consecutive local calendar dates beginning on the user's configured week-start day. Onboarding proposes Saturday and the user's chosen time zone (e.g. Asia/Tehran). Confirm both explicitly.
- Use a named IANA time zone, not a fixed UTC offset. In v0.1, week-start and zone are locked while queued and remain fixed after first activation to avoid rewriting historical boundaries. A change requires a future product policy, not a silent reinterpretation.
- Dates and weekday membership are determined in that zone, independently of the browser's current zone. Audit timestamps are instants.
- The first constitution can start today, producing a shortened initial cycle up to the next boundary, or start on that boundary. Use the configured boundary on or before activation as cycle_start. Clip the first visible range to effective_from. Never generate obligations before activation. On a boundary, the next boundary is seven calendar days later.
- Subsequent cycles start at the configured boundary and end just before the next one. The preceding version continues unchanged if no replacement was committed.
- Future committed sessions may be derived or persisted, but only dates up to and including today appear in the settled/to-date counts; future sessions are excluded from current adherence. Preview and validate all seven recurring weekdays even for a shortened start. Show the shortened range and totals separately.
- Date transitions use calendar-day arithmetic, not fixed 24-hour intervals. Reconcile closed dates before reading or mutating state; a background job is optional.
- No automatic rescheduling after midnight.

## 2. Concepts and relationships

```mermaid
erDiagram
  CONSTITUTION ||--o{ DEPARTMENT : contains
  DEPARTMENT ||--o{ OBLIGATION : contains
  DEPARTMENT ||--o{ EXTRA_SESSION : identifies
  OBLIGATION ||--o{ SESSION : generates
  SESSION ||--o| RECORD : has
```

A constitution version may be used for many cycles. Cycle is a derived date range, not a separate editable domain entity. A session carries its cycle's start date. Relationships represent committed snapshots, not live references to editable draft content.

### Constitution

| Logical field | Meaning |
| --- | --- |
| id | Stable version identifier |
| state | Draft, Queued, Active, Superseded (see lifecycle) |
| effective_from | First date on which the version applies; null in draft |
| effective_until | Exclusive end of applicability, if superseded |
| committed_at | Confirmation timestamp |
| departments | Ordered collection of department snapshots |

A new draft clones an active version by value; never mutates the version already in use. Version identity, effective boundary and committed contents are immutable after commitment, except the system may close an active version's effective interval when a successor activates. Withdrawing a queued version before activation copies its contents to a new draft identity and retains the withdrawn snapshot and withdrawal event. Settings unlock only if no version has ever activated.

### Department

| Logical field | Meaning |
| --- | --- |
| id | Department identifier within a constitution version |
| name | Non-empty display label, unique within version ignoring case |
| order | Position within the constitution |
| obligations | Ordered collection of obligations |

Historical reports use the department label and identity of the committed snapshot. Cross-version department trend aggregation is not required.

### Obligation

| Logical field | Meaning |
| --- | --- |
| id | Obligation identifier within a constitution version |
| department_id | Owning department |
| name | Non-empty display label |
| duration_minutes | Planned duration in whole minutes, 1–1440 |
| weekdays | Non-empty set of selected local weekdays |
| order | Position within the department |

Exactly one session per selected weekday. A three-day obligation means three sessions per full cycle, not a quota that may float between arbitrary days. Frequency is derived from the number of weekdays. Multiple obligations may share a name. There is no task list, start time, priority field, deadline or dependency.

The committed plan must not place more than 1440 nominal planned minutes on any one date; dates may in reality be shorter or longer due to timezone changes. This is a basic workload sanity check, not a calendar conflict detector.

### Session

| Logical field | Meaning |
| --- | --- |
| id | Stable occurrence identifier |
| constitution_id / obligation_id | Source committed version and obligation |
| cycle_start | Local date of the cycle boundary |
| date | Scheduled local calendar date |
| planned_minutes | Immutable committed duration |
| department_name, obligation_name | Immutable display labels (direct snapshot or resolvable version references) |
| order | Derived from the committed ordering |

Unique occurrence key: (constitution_id, obligation_id, date). Exactly one constitution applies to any date. Sessions only exist on valid scheduled dates while that constitution applies; an inactive or withdrawn future version must not supply execution sessions.

A session's state is derived from its Record: Pending if there are no events or the latest event is Undo, otherwise the latest outcome. At close, every still-pending session becomes Missed exactly once, including after undo. No live timer, session-start transition or work verification is required.

### Extra session

An extra session records work already done on the current local date. It carries a stable entry ID, the active constitution and department IDs, the local date, 1–1440 actual whole minutes, and its recording instant. The entry is immutable and can be created on an empty scheduled day. The service checks that the submitted date still matches today. Repeating the same submission on that date returns the stored result. A new entry ID allows another entry for the same department and day.

Extra sessions have no planned minutes or outcome state. They do not enter the missed-session lifecycle, alter a scheduled result, or contribute to agenda totals or adherence.

### Record

| Logical field | Meaning |
| --- | --- |
| session_id | At most one current outcome per session |
| outcome | Completed, Partial, Missed or Excused |
| actual_minutes | Reported whole minutes, conditional on outcome |
| reason | Required for Excused; optional otherwise |
| recorded_at | Timestamp the outcome was declared or reconciled |
| source | User or System |
| history | Append-only list of declarations, corrections, automatic misses and undo events |

Outcome values:

| State/outcome | Semantics | Minutes rule |
| --- | --- | --- |
| Pending | Scheduled with no current outcome | No current minutes |
| Completed | User reports meeting or exceeding planned duration | actual >= planned |
| Partial | User reports doing some work but not meeting duration | 0 < actual < planned |
| Missed | No qualifying work reported; generated after date closes | actual = 0 |
| Excused | User deliberately makes an exception; commitment not fully met | actual = 0; non-empty reason |

Actual minutes must be whole numbers between 0 and 1440. To represent partial work use Partial, not Excused; a partially completed obligation is not automatically excused. A user may correct a Missed record if they actually worked and forgot to log it. Corrections preserve previous values, author/source, timestamp and correction reason; an Excused outcome additionally needs its exception reason. Only current state counts toward the metric.

## 3. Lifecycle

### Constitution

```mermaid
stateDiagram-v2
  [*] --> Draft
  Draft --> Active: confirm initial start today
  Draft --> Queued: confirm future start
  Queued --> Draft: explicitly withdraw before start
  Queued --> Active: local boundary reached
  Active --> Superseded: next committed version activates
```

- At most one active version, one queued version, and one editable next draft. While a queued version exists, editing is disabled for that version; withdraw it to edit or replace it. Keep the workflow simple: allow no separate editable draft while a queued version exists.
- Reusing a constitution for a subsequent cycle does not create or mutate its version; it produces a new date range and occurrences.
- No manual mid-cycle replacement of a permanent constitution. Immediate deviations are session-specific exceptions or partial results.
- The active or historical version cannot be deleted as part of normal product editing.

### Session

```mermaid
stateDiagram-v2
  [*] --> Pending
  Pending --> Completed: declare
  Pending --> Partial: declare
  Pending --> Excused: confirm reason
  Completed --> Pending: audited same-day undo
  Partial --> Pending: audited same-day undo
  Excused --> Pending: audited same-day undo
  Pending --> Missed: local date closed
```

Only today's pending sessions accept declarations or confirmed excuses. Future sessions are preview only. Users may correct a recorded outcome or its values, including minutes without changing the outcome, with a reason and retained history. Corrections to Excused require an exception reason as well.

Undo recording is a distinct action for today's Completed, Partial or Excused sessions only. Append the user, timestamp and reason, preserve all earlier events and clear the current outcome. Restore Pending, its full planned minutes and its original position. Recompute counts and adherence immediately. The user may record again. Eligibility follows the scheduled date in the configured zone, even when a past outcome was corrected today.

Corrections never return a past session to Pending. Missed can only be assigned after the session date closes; a current-day session can remain pending until that boundary. No future or out-of-date pending occurrence can be marked complete early. If the date closed before a late report, first reconcile Missed, then apply an explicit correction.

## 4. Reporting

Offer every cycle covered by an activated version through today, even with zero sessions. Before activation there is no cycle to review. Define counts for a selected cycle as of the current local date. For past cycles include all dates. For the current cycle, include sessions from the first applicable date through today. Future dates of the current cycle appear only in the full-cycle planned preview. Let:

- C = completed sessions
- P = partial sessions
- M = missed sessions
- E = excused sessions
- U = pending sessions
- N = planned sessions to date = C + P + M + E + U

All counts use the committed baseline; every due session belongs to exactly one state.

List extra sessions within the selected cycle's applicable date range using the historical department label. Show their recorded minutes independently of the committed counts and score.

Full-session adherence:

```
adherence = C / (C + P + M) × 100%
```

Display whole percentages rounded to the nearest integer (half up, so 1/8 displays 13%), with the numerator and denominator shown. If the denominator is zero, report "Not enough recorded sessions".

This intentionally credits full sessions only, not minutes or partial effort. Partial outcomes are visible separately. Excused and pending sessions are excluded from the denominator, not treated as successful. Display E and U explicitly to reveal exemptions and unfinished obligations. The current cycle is provisional until its last date closes. A past-cycle correction can update settled results, with the audit retained.

Overall score pools all session counts. Department scores restrict the same equation to sessions of that department in that cycle. Do not average department percentages.

Example: 6 completed + 1 partial + 1 missed + 1 excused + 1 pending = 10 planned to date; adherence = 6/8 = 75%. If pending expires, adherence = 6/9 ≈ 67%.

Pending planned minutes in Today = sum of baseline planned_minutes across Pending sessions on today's date. It is not the total time actually still needed; partial outcomes have been intentionally closed.

## 5. System invariants

1. Every session traces to exactly one committed obligation and its applicable version.
2. At most one active constitution applies to any local date; queued versions apply only once activated.
3. A committed snapshot cannot be modified through draft operations, normal session actions or rollovers.
4. Session generation and date reconciliation are deterministic and idempotent; concurrent writes must respect uniqueness and transition constraints.
5. A session has at most one current record, with audit history for corrections and undo. Automatically missed records must not overwrite existing or corrected outcomes.
6. Dates, planned durations and baseline labels never change through outcome corrections.
7. An excused or partial session does not create a replacement occurrence. No automatic debt exists.
8. Reports are derived from baseline plus latest records, not independently editable counters.
9. Data and exception notes belong to the single authorized user; retention and backup mechanisms must preserve the same invariants.
10. Each extra session traces to one department in the constitution active on its recording date and stays on that date.

## 6. Deferred domain extensions

Future features may introduce explicit scheduling times, richer recurrence, one-off commitments, integrations, recovery plans or multi-user governance. They must preserve baseline integrity and opt-in control. None is required for this release.
