# Stage 6 · Private deployment

Use a personal Vercel Hobby project and a dedicated Neon Free project. Do not enable paid services. The Docker Compose app remains independent and loopback-only. Cloud deployment starts with a fresh database. No local routines or notes are copied.

1. Provision the database using [Neon setup](NEON.md). Keep the admin connection on the migration machine only.
2. Import the GitHub repository as a Nuxt project on Vercel using Node 22. Set the stable production URL as the GitHub OAuth app homepage and append `/auth/callback` for the callback URL. RAIL requests no repository scopes.
3. Set production-only environment variables in Vercel. Use `RAIL_CLOUD=1`, `RAIL_ORIGIN` (exact HTTPS origin without a trailing slash), `DATABASE_URL` (restricted pooled Neon URL), `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET` and `RAIL_SESSION_SECRET` (random 32 bytes encoded as hex). Leave secrets out of source control, previews and local Compose.
4. Push to `main` in `aleereza96/rail` to trigger production deployment. Check that the production deployment in Vercel matches the pushed commit and reaches Ready. Confirm the production hostname redirects to login, unauthenticated APIs return 401, the approved GitHub identity works and other accounts are refused. Verify sign-out invalidates the session and that the old cookie no longer grants access. Check persistence with synthetic data before entering personal records.

The owner check requires both GitHub ID 68989326 and login aleereza96. OAuth state and PKCE use a ten-minute browser cookie. The GitHub token is discarded after identity lookup. The session cookie expires after seven days and the database holds only its hash. To revoke all sessions, delete rows from rail_sessions using the database owner.

Run `npm run build` then `npm run test:cloud`. Run `npm run test:neon` with local PostgreSQL running. Build the Vercel target separately with `NITRO_PRESET=vercel npm run build`. These tests do not exercise live provider login.

## Stage 7 · iPhone installation

Open the production URL in Safari, use Share → Add to Home Screen, and launch RAIL. Verify the icon, standalone layout, owner login, Today view, reload and sign-out on the device. The app requires connectivity. No service worker or offline write queue is installed.
