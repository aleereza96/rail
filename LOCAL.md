# Local RAIL preview

Use Node 22.20 or compatible, npm and Docker Compose v2. Start Docker Desktop first.

1. Install with `npm ci --legacy-peer-deps`.
2. Run `npm run up`. This builds Nuxt, starts PostgreSQL, applies the schema, provisions a restricted runtime login and starts the production app with Compose. Only compiled output goes into the app image. The local API expects localhost or 127.0.0.1 on port 3210. PostgreSQL listens locally on port 55432.
3. Open [RAIL](http://127.0.0.1:3210). Confirm the calendar settings and add a department, then add its recurring obligations. Each save writes the whole ordered draft with a revision check. Reload to see another tab's changes. Stage 2 adds preview, commitment, cloning, queue withdrawal and rollover on access. Active versions cannot be edited. Sessions are generated through today on access. Open [Today](http://127.0.0.1:3210/#today) for the local Stage 3 preview. Complete a session, report partial minutes, excuse with a reason or undo a recording on its scheduled day. Closed pending sessions become Missed on the next request. Use Session history in Today to inspect the event trail and correct a recorded result. Choose the scheduled date for late reports. A correction requires a reason and an excuse requires its own explanation.

Stop both services with `docker compose stop` and resume with `docker compose start`. Use `npm run up` after source changes. The generated `.local/compose.env` specifies the runtime UID, GID and database for Compose. Keep the named volume and credentials in `.local` together. Never delete the volume to upgrade. See [backup and recovery](planning/RECOVERY.md) before schema changes.

For development only, stop the app container with `docker compose stop app`, leave PostgreSQL running and use `npm run dev`. Never expose either service to a network. This build assumes a trusted single-user Mac and has no remote login.

## Verification

Run `npm test` for validation and calendar tests, `npm run test:db` with Docker running for isolated schema checks, and `npm run build` to compile the application. Each database test uses a temporary schema. Run `npm run test:browser` after building to exercise Chrome, Nitro and PostgreSQL together on a temporary loopback port. The draft is a singleton JSONB value. Committed snapshots use a separate table with a protection trigger. Restricted production roles are still pending.

With Chrome installed and the app running, use `node tests/editor.mjs` for a desktop and narrow browser smoke test. It intercepts the draft API with synthetic data. For the full path use the production-build browser check above.

## Weekly review

Choose [Review](http://127.0.0.1:3210/#review) for the current cycle or select a past week. The current score includes dates through today and remains provisional. Empty cycles stay selectable. The fraction counts completed sessions over completed, partial and missed sessions. Pending and excused sessions are shown separately. Open Session history to correct a session within the selected cycle and recalculate the scores.
