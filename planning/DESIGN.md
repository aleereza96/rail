# Minimal technical design · proposed

Approval covers the [behavior decisions](REVIEW.md), delivery model, persistence strategy and [roadmap](ROADMAP.md). Record explicit approval or amendments before implementation.

## Delivery and trust boundary

Use a single Nuxt + TypeScript application with Nitro routes and one PostgreSQL database. The responsive browser client renders Today, Constitution (including setup) and Review. One server owns validation, calendar calculations and writes. PostgreSQL supplies transactions, uniqueness and recovery. This costs a local database installation but avoids separate sync logic across tabs. Defer workers, offline writes, PWA packaging and external integrations.

Propose local delivery on a trusted single-user device first. Bind app and database to loopback, restrict database credentials to the owner, allow only expected hosts and reject cross-origin writes. Use private, noncached responses and omit bodies, notes and sensitive parameters from logs and errors. Local delivery limits phone use to viewport testing. If actual phone access is required for the pilot, move private hosting into scope before that pilot. Require TLS and a single allowlisted identity through an authenticated proxy with no direct backend access. Test unauthorized reads and writes before storing personal data.

## Storage and service boundaries

- **Planning** owns singleton settings (IANA zone, week start, reconciliation cursor), an editable draft with revision, and immutable version snapshots with ordered departments and obligations. Validate trimmed case-insensitive department uniqueness, obligation fields and every weekday total on the server. Clone by value. Keep lifecycle metadata separate from content. Enforce one draft or queue via a single next slot, one active version and nonoverlapping activated date ranges with exclusive ends. Retain commitment and withdrawal events. Restrict snapshot writes to insertion and controlled lifecycle transitions.
- **Execution** stores sessions through today with a composite reference to the version's obligation and a unique key on version, obligation and local date. Resolve names and ordering through immutable snapshots. Store cycle start and planned minutes. No editable cycle table.
- **Outcomes** append one event per session revision with outcome, actual minutes, source, instant, exception reason and correction reason as applicable. Unique session and revision pairs make the latest event the single logical current record. No event means pending. Deny updates and deletes to the runtime role on event and baseline content tables.
- **Review** derives cycle options from coverage intervals and joins due sessions to latest events. Include empty departments. Show planned, pending, completed, partial, missed and excused counts. Pool counts before dividing completed by completed + partial + missed. Show the fraction and rounded percentage or “Not enough recorded sessions”. Mark the open cycle provisional. Corrections immediately affect the next read.

## One transaction per state request

1. Lock the singleton settings row, then sample the server clock once. Convert to a calendar date using the confirmed IANA zone and a timezone-aware date library. Store audit instants separately. Serializing requests is acceptable for one user.
2. Walk unprocessed local dates in order through today, revisiting the last open day. Activate a due queue before generating that day's sessions. Close its predecessor at that boundary. Otherwise reuse the active version. Skip dates before activation. Insert matching occurrences once, then append System Missed only for closed sessions with no event. Advance the cursor atomically. Use calendar increments across daylight-saving changes.
3. Serve the view or validate a command against reconciled state. Require expected draft revision, version, activation date or session revision as applicable. Reject stale confirmations with refreshed context. On initial activation today generate today's sessions before returning. Commit before showing success. On rollback show failure and reload authoritative state before retrying. Refresh on focus and local midnight.
4. Expose explicit actions for draft editing, preview, confirmed commit or withdrawal, declaration, confirmed excuse and reasoned correction. Never accept arbitrary session edits. Validate whole minutes up to 1440, Completed at least planned, Partial positive and below planned, Excused zero with trimmed reason, Missed zero only after close. A late declaration must return the reconciled miss for explicit correction. Commit reconciliation even when declining a stale command.

Today orders pending items by committed department and obligation, recommends the first and accepts any pending choice. Sum only pending planned minutes. Distinguish setup, waiting for activation and an empty scheduled day. Review offers session history and corrections.

## Recovery

Document owner-only encrypted logical backups with schema version and restore instructions. Restore into a fresh isolated database, check references, session uniqueness, revision chains and known report totals before switching connections. Preserve the original for rollback. Rehearse both valid and corrupt restores with synthetic data. Choose supported dependency versions and pin them at approved project setup.
