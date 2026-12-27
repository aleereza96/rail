// Run with the migration owner's credentials before starting the hosted process.
// Only the loopback Docker PostgreSQL instance is supported.
import { randomBytes } from 'node:crypto'
import { chmodSync, lstatSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import pg from 'pg'

export async function provisionRuntime(database = 'rail', port = 55432, dir = '.local') {
  if (!/^(rail|rail_restore_[a-f0-9]{24})$/.test(database)) throw new Error('Invalid RAIL database')
  const file = join(dir,'runtime-password')
  const local = { host:'127.0.0.1', port, database, options:'-c search_path=public' }
  const owner = new pg.Client({...local, user:'rail', password:readFileSync(join(dir,'password'),'utf8')})
  await owner.connect()
  try {
    await owner.query('BEGIN')
    const { rowCount } = await owner.query("SELECT FROM pg_roles WHERE rolname='rail_runtime'")
    if (!rowCount) {
      try {
        writeFileSync(file,randomBytes(32).toString('hex'),{flag:'wx',mode:0o600})
      } catch (err) {
        if (err.code!=='EEXIST') throw err
      }
    }
    // Never rotate the shared login when provisioning a restored database.
    const stat = lstatSync(file)
    if (!stat.isFile() || stat.nlink!==1) throw new Error('Unsafe runtime credential file')
    chmodSync(file,0o600)
    const password = readFileSync(file,'utf8')
    if (!/^[a-f0-9]{64}$/.test(password)) throw new Error('Invalid runtime credential')
    if (!rowCount) {
      // PostgreSQL utility commands do not take bind parameters. Use a
      // transaction-local setting so no password appears in command text.
      await owner.query(`
        SET LOCAL password_encryption='scram-sha-256';
        SET LOCAL log_parameter_max_length=0;
        SET LOCAL log_parameter_max_length_on_error=0;
        CREATE ROLE rail_runtime LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE
          NOINHERIT NOREPLICATION NOBYPASSRLS
      `)
      await owner.query("SELECT set_config('rail.runtime_password',$1,true)",[password])
      await owner.query(`DO $$ BEGIN
        EXECUTE format('ALTER ROLE rail_runtime PASSWORD %L', current_setting('rail.runtime_password'));
      END $$`)
    } else {
      const { rows:[role] } = await owner.query(`
        SELECT 1 FROM pg_roles WHERE rolname='rail_runtime' AND rolcanlogin
          AND NOT (rolsuper OR rolcreatedb OR rolcreaterole OR rolinherit OR rolreplication OR rolbypassrls)
          AND NOT EXISTS (SELECT FROM pg_auth_members WHERE member=pg_roles.oid)
          AND NOT EXISTS (SELECT FROM pg_shdepend WHERE refclassid='pg_authid'::regclass
            AND refobjid=pg_roles.oid AND deptype='o')
      `)
      if (!role) throw new Error('Refusing to reuse a privileged or incompatible runtime role')
    }
    // Dedicated RAIL databases only. PUBLIC otherwise permits temporary DDL.
    await owner.query(`
      REVOKE CREATE, TEMPORARY ON DATABASE "${database}" FROM PUBLIC;
      REVOKE CREATE ON SCHEMA public FROM PUBLIC;
      REVOKE ALL ON DATABASE "${database}" FROM rail_runtime;
      REVOKE ALL ON SCHEMA public FROM rail_runtime;
      REVOKE ALL ON ALL TABLES IN SCHEMA public FROM rail_runtime;
      GRANT CONNECT ON DATABASE "${database}" TO rail_runtime;
      GRANT USAGE ON SCHEMA public TO rail_runtime;
      GRANT SELECT, UPDATE (revision, plan, draft_id, generated_through) ON planning TO rail_runtime;
      GRANT SELECT, INSERT (id, snapshot, effective_from, committed_at, status),
        UPDATE (status, withdrawn_at, effective_until) ON constitutions TO rail_runtime;
      GRANT SELECT ON committed_obligations, session_state TO rail_runtime;
      GRANT INSERT (constitution_id, obligation_id, scheduled_date),
        SELECT (constitution_id, obligation_id, scheduled_date) ON sessions TO rail_runtime;
      GRANT SELECT, INSERT ON outcome_events, extra_sessions TO rail_runtime;
    `)
    await owner.query('COMMIT')
    const runtime = new pg.Client({...local,user:'rail_runtime',password})
    try {
      await runtime.connect()
      await runtime.query('SELECT revision FROM planning WHERE singleton')
    } finally { await runtime.end() }
  } catch (err) {
    await owner.query('ROLLBACK')
    throw err
  } finally { await owner.end() }
}

if (process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) {
  try {
    await provisionRuntime(process.env.RAIL_DATABASE)
    console.log('Restricted rail_runtime login verified')
  } catch (err) {
    console.error('Runtime setup failed. Check the database, schema and local credentials.',err.code ?? '')
    process.exitCode = 1
  }
}
