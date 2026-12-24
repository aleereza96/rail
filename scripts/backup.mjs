import { execFileSync } from 'node:child_process'
import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto'
import { lstatSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import pg from 'pg'

const maxBytes = 128 * 1024 * 1024
const header = Buffer.concat([
  Buffer.from('RAIL-v1\0'),
  createHash('sha256').update(readFileSync('scripts/schema.sql')).digest()
])
const identifier = () => randomBytes(12).toString('hex')
const databasePattern = /^(?:rail|rail_restore_[a-f0-9]{24}|rail_test_[a-f0-9]{24})$/

// pg tools run inside Compose. Suppress command diagnostics that can echo row data.
export function runTool(args,input) {
  try {
    return execFileSync('docker',['compose','exec','-T','db',...args],{
      input,stdio:['pipe','pipe','pipe'],maxBuffer:maxBytes
    })
  } catch {
    throw new Error('PostgreSQL command failed. Check Compose, disk space and backup size.')
  }
}

export async function connect(database) {
  if (!databasePattern.test(database)) throw new Error('Unexpected database name.')
  const db = new pg.Client({host:'127.0.0.1',port:55432,user:'rail',database,
    password:readFileSync('.local/password','utf8')})
  await db.connect()
  return db
}

function ownerFile(path,limit) {
  const info = lstatSync(path)
  if (!info.isFile() || info.nlink!==1 || info.uid!==process.getuid() || (info.mode & 0o077) || info.size>limit)
    throw new Error('Expected an owner-only local file within the size limit.')
  return readFileSync(path)
}

function getKey(dir,create) {
  const path = dir+'/backup.key'
  if (create) {
    mkdirSync(dir+'/backups',{recursive:true,mode:0o700})
    if (readdirSync(dir+'/backups').some(name=>name.endsWith('.rail'))) {
      // Never replace a lost key silently if encrypted archives already exist.
      return getKey(dir,false)
    }
    try {
      writeFileSync(path,randomBytes(32),{mode:0o600,flag:'wx'})
    } catch (err) {
      if (err.code!=='EEXIST') throw err
    }
  }
  const key = ownerFile(path,32)
  if (key.length!==32) throw new Error('Invalid backup key.')
  return key
}

// Compare the same MVCC snapshot used by pg_dump against the restored database.
async function manifest(db) {
  const {rows:[checks]} = await db.query(`
    SELECT (SELECT count(*) FROM planning)=1 AS singleton,
      NOT EXISTS (SELECT FROM outcome_events GROUP BY session_id
        HAVING min(revision)<>1 OR max(revision)<>count(*)) AS contiguous,
      NOT EXISTS (SELECT FROM sessions GROUP BY constitution_id,obligation_id,scheduled_date
        HAVING count(*)>1) AS unique_sessions,
      NOT EXISTS (SELECT FROM sessions s LEFT JOIN committed_obligations o
        ON o.constitution_id=s.constitution_id AND o.obligation_id=s.obligation_id
        WHERE o.obligation_id IS NULL OR s.planned_minutes<>o.planned_minutes
          OR s.scheduled_date<o.effective_from OR s.scheduled_date>=o.effective_until
          OR s.obligation_name<>o.obligation_name OR s.department_name<>o.department_name
          OR s.department_id<>o.department_id) AS baselines
  `)
  if (!Object.values(checks).every(Boolean)) throw new Error('Data integrity check failed.')
  const {rows} = await db.query(`
    SELECT (SELECT count(*) FROM constitutions) AS versions,
      (SELECT count(*) FROM outcome_events) AS events,
      (SELECT revision FROM planning) AS revision,
      (SELECT coalesce(jsonb_agg(t ORDER BY t.cycle,t.department,t.outcome),'[]') FROM (
        SELECT cycle_start::text AS cycle, department_id AS department, outcome, count(*) AS total
        FROM session_state GROUP BY cycle_start,department_id,outcome
      ) t) AS counts
  `)
  return JSON.stringify(rows)
}

export async function backup(database,dir='.local') {
  const db = await connect(database)
  try {
    await db.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY')
    const {rows:[{snapshot}]} = await db.query('SELECT pg_export_snapshot() AS snapshot')
    const summary = await manifest(db)
    const dump = runTool(['pg_dump','-U','rail','-Fc','--schema=public','--snapshot',snapshot,'-d',database])
    await db.query('COMMIT')
    const nonce = randomBytes(12)
    const cipher = createCipheriv('aes-256-gcm',getKey(dir,true),nonce)
    cipher.setAAD(header)
    const content = Buffer.concat([header,nonce,cipher.update(summary+'\n'),cipher.update(dump),
      cipher.final(),cipher.getAuthTag()])
    if (content.length>maxBytes) throw new Error('Archive over size limit.')
    const filename = Date.now()+'-'+identifier()+'.rail'
    writeFileSync(dir+'/backups/'+filename,content,{mode:0o600,flag:'wx'})
    return filename
  } finally {
    await db.end()
  }
}

export async function restore(filename,dir='.local') {
  if (!/^\d{13}-[a-f0-9]{24}\.rail$/.test(filename)) throw new Error('Expected archive filename.')
  const data = ownerFile(dir+'/backups/'+filename,maxBytes)
  if (!data.subarray(0,header.length).equals(header)) throw new Error('Archive format or schema mismatch.')
  const offset = header.length+12
  const cipher = createDecipheriv('aes-256-gcm',getKey(dir,false),data.subarray(header.length,offset))
  cipher.setAAD(header)
  cipher.setAuthTag(data.subarray(-16))
  // Never pass unauthenticated data to PostgreSQL or write plaintext to disk.
  const content = Buffer.concat([cipher.update(data.subarray(offset,-16)),cipher.final()])
  const boundary = content.indexOf(10)
  if (boundary<0) throw new Error('Missing archive manifest.')
  const target = 'rail_restore_'+identifier()
  runTool(['createdb','-U','rail','-T','template0',target])
  try {
    runTool(['pg_restore','-U','rail','--single-transaction','--clean','--if-exists','--no-owner','--no-acl','-d',target],
      content.subarray(boundary+1))
    const db = await connect(target)
    try {
      if (await manifest(db)!==content.toString('utf8',0,boundary)) throw new Error('Manifest mismatch.')
    } finally {
      await db.end()
    }
    return target
  } catch (error) {
    // Only this invocation's freshly created database may be discarded.
    runTool(['dropdb','-U','rail',target])
    throw error
  }
}

if (process.argv[1] && import.meta.url===pathToFileURL(resolve(process.argv[1])).href) {
  const [operation,filename,...extra] = process.argv.slice(2)
  try {
    if (operation==='create' && !filename) {
      const db = process.env.RAIL_DATABASE || 'rail'
      if (db.startsWith('rail_test_')) throw new Error('Unexpected database name.')
      console.log('Encrypted backup created in .local/backups/',await backup(db))
    } else if (operation==='restore' && filename && !extra.length) {
      console.log('Verified isolated database',await restore(filename))
    } else throw new Error('Invalid arguments.')
  } catch {
    console.error('Recovery command failed. Check the local key, archive, schema version and Compose. See planning/RECOVERY.md.')
    process.exitCode = 1
  }
}
