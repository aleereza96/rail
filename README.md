# RAIL

**Routine, Accountability, Intentional Living**

A minimal personal routine governance system.

> Decide deliberately. Execute consistently. Live freely.

RAIL turns deliberately chosen weekly commitments into a finite daily agenda, protects those commitments from impulsive edits, and makes consistency visible. It is not a task manager, a calendar replacement, or an operating-system blocker.

## Status

- Product specification: v0.1
- Status: Product decisions D1–D7 approved. T1–T12 approved.
- Initial audience: one person
- Implementation: Local application complete · Docker Compose

## Product documents

| Document | Purpose |
| --- | --- |
| [Product](docs/PRODUCT.md) | Problem, target user, product promise, flows, success measures |
| [Principles](docs/PRINCIPLES.md) | Governance policies, safeguards and behavioral rules |
| [MVP](docs/MVP.md) | Functional scope, acceptance criteria, non-goals and release gate |
| [Domain](docs/DOMAIN.md) | Entities, invariants, lifecycle, date handling and reporting semantics |

Read in that order. The domain document defines the precise semantics of the MVP; the principles constrain all product and implementation decisions. Resolve any inconsistencies explicitly before implementation.

## Essential product loop

1. Define departments and recurring obligations in a draft constitution.
2. Commit to a weekly cycle.
3. Open Today and execute the obligations already assigned to that date.
4. Record outcomes; use explicit exceptions when genuinely needed.
5. Follow the week's adherence and revise the next cycle if necessary.

RAIL is valuable only if this loop is simpler than maintaining it manually.

## Approved technical direction

- Nuxt + TypeScript; responsive web app, with Nuxt/Nitro server routes for server operations.
- PostgreSQL for durable persistence.
- Modular monolith; one user initially, no public signup or multi-tenancy.
- Installable PWA as a later delivery improvement if it does not delay the core workflow.

Run `npm ci --legacy-peer-deps` and `npm run up` with Docker Desktop running. Open [RAIL](http://127.0.0.1:3210). See [local setup](LOCAL.md) and [verification](planning/RELEASE.md). Hosting and iPhone verification are owner-managed.

## RAIL Zero — manual prototype

Until RAIL is built:

| Tool | Responsibility |
| --- | --- |
| Notebook | Weekly constitution, exception rules, review |
| Google Calendar | Recurring routine blocks and actual appointments |
| LockedIn | Session execution and focus tracking |
| ScreenZen | Independent phone distraction restriction |
| Dr. Watson | Optional accountability partner |

Keep one source for each responsibility. Do not build or duplicate multiple backlogs. Test a routine for 14 days and note points where the manual process is harder than it needs to be.

## Next step

The [seven approved decisions](planning/REVIEW.md) are reflected in the specification. Follow the [technical design](planning/DESIGN.md) and [implementation roadmap](planning/ROADMAP.md). See [local setup](LOCAL.md) and the [Stage 2 acceptance record](planning/STAGE-2.md).
