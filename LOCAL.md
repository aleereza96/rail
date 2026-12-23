# Local drafting preview

Use Node 22.20 or compatible, npm and Docker Compose v2. Start Docker Desktop first.

1. Install with `npm ci --legacy-peer-deps`.
2. Run `npm run db`. This creates a random credential in `.local/password` on first use and starts PostgreSQL 17 on 127.0.0.1 port 55432.
3. Run `npm run dev` and open [RAIL](http://127.0.0.1:3210). The local API only accepts localhost or 127.0.0.1 on port 3210.
4. Confirm the calendar settings and add a department, then add its recurring obligations. Each save writes the whole ordered draft with a revision check. Reload to see another tab's changes. No commitment or session generation is available in Stage 1.

Stop Nuxt with Ctrl+C and use `docker compose stop db` to stop PostgreSQL. Keep the named volume and credential together. Deleting the volume loses drafts. The SQL bootstrap runs only on first initialization. Do not expose this development setup to a network.

## Verification

Run `npm test` for validation and calendar tests, `npm run test:db` with Docker running for isolated schema checks, and `npm run build` to compile the application. The database test creates and drops only its own random schema. The draft is a singleton JSONB value. Later committed snapshots will have separate immutable storage and restricted roles.

With Chrome installed and the dev server running, use `node tests/editor.mjs` for a desktop and narrow browser smoke test. It intercepts the draft API with synthetic data. PostgreSQL persistence is tested separately.
