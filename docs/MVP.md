# RAIL v0.1 — MVP specification

## Scope

One user, one weekly cycle at a time, one active constitution, one optional next draft. Responsive web application with three primary views: Today, Constitution, Review.

The MVP consists of five capabilities. Requirements and acceptance criteria below are normative. The [domain model](DOMAIN.md) defines dates, states, ordering, exceptions and metrics.

## F1. Department management

The user organizes their routine into named departments in a draft constitution.

### Acceptance criteria

- **AC-01:** Given no constitution exists, when the user opens Constitution, they can create a draft and add departments.
- **AC-02:** Given a draft, the user can create, rename, reorder and remove its departments. A department requires a trimmed, non-empty name unique within the draft (case-insensitively).
- **AC-03:** Given a department contains obligations, removing it requires explicit confirmation that its draft obligations will also be removed.
- **AC-04:** Editing or removing a draft department never changes its committed counterpart, previously generated sessions or historical reports.

## F2. Obligation management and commitment

The user defines recurring obligations and commits an immutable weekly baseline.

### Acceptance criteria

- **AC-05:** A draft obligation has a department, non-empty name, whole-number duration from 1 to 1440 minutes, one or more distinct weekdays and an order within its department. Invalid or incomplete input prevents saving that obligation. Same names in distinct obligations are permitted.
- **AC-06:** The user can add, edit, reorder and remove draft obligations. Changes persist across reloads.
- **AC-07:** Before activation, the system previews each day's session count, planned minutes, cycle dates and weekly totals. Show a shortened first cycle separately from the full recurring week. Validate all seven recurring weekdays. If any day's total exceeds 1440 minutes, commitment is rejected; the preview is informational about time availability otherwise.
- **AC-08:** First-time commitment may begin today or at the next configured week boundary. On a boundary, “next” means seven days later. Subsequent commitments begin only at the next boundary. Committing requires a deliberate confirmation with activation date. At least one valid obligation is required.
- **AC-09:** Once active, a committed constitution is read-only. Users may clone it into a next-cycle draft. Committing the next version does not affect current sessions or their duration, dates or labels.
- **AC-10:** If no next version is committed, the current constitution is reused for the next cycle automatically. A saved, uncommitted draft never activates silently. A queued future commitment can be withdrawn before its activation with explicit confirmation. Keep its snapshot and audit the withdrawal, then copy into a fresh draft.
- **AC-11:** A reload, multiple tabs or repeated commit actions cannot produce duplicate active or queued constitutions for the same cycle, or duplicate session occurrences.

## F3. Daily agenda and execution

Today derives a finite agenda from the constitution, with minimal ongoing administration.

### Acceptance criteria

- **AC-12:** On a scheduled weekday, exactly one committed session per matching obligation appears for the local date with its original department, name and planned minutes. Committed sessions appear only on selected days.
- **AC-13:** Today presents pending sessions in committed department and obligation order; the first pending item is recommended next. Users may record any session without following that order.
- **AC-14:** Today distinguishes pending, completed, partial, missed and excused states, shows zero missed today with no manual Missed action, displays counts, and calculates pending planned minutes using only pending sessions. A partial or excused session has closed for agenda purposes.
- **AC-15:** For a pending session, the user may record completed or partial with a valid actual-minute value. Completion is self-reported; no timer, tracking integration or background monitor is required.
- **AC-16:** When a local date ends, any pending session from that date becomes missed. The next date's agenda never includes accidental rollover or extra debt. This remains true when the user does not open the app for several days.
- **AC-17:** An empty day shows an honest no-obligations state. Before the first commitment activates, Today directs the user to Constitution. It does not silently invent work.
- **AC-34:** On Today, after a constitution activates, the user can log work already done by choosing an active department and entering 1–1440 whole minutes. The entry appears on today's local date even when no obligations are scheduled. Repeat submissions of the same entry save once. A form from a previous date is rejected. Extra sessions are immutable and excluded from agenda totals and adherence.

## F4. Commitment protection, exceptions and corrections

Provide meaningful friction without trapping the user.

### Acceptance criteria

- **AC-18:** Active-session dates, durations, recurrence and source labels cannot be edited, deleted or silently skipped through normal agenda actions. A rejected mutation produces a clear explanation. Protection must be enforced in the authoritative persistence/service layer, not just by hiding UI controls.
- **AC-19:** Only today's pending sessions may be explicitly excused with a trimmed, non-empty reason and confirmation. The result retains the original planned commitment and records the reason and timestamp. An excuse never requires external approval. It applies only to that session.
- **AC-20:** Partial execution is recordable without requiring a reason. It neither adds future minutes nor modifies the obligation.
- **AC-21:** The user can correct a recorded or automatically missed outcome, including a past session, via an explicit correction action with a reason. The prior values and correction timestamp are retained; reports recalculate transparently. Allow corrections that keep the same outcome, including corrected minutes. A correction to Excused also requires an exception reason. Never change baseline details or reopen a past session.
  - For a Completed, Partial or Excused session scheduled today, Undo recording requires a reason and retains user, timestamp and prior values. Restore Pending, original order and planned minutes, update reports and allow recording again. Reject undo after local midnight. If left pending after undo, reconcile one Missed at close.
