# Working on RAIL v0.1

**Design approval pending.** Until the owner explicitly approves the technical design, limit work to specification review and planning. Do not scaffold the app, install project dependencies, create migrations, provision infrastructure or start integrations. Publishing this proposal does not constitute approval.

## Sources of truth

Read [README](README.md), then [Product](docs/PRODUCT.md), [Principles](docs/PRINCIPLES.md), [MVP](docs/MVP.md) and [Domain](docs/DOMAIN.md) in order. Principles constrain every decision. MVP defines scope and acceptance. Domain defines precise behavior. The README stack is advisory and the example routine is illustrative.

Start with the [approved product decisions](planning/REVIEW.md), [technical proposal](planning/DESIGN.md) and [roadmap](planning/ROADMAP.md). D1–D7 are settled, including today-only exceptions and audited same-day undo. Design and roadmap remain proposals. Surface new conflicts with document sections, affected ACs and a concrete example. Never silently change the specification.

## After approval

- Trace each change to MVP criteria and include tests for the affected behavior. Report checks run and any gaps. No build or test commands exist yet.
- Keep one user and three primary views. Check MVP non-goals before adding dependencies, screens or automation.
- Enforce transitions at the service and persistence boundaries. Keep committed content immutable, history append-only and reports derived. Never carry missed work forward.
- Test date-sensitive changes with a controlled clock in the configured zone. Include repeat requests, stale tabs and missed dates.
- Use synthetic fixtures. Keep personal notes, credentials, logs and database dumps out of Git. Never log exception or correction text.
- Check the complete MVP release gate before release. Pilot targets do not determine eligibility.
