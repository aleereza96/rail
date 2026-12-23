import { mkdirSync, writeFileSync } from 'node:fs'
import { randomBytes } from 'node:crypto'
import { execFileSync } from 'node:child_process'

mkdirSync('.local', { recursive: true })
try {
  writeFileSync('.local/password', randomBytes(32).toString('hex'), { flag:'wx', mode:0o600 })
} catch (error) {
  if (error.code !== 'EEXIST') throw error
}
execFileSync('docker', ['compose','up','-d','--wait','db'], {stdio:'inherit'})