- **AC-22:** No action restricts access to other applications, websites, essential communications or rest. The user can leave the app at any time. The app does not claim that a session or restriction is externally verified.

## F5. Adherence review

Provide a simple report by weekly cycle and department.

### Acceptance criteria

- **AC-23:** Review defaults to the current cycle and offers selection of all previous cycles covered by an activated constitution, including cycles with zero sessions. Before activation there is no review cycle. It shows planned, pending, completed, partial, missed and excused counts and the adherence calculation defined in DOMAIN.md. Show the selected cycle's extra sessions with dates, department labels and minutes.
- **AC-24:** Every department report uses the same metric and denominator rule as the overall report. Overall adherence uses pooled counts, not an average of department percentages. Historical labels remain as committed.
- **AC-25:** Pending sessions and future dates do not lower current adherence; current-cycle results are labeled provisional. Excused sessions are excluded from the score but visibly counted. A zero denominator displays "Not enough recorded sessions", not 0% or 100%.
- **AC-26:** At cycle end, a review is reproducible from persisted outcomes and the immutable baseline. Corrections update the report with preserved history. No manually edited score is stored.
- **AC-27:** Given 10 planned sessions to date, with 6 completed, 1 partial, 1 missed, 1 excused and 1 pending, the score is 6 / 8 = 75%, with all six counts visible. Round the final percentage half up (1/8 → 13%). When pending becomes missed, the score becomes 6 / 9 ≈ 67%.

## Baseline quality and usability

- **AC-28:** On narrow mobile and standard desktop viewports, the three views remain usable without horizontal overflow, with keyboard-accessible controls, legible labels, clear confirmation states and usable form validation.
- **AC-29:** Required data survives refresh and restart. Failed writes are surfaced explicitly; no interface indicates completion or commitment unless the authoritative write succeeds.
- **AC-30:** Local time zone and week start are explicit during onboarding and locked while queued. Withdrawal unlocks them only before first activation. After first activation both stay fixed. All date boundary calculations follow the configured zone and do not drift with travel or daylight-saving changes.
- **AC-31:** The app handles historical date reconciliation after absence; repeated reconciliation is idempotent. A past missed automatic outcome is recorded once, unless explicitly corrected by the user.
- **AC-32:** For the privately hosted pilot, personal routines and exception notes are available only to the authorized user. No public account registration is required. Notes are never displayed in public dashboards, logs or notifications.
- **AC-33:** Before release, a documented backup and restore procedure is tested with a sample constitution, sessions and corrected records. A failed restore must not overwrite the active dataset.

## Explicit non-goals

The following are not part of v0.1:

- General-purpose to-do lists, subtasks, inboxes, one-off tasks or deadline planning. Irregular house or vehicle chores may be handled inside a recurring life-administration session and external calendar.
- Scheduled start/end times, time-block optimization, drag-and-drop daily rescheduling, recurrence beyond selected weekdays, or calendar synchronization.
- Habit streaks, points, penalties, rewards, badges, leaderboards or social features.
- Native iOS/Android or desktop apps; system-level app or website blockers, device management and third-party supervision.
- In-app focus timers, automatic activity verification, ScreenZen integrations, LockedIn synchronization or Watson integration.
- Notifications, reminders, email, AI assistants, auto-planning and automated recovery policies.
- Multi-user roles, shared constitutions, billing and public signup.
- Financial management, detailed project management, journal, analytics beyond cycle/department review.

## Release gate

1. All AC-01–AC-34 pass using the agreed date and state semantics. Include tests around cycle boundaries, first midweek activation, duplicate prevention, timezone/day transitions, corrections and zero denominators.
2. Complete a manual end-to-end flow: draft → commit → daily outcomes and excuse → review → next-cycle revision.
3. Verify that no active baseline can be accidentally altered and no missed session carries debt forward.
4. Verify mobile and desktop daily-flow usability, persistence and a recovery path for data.
5. Verify private HTTPS access on the owner’s iPhone in Safari and deny unauthorized reads and writes before the pilot.
6. Begin the four-week user pilot. Quantitative adherence targets are indicators for iteration, not release gates requiring the user to meet a prescribed lifestyle.

Anything that fails these criteria must be fixed or explicitly accepted as a spec change before release. Defer features that do not support the five core capabilities.
