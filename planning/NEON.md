# Stage 6 · Neon PostgreSQL

Use a dedicated RAIL database and owner-controlled project. The migration changes grants for PUBLIC and the runtime login on the selected database. Keep other applications in separate databases. The existing Docker setup, volume, backup script and local credentials remain independent.

## Provisioning

1. Use a trusted migration workstation with the project Node version. Verify the branch, database owner, database name, endpoint and backup before applying a schema change. Start with an empty rehearsal database and synthetic fixtures. The script neither creates cloud resources nor transfers local data.
2. Inject **NEON_ADMIN_URL** only into the migration process from a secret manager. Use the direct owner connection, with role creation rights. Never put it in the app deployment, browser bundle, repository, screenshots or command history.
3. Inject **DATABASE_URL** for the same database and branch. Use the pooled hostname with the `-pooler` suffix and the username `rail_runtime`. Supply an independent password of at least 24 characters from a password manager. Percent-encode reserved characters in URL credentials. Use the standard Neon hostname and port 5432. The parser verifies the TLS certificate and hostname, enables channel binding when available and rejects insecure sslmode settings.
4. For a fresh installation, let the script create the login with SQL. Neon management-created roles can receive administrative memberships. The script rejects privileged, object-owning and inherited runtime roles. It does not rotate an existing login's password. See [Neon role management](https://neon.com/docs/manage/roles).
5. Run `node --experimental-strip-types scripts/neon.mjs`. Disable shell tracing, SQL bind logging and query logging that could record secrets during migration. The script applies the schema and restricted grants transactionally, then verifies a pooled runtime read. A failed post-commit connection check can leave the migration applied. Correct the credentials or network issue and rerun before cutover.
6. Supply only **DATABASE_URL** for the app's database access. The hosted-only `rail_sessions` table holds token hashes and expiry times. The login may read, insert and remove these session entries. Its permissions on routine data exclude deletion, alteration of committed content and mutation of prior outcomes. Test authentication, logout, unauthorized access and the full routine with synthetic data before migration of personal records.

Run `node --experimental-strip-types --test tests/neon.mjs` for the URL checks and disposable PostgreSQL 17 rehearsal. It uses the existing Docker image with an isolated in-memory database and a non-superuser owner. This test does not verify Neon connectivity, provider policy, TLS or the actual connection pool.

## Backup and restore

The Docker commands in [RECOVERY.md](RECOVERY.md) target local Compose only. Running them does **not** back up Neon. Verify the project's actual restore window in Neon and record the source branch, UTC checkpoint, application Git revision and settled cycle totals. Before any production data transfer, rehearse the following with synthetic corrected records.

1. Use the [direct endpoint for PostgreSQL tools](https://neon.com/docs/connect/connection-pooling). Use a trusted workstation with verified TLS, a compatible PostgreSQL client, owner-only credential files and an encrypted backup destination. Keep the encryption key separate. Avoid embedding URLs in command arguments. Supply the source and restore endpoints through distinct libpq service profiles with `sslmode=verify-full`.
2. Pause writes for a consistent cutover. Back up the public schema and data, excluding authentication sessions. The following example uses an existing age recipient and a unique path provided by the operator. Run in a shell supporting pipefail. Do not retain a failed pipeline's partial output as a backup.

```sh
set -euo pipefail
umask 077
PGSERVICE=rail_source pg_dump -Fc --schema=public --exclude-table-data=public.rail_sessions \
  --no-owner --no-acl | age -r "$BACKUP_RECIPIENT" -o "$NEW_ARCHIVE"
```

3. Restore only to a **new empty** database on a separate isolated branch with no application traffic. Verify the target service name, endpoint and database independently. Do not use an existing production DSN or an in-place restore. Verify decryption completely before running PostgreSQL tools. Use an empty private directory on encrypted temporary storage. Remove the temporary dump after the rehearsal.

```sh
age -d -i "$BACKUP_IDENTITY" -o "$PRIVATE_DIR/restore.dump" "$NEW_ARCHIVE"
PGSERVICE=rail_isolated pg_restore --dbname=service=rail_isolated --single-transaction \
  --no-owner --no-acl --clean --if-exists "$PRIVATE_DIR/restore.dump"
```

4. The clean option replaces the target's empty public schema. If any check fails, leave the original untouched. Run provisioning on the isolated target with its own URL pair. Check zero rows in `rail_sessions`, restored triggers and constraints, one planning row, unique occurrences, contiguous per-session revisions and matching settled cycle totals. Verify historical corrections and immutable labels in a private rehearsal instance. Repeat authentication and denied-write tests. Provider-native copies may contain sessions, so invalidate all copied sessions before serving a restored instance.
5. Switch the deployment's pooled runtime URL only after those checks and explicit cutover authorization. Require a new login. Keep the original branch and previously verified archive for rollback. If verification fails, pause traffic, reconcile any post-switch writes, then restore the previous runtime configuration. Keep copies private and apply the owner's retention policy.

This remote backup procedure requires a real isolated rehearsal before production use. No hosted migration, credential provisioning or remote backup has been performed by the local tests.
