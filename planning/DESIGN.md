# Minimal technical design · approved

The [product decisions](REVIEW.md) are approved. The owner approved all twelve technical decisions.

| ID | Decision |
| --- | --- |
| T1 | Modular monolith |
| T2 | Nuxt, TypeScript and Nitro |
| T3 | PostgreSQL |
| T4 | Immutable committed snapshots |
| T5 | Append-only outcome history |
| T6 | Generate sessions through today |
| T7 | Reconcile on request |
| T8 | Transactions, constraints and revision checks |
| T9 | Calculate reports from current outcomes |
| T10 | Develop locally, then host privately for iPhone access before the pilot |
| T11 | Encrypted backups and tested restoration |
| T12 | Five-stage [roadmap](ROADMAP.md) |

## Delivery and trust boundary

Use a single Nuxt + TypeScript application with Nitro routes and one PostgreSQL database. The responsive browser client renders Today, Constitution (including setup) and Review. One server owns validation, calendar calculations and writes. PostgreSQL supplies transactions, uniqueness and recovery. This costs a local database installation but avoids separate sync logic across tabs. Defer workers, offline writes, PWA packaging and external integrations.

Develop locally on a trusted single-user device first. Bind app and database to loopback, restrict database credentials to the owner, allow only expected hosts and reject cross-origin writes. Use private, noncached responses and omit bodies, notes and sensitive parameters from logs and errors. Stage 5 requires a private production deployment for iPhone Safari before the pilot. Keep PostgreSQL private. Never expose the development server. Require TLS and a single allowlisted identity through an authenticated proxy with no direct backend access. Test unauthorized reads and writes before storing personal data.

## Storage and service boundaries

- **Planning** owns singleton settings (IANA zone, week start, reconciliation cursor), an editable draft with revision, and immutable version snapshots with ordered departments and obligations. Validate trimmed case-insensitive department uniqueness, obligation fields and every weekday total on the server. Clone by value. Validate the full recurring week and separately preview the shortened first range. Key it by the boundary on or before activation. On a boundary the next start is seven days later. Lock calendar settings while queued and forever after activation. Withdrawal archives the snapshot and copies it into a fresh draft. Keep lifecycle metadata separate from content. Enforce one draft or queue via a single next slot, one active version and nonoverlapping activated date ranges with exclusive ends. Retain commitment and withdrawal events. Restrict snapshot writes to insertion and controlled lifecycle transitions.
- **Execution** stores sessions through today with a composite reference to the version's obligation and a unique key on version, obligation and local date. Resolve names and ordering through immutable snapshots. Store cycle start and planned minutes. No editable cycle table.
- **Outcomes** append one event per session revision with kind, source, instant, outcome, actual minutes and reasons as applicable. Unique session and revision pairs make the latest event the single logical current record. No event or a latest Undo means pending. Undo stores a reason and actor with no outcome or minutes. Check the latest revision even when pending, so an old request cannot replay after undo. Deny updates and deletes to the runtime role on event and baseline content tables.
- **Review** derives cycle options from coverage intervals and joins due sessions to latest events. Include empty cycles and departments. Show planned, pending, completed, partial, missed and excused counts. Pool counts before dividing completed by completed + partial + missed. Show the fraction and percentage rounded half up (1/8 → 13%) or “Not enough recorded sessions”. Mark the open cycle provisional. Corrections immediately affect the next read.
- **Extra sessions** append actual minutes to a separate table keyed by the submission UUID. Validate the expected local date under the planning lock and enforce the active version, department and recording date at insertion. Today reads entries for its local date. Review reads the selected cycle's entries and resolves labels through their immutable snapshots.

## One transaction per state request

1. Lock the singleton settings row, then sample the server clock once. Convert to a calendar date using the confirmed IANA zone and a timezone-aware date library. Store audit instants separately. Serializing requests is acceptable for one user.
2. Walk unprocessed local dates in order through today, revisiting the last open day. Activate a due queue before generating that day's sessions. Close its predecessor at that boundary. Otherwise reuse the active version. Skip dates before activation. Insert matching occurrences once, then append System Missed only for closed sessions whose latest state is Pending, including after Undo. Advance the cursor atomically. Use calendar increments across daylight-saving changes.
3. Serve the view or validate a command against reconciled state. Require expected draft revision, version, activation date or session revision as applicable. Reject stale confirmations with refreshed context. On initial activation today generate today's sessions before returning. Commit before showing success. On rollback show failure and reload authoritative state before retrying. Refresh on focus and local midnight.
4. Expose explicit actions for draft editing, preview, confirmed commit or withdrawal, declaration, confirmed excuse and reasoned correction (including same-outcome edits). Restrict declarations and excuses to today. Require both reasons when correcting to Excused. Allow reasoned Undo only for Completed, Partial or Excused sessions scheduled today. Recompute agenda and reports from the new revision. Reject stale undo after midnight even if the browser still shows yesterday. Never accept arbitrary session edits. Validate whole minutes up to 1440, Completed at least planned, Partial positive and below planned, Excused zero with trimmed reason, Missed zero only after close. A late declaration must return the reconciled miss for explicit correction. Commit reconciliation even when declining a stale command.

Today shows zero missed with no Missed action. It orders pending items by committed department and obligation, recommends the first and accepts any pending choice. Sum only pending planned minutes. Distinguish setup, waiting for activation and an empty scheduled day. Review offers session history and corrections.

## Recovery

Document owner-only encrypted logical backups with schema version and restore instructions. Restore into a fresh isolated database, check references, session uniqueness, revision chains and known report totals before switching connections. Preserve the original for rollback. Rehearse both valid and corrupt restores with synthetic data. Choose supported dependency versions and pin them at approved project setup.
