# RAIL v0.1 — Product definition

## 1. Product thesis

RAIL is a personal routine governance system for people who know their priorities but repeatedly deviate from them when immediate distractions, spontaneous commitments or changing motivation compete for their time.

It converts recurring commitments into a dependable structure, reducing the number of times the user has to make the same decision. The product is about governing one's time, not maximizing output.

## 2. Initial user and problem

The initial user has employment, a job search, intellectual and creative interests, household and vehicle responsibilities, and a need for genuine recreation. They can formulate ambitious plans but may lose continuity through distraction, unplanned social commitments, or cycles of overwork and inactivity.

Jobs to be done:

- When I plan my week, let me decide in advance which areas of my life receive attention.
- When I open the app today, tell me what I have already committed to, without requiring another planning session.
- When I am tempted to abandon the routine, make the original commitment visible and a change deliberate.
- When circumstances change, let me make a legitimate exception without concealing it or creating punishment.
- When I review my week, show whether I showed up and which areas I neglected, so I can make a better next plan.

## 3. Product positioning

| Ordinary task manager | RAIL |
| --- | --- |
| Backlog of things to do | Finite recurring commitments |
| User reprioritizes throughout the day | User governs priorities in advance |
| Individual task completion | Adherence to a committed routine |
| Edits immediately rewrite the plan | Published commitments remain visible |
| Missed tasks can accumulate | Missed sessions close; no automatic debt |

RAIL complements LockedIn, a calendar and ScreenZen. It does not replace or integrate with any of them in v0.1.

## 4. Core concepts

- **Department:** named domain of life, such as career, household or education.
- **Obligation:** a recurring time commitment within a department, with selected weekdays and a planned duration.
- **Constitution:** a versioned collection of departments and obligations, either editable as a draft or committed for a cycle.
- **Session:** an occurrence of one obligation on a specific local calendar date.
- **Record:** the declared outcome of that session, including an explanation for an exception.
- **Extra session:** time already worked in a department on the current local date.

See [DOMAIN.md](DOMAIN.md) for precise definitions.

## 5. Example constitution

Illustrative configuration, not a mandatory routine or product default:

| Department | Obligation | Days | Minutes per occurrence |
| --- | --- | --- | ---: |
| Career & migration | Applications | Sat–Thu | 45 |
| Education | Serious study | Sat, Mon, Wed | 45 |
| Personal projects | LockedIn | Sun, Tue, Thu | 60 |
| Creativity | Music practice | Sun, Tue, Fri | 30 |
| Household | House reset | Daily | 15 |
| Life administration | Car, bills, errands review | Fri | 60 |
| Physical maintenance | Movement | Sat, Mon, Wed | 30 |
| Recreation & relationships | Protected leisure | Thu, Fri | 60 |

Employment and fixed appointments remain in the user's calendar in this example. RAIL can represent recurring work-related commitments, but it does not need to reproduce the full working day. An administrative session may contain several errands, but RAIL does not manage their task-level details.

Days are date-based, with no fixed start time in this release. The displayed agenda recommends an order; the user determines when each session happens around real appointments. Rest and social time can be scheduled as legitimate commitments without requiring productivity to unlock them.

## 6. Primary experience

### Today

- Show local date, remaining commitments and minutes planned.
- Present the next pending session using the constitution's order.
- Allow recording an outcome for any of today's pending sessions; order is guidance, not a mandatory queue.
- Allow partial completion and explicit exceptions today. Let the user undo a mistaken recording today with a reason and visible history.
- Show finished outcomes rather than deleting them.
- Log extra work done today by choosing an active department and entering minutes worked.

A session is not a timer. The user can work in LockedIn or elsewhere and return to RAIL to record the outcome.

### Constitution

- Show the active read-only routine and its cycle dates.
- Allow department and obligation editing in a separate draft.
- Preview the full weekly workload and any shortened first cycle separately. Lock calendar settings while queued and permanently after first activation.
- Make activation dates explicit and confirm commitment.
- Allow the next draft to be prepared during the week without modifying current commitments.

### Review

- Include every activated cycle, even one with zero sessions. Show planned, pending, completed, partial, missed and excused counts.
- Show the overall and per-department adherence defined in the domain model.
- Compare actual recorded outcomes with the committed baseline.
- Show extra sessions for the selected cycle with their dates, departments and minutes.
- Use that evidence to adjust the next draft, not retroactively change history.

These are the only three primary screens. Initial setup can be part of Constitution.

## 7. Success

The MVP is successful when the initial user can:

1. Set up a first weekly routine in roughly 15 minutes.
2. Identify today's commitments immediately, and spend less than two minutes per day administering them on ordinary days.
3. Sustain around 80% full-session adherence over four consecutive settled cycles, as a trial target rather than a judgment or required minimum.
4. Report fewer daily negotiations about commitments, while retaining adequate rest and flexibility.
5. Review recurring deviations without losing evidence of the original commitments.

Validation: run a 14-day manual pilot for workflow insights, followed by a four-week product pilot after implementation. Record approximate setup time, daily administration time, adherence, exception frequency and a short weekly self-report about friction. These are product learning targets, not enforced quotas or an obligation to continue an unsuitable routine.

## 8. Limits of the promise

RAIL protects the plan within its own application. It cannot force the user to work, detect whether work actually happened, block other applications, or compel compliance after the user closes it. Honest self-reporting and independent restriction tools remain necessary. The product must not imply otherwise.

See [PRINCIPLES.md](PRINCIPLES.md) and [MVP.md](MVP.md).
