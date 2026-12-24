# RAIL v0.1 · backup and recovery (AC-33)

Run commands from the project root on the trusted Docker host. These tools target the local PostgreSQL 17 Compose service and its public schema. They require Node, Docker Compose and the local database owner's credentials in `.local/password`. Keep the host, Docker socket and working tree private.

## Create a backup

1. Confirm the running app's database and matching Git revision. The default is `rail`. If the app already uses a restored database, export its matching `RAIL_DATABASE` value in this shell first.
2. Run `npm run backup`. Keep the printed filename and Git revision together. The archive is in `.local/backups/`. Record the backup time and a known settled cycle's counts for comparison. Use a quiet period before planned cutover so later changes are easy to identify.
3. The initial run generates a 32-byte owner-only key at `.local/backup.key`. Store a recovery copy of the key in a separate protected location, such as an encrypted owner-controlled vault. Preserve the exact binary bytes. Losing the key makes archives unreadable. Keep a second copy of each encrypted archive off the host. Exclude keys from the archive destination and from source control.
4. Take a fresh backup before migrations and repeat regularly during the pilot. This is a manual procedure. Keep the previous verified copy until the newer one has passed a restore rehearsal.

The script uses a read-only exported snapshot, a custom-format PostgreSQL dump and a manifest from that same snapshot. The manifest includes counts by cycle, department and outcome, the draft revision, version count and event count. The format identifier and SHA-256 digest of `scripts/schema.sql` are authenticated with the payload using AES-256-GCM and a fresh nonce. The archive and key must be regular owner-only files. Dumps stay in memory. The archive size limit is 128 MiB.

## Restore into a fresh database

1. Use the same project revision as the backup. On a replacement host, initialize the local Compose service with `npm run db` first. Restore the key to `.local/backup.key` and encrypted file to `.local/backups/` with their original names, owned by the current user and mode 0600. Only restore trusted RAIL archives. PostgreSQL restores executable database definitions.
2. Run `npm run restore -- FILENAME.rail`, substituting the printed basename. The script checks the format, schema digest and authentication tag before creating a random `rail_restore_` database. Only the new database receives the single-transaction restore. The restore replaces its empty template schema and recreates constraints. No destination name is accepted.
3. The command verifies baseline references, occurrence uniqueness, contiguous outcome revisions and matching manifest totals before printing the new database name. If it fails, leave the app connected to the original database. Check the archived revision, owner permissions, key, available disk space and Docker service. Retry with a known-good archive. A failed import attempts to remove only its own new database. An interruption can leave a partial isolated database for owner review.
4. Before switching, compare known settled totals and corrected sessions. For example, set `candidate` to the printed database name and use this read-only query. The query omits notes.

```sh
docker compose exec -T db psql -U rail -d "$candidate" -c \
  'SELECT cycle_start, outcome, count(*) FROM session_state GROUP BY 1,2 ORDER BY 1,2'
```

## Controlled cutover and rollback

Pause app writes. Account for any changes since the backup before proceeding. Preserve the original database and its prior `RAIL_DATABASE` setting. The restore tool never switches connections.

Stop the app with `docker compose stop app`. Use the same database selection for future backups.

```sh
export RAIL_DATABASE="$candidate"
npm run up
```

For local development only, start `RAIL_DATABASE="$candidate" npm run dev` on loopback. Confirm Review totals, historical labels and correction history before reopening writes. Opening the app can reconcile dates since the backup. If validation fails, stop the app and restore the previous database selection (`unset RAIL_DATABASE` for the default), then restart with the previous configuration. Check for any writes to the candidate before discarding it.

## Rehearsal

Run `npm run test:recovery` with Docker running. It creates isolated synthetic databases and a disposable key under `.local/`. The tested fixture contains one constitution, six sessions and nine events, including a correction to a system miss, an excuse and an audited undo. The test compares the full restored records and expected outcome totals, alters an encrypted byte and verifies rejection with both source and verified copy unchanged. It cleans up its own temporary databases and files. This rehearsal does not test an off-host key recovery or an actual production cutover.
