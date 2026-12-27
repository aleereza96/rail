// Run only from a trusted migration workstation. Never deploy NEON_ADMIN_URL.
import { readFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import pg from 'pg'

import { parseNeonUrl } from '../shared/neon.ts'

export function configuration(env) {
  const admin = parseNeonUrl(env.NEON_ADMIN_URL,false)
  const runtime = parseNeonUrl(env.DATABASE_URL,true)
  if (admin.host!==runtime.host.replace('-pooler.','.') || admin.database!==runtime.database ||
      admin.password===runtime.password || runtime.password.length<24)
    throw new Error('Expected independent credentials on a matching endpoint')
  return {admin,runtime}
}

export async function migrate(db,password) {
  await db.query('BEGIN')
  try {
    await db.query('SET LOCAL search_path=public')
    const {rows:[target]} = await db.query(`
      SELECT quote_ident(datname) AS name FROM pg_database
      WHERE datname=current_database() AND datdba=current_user::regrole
    `)
    if (!target) throw new Error('Expected dedicated database owner')
    const {rowCount} = await db.query("SELECT FROM pg_roles WHERE rolname='rail_runtime'")
    if (!rowCount) {
      // Use SQL-created logins without Neon administrative memberships.
      await db.query("SET LOCAL password_encryption='scram-sha-256'")
      await db.query("CREATE ROLE rail_runtime LOGIN NOINHERIT NOCREATEDB NOCREATEROLE")
      await db.query("SELECT set_config('rail.runtime_secret',$1,true)",[password])
      await db.query(`DO $$ BEGIN
        EXECUTE format('ALTER ROLE rail_runtime PASSWORD %L', current_setting('rail.runtime_secret'));
      END $$`)
    }
    const {rowCount:restricted} = await db.query(`
      SELECT FROM pg_roles r WHERE r.rolname='rail_runtime' AND r.rolcanlogin
      AND NOT (r.rolsuper OR r.rolcreatedb OR r.rolcreaterole OR r.rolinherit OR r.rolreplication OR r.rolbypassrls)
      AND NOT EXISTS (SELECT FROM pg_auth_members WHERE member=r.oid)
      AND NOT EXISTS (SELECT FROM pg_shdepend WHERE refclassid='pg_authid'::regclass
                      AND refobjid=r.oid AND deptype='o')
    `)
    if (!restricted) throw new Error('Unsafe runtime role')
    await db.query(`REVOKE CREATE, TEMPORARY ON DATABASE ${target.name} FROM PUBLIC;
      REVOKE CREATE ON SCHEMA public FROM PUBLIC;`)
    await db.query(readFileSync(new URL('./schema.sql',import.meta.url),'utf8'))
    await db.query(`
      CREATE TABLE IF NOT EXISTS rail_sessions (
        token_hash text PRIMARY KEY,
        expires_at timestamptz NOT NULL
      );
      REVOKE ALL ON DATABASE ${target.name} FROM rail_runtime;
      REVOKE ALL ON SCHEMA public FROM rail_runtime;
      REVOKE ALL ON ALL TABLES IN SCHEMA public FROM rail_runtime;
      GRANT CONNECT ON DATABASE ${target.name} TO rail_runtime;
      GRANT USAGE ON SCHEMA public TO rail_runtime;
      GRANT SELECT, UPDATE (revision,plan,draft_id,generated_through) ON planning TO rail_runtime;
      GRANT SELECT, INSERT (id,snapshot,effective_from,committed_at,status),
        UPDATE (status,withdrawn_at,effective_until) ON constitutions TO rail_runtime;
      GRANT SELECT ON committed_obligations,session_state TO rail_runtime;
      GRANT INSERT (constitution_id,obligation_id,scheduled_date),
        SELECT (constitution_id,obligation_id,scheduled_date) ON sessions TO rail_runtime;
      GRANT SELECT, INSERT ON outcome_events, extra_sessions TO rail_runtime;
      GRANT SELECT, INSERT, DELETE ON rail_sessions TO rail_runtime;
    `)
    const {rowCount:safe} = await db.query(`
      SELECT 1 WHERE NOT (
        has_database_privilege('rail_runtime',current_database(),'CREATE,TEMP')
        OR has_schema_privilege('rail_runtime','public','CREATE')
        OR has_column_privilege('rail_runtime','constitutions','snapshot','UPDATE')
        OR has_any_column_privilege('rail_runtime','sessions','UPDATE')
        OR has_any_column_privilege('rail_runtime','outcome_events','UPDATE')
        OR EXISTS (SELECT FROM pg_class WHERE relnamespace='public'::regnamespace
                   AND relkind='r' AND (has_table_privilege('rail_runtime',oid,'TRUNCATE,TRIGGER')
                     OR (relname<>'rail_sessions' AND has_table_privilege('rail_runtime',oid,'DELETE'))))
      )
    `)
    if (!safe) throw new Error('Unexpected effective privileges')
    await db.query('COMMIT')
  } catch (error) {
    await db.query('ROLLBACK')
    throw error
  }
}

async function run() {
  const {admin,runtime} = configuration(process.env)
  const owner = new pg.Client(admin)
  try {
    await owner.connect()
    await migrate(owner,runtime.password)
  } finally { await owner.end() }
  const app = new pg.Client(runtime)
  try {
    await app.connect()
    const {rowCount} = await app.query("SELECT FROM planning WHERE singleton AND current_user='rail_runtime'")
    if (rowCount!==1) throw new Error('Runtime verification failed')
  } finally { await app.end() }
}

if (process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) {
  try {
    await run()
    console.log('Neon schema and restricted runtime connection verified.')
  } catch {
    console.error('Neon setup failed. Check the URL pair, owner permissions and runtime credentials. See planning/NEON.md.')
    process.exitCode = 1
  }
}
