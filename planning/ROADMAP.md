# Implementation roadmap · approved

## Approval

The [D1–D7 decisions](REVIEW.md) are approved and incorporated. The owner approved [T1–T12](DESIGN.md), including private iPhone access before the pilot. Capture friction during the 14-day manual routine trial.

## Implementation stages

Each stage builds on the previous one. The checks below are planned evidence. The full [MVP criteria](../docs/MVP.md) remain the acceptance contract.

| Stage | Criteria | Exit evidence |
| --- | --- | --- |
| 1. Setup and drafting | AC-01–06, AC-30 | Confirm zone and week start. Test draft CRUD, order, duplicate labels, invalid durations and weekdays, cascading removal confirmation and reload. Exercise calendar arithmetic with travel and DST fixtures. Recheck snapshot isolation in stage 2. |
| 2. Commit and rollover | AC-07–11, AC-18 | Preview short and full weeks. Test 1440 versus 1441 minutes, overload outside the short cycle, next start on a boundary, settings locks before and after withdrawal, empty plan rejection, activation today or later, cloning, withdrawal, automatic reuse and an uncommitted draft crossing a boundary. Race two confirmations and attempt direct baseline mutations. Verify unchanged history. |
| 3. Daily execution | AC-12–17, AC-19–22, AC-31, AC-34 | Test ordered recommendations, out-of-order logging, rejected future excuses, minute boundaries, pending totals, empty states and voluntary exit. Cross midnight with a stale tab. Skip multiple weeks across a queued replacement, reconcile twice and verify one miss per expired pending session, no debt and intact correction history. Log extra minutes on an empty day, retry the submission and verify unchanged adherence and agenda totals. |
| 4. Review | AC-23–27 | Compare empty, provisional and settled cycles. Verify department labels after renames, 1/8 → 13%, unequal department sizes, zero denominators and the 6/8 to 6/9 example. Correct a historical miss, reload and verify the changed score and prior event. |
| 5. Private hosting and release rehearsal | AC-28–29, AC-32–33 | Check all views with keyboard, narrow mobile and desktop layouts. Simulate failed writes and restart. Inspect logs for synthetic notes, verify access restrictions, document recovery and rehearse successful and failed restores. |

### Undo and correction checks for stages 3 and 4

- Correct 50 to 55 minutes on a 45-minute completion. Verify both values and the reason. Require separate correction and exception reasons for a past excuse.
- Undo each eligible state today. Verify retained history, restored order, pending minutes, counts and score. Record again and reject stale submissions from another tab.
- Leave an undone session pending overnight. Reconcile twice and verify exactly one automatic miss. Reject undo after midnight and on a past session corrected today.

Use deterministic unit tests for dates, validation and reports, real PostgreSQL integration tests for races and recovery, and browser tests for the three views. Keep a pass/fail record for each AC.

## Stage 5 hosting gate

Select a provider and single-owner identity before deployment. Deploy a production build behind an authenticated TLS proxy, isolate PostgreSQL and block direct backend access. Use synthetic data to verify signed-out and non-owner requests cannot read or write. Confirm logout revokes access. Test login, all three views, recording and reload on a real iPhone in Safari over cellular, then verify the same results on desktop. Test encrypted recovery before moving personal data. Record results before starting the pilot.

## Release decision

Run all MVP checks and manually complete draft → commit → daily outcomes and excuse → review → next-cycle revision. Confirm immutable baselines, no debt, usable layouts, persistence and recovery. Fix failures or record explicit owner-approved specification changes before release.

Begin the four-week pilot. Record setup time, daily administration time, adherence across settled weeks, exception frequency and weekly feedback on friction and rest. Compare with the manual trial. Use the 15-minute setup, under two minutes daily and roughly 80% adherence targets for learning only.
