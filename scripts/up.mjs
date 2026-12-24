import { execFileSync } from 'node:child_process'
import { readFileSync,writeFileSync } from 'node:fs'
import { provisionRuntime } from './runtime-role.mjs'
const database = process.env.RAIL_DATABASE ?? 'rail'
if (!/^(rail|rail_restore_[a-f0-9]{24})$/.test(database)) throw new Error('Invalid RAIL database')
execFileSync('docker',['compose','exec','-T','db','psql','-U','rail','-d',database,'-v','ON_ERROR_STOP=1','-1'],
  {input:readFileSync('scripts/schema.sql'),stdio:['pipe','inherit','inherit']})
await provisionRuntime(database)
const uid=process.getuid(), gid=process.getgid()
if (!uid) throw new Error('Run setup from a non-root user account.')
writeFileSync('.local/compose.env',`RAIL_UID=${uid}\nRAIL_GID=${gid}\nRAIL_DATABASE=${database}\n`)
execFileSync('docker',['compose','--env-file','.local/compose.env','up','-d','--build','--force-recreate','--no-deps','--wait','app'],{stdio:'inherit'})
