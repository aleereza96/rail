# Local RAIL preview

Use Node 22.20 or compatible, npm and Docker Compose v2. Start Docker Desktop first.

1. Install with `npm ci --legacy-peer-deps`.
2. Run `npm run db`. This creates a random credential in `.local/password` on first use and starts PostgreSQL 17 on 127.0.0.1 port 55432.
3. Run `npm run dev` and open [RAIL](http://127.0.0.1:3210). The local API only accepts localhost or 127.0.0.1 on port 3210.
4. Confirm the calendar settings and add a department, then add its recurring obligations. Each save writes the whole ordered draft with a revision check. Reload to see another tab's changes. Stage 2 adds preview, commitment, cloning, queue withdrawal and rollover on access. Active versions cannot be edited. Sessions are generated through today on access. Open [Today](http://127.0.0.1:3210/#today) for the local Stage 3 preview. Complete a session, report partial minutes, excuse with a reason or undo a recording on its scheduled day. Closed pending sessions become Missed on the next request. Use Session history in Today to inspect the event trail and correct a recorded result. Choose the scheduled date for late reports. A correction requires a reason and an excuse requires its own explanation.

Stop Nuxt with Ctrl+C and use `docker compose stop db` to stop PostgreSQL. Keep the named volume and credential together. Deleting the volume loses drafts. The SQL bootstrap runs only on first initialization. To upgrade an older local volume, run `docker compose exec -T db psql -U rail -d rail -v ON_ERROR_STOP=1 -1 < scripts/schema.sql` once before starting Nuxt. Do not expose this development setup to a network.

## Verification

Run `npm test` for validation and calendar tests, `npm run test:db` with Docker running for isolated schema checks, and `npm run build` to compile the application. Each database test uses a temporary schema. Run `npm run test:browser` after building to exercise Chrome, Nitro and PostgreSQL together on a temporary loopback port. The draft is a singleton JSONB value. Committed snapshots use a separate table with a protection trigger. Restricted production roles are still pending.

With Chrome installed and the dev server running, use `node tests/editor.mjs` for a desktop and narrow browser smoke test. It intercepts the draft API with synthetic data. For the full path use the production-build browser check above.

## Weekly review

Choose [Review](http://127.0.0.1:3210/#review) for the current cycle or select a past week. The current score includes dates through today and remains provisional. Empty cycles stay selectable. The fraction counts completed sessions over completed, partial and missed sessions. Pending and excused sessions are shown separately. Open Session history to correct a session within the selected cycle and recalculate the scores.
