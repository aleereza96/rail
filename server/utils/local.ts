import { parseNeonUrl } from '../../shared/neon'
import type { H3Event } from 'h3'
import pg from 'pg'
import { readFileSync } from 'node:fs'
export const cloud = process.env.RAIL_CLOUD==='1' || process.env.VERCEL==='1' || process.env.NITRO_PRESET==='vercel'
const compose = process.env.RAIL_RUNTIME === 'compose'
const database = process.env.RAIL_DATABASE ?? 'rail'
if (!/^(rail|rail_restore_[a-f0-9]{24})$/.test(database)) throw new Error('Invalid RAIL database')
export const pool = new pg.Pool(cloud ? {
  ...(process.env.DATABASE_URL ? parseNeonUrl(process.env.DATABASE_URL) : {host:'unconfigured.invalid'}),
  max:2, connectionTimeoutMillis:8000, idleTimeoutMillis:5000
} : {
  host:compose ? 'db' : '127.0.0.1', port:compose ? 5432 : 55432, database, user:compose ? 'rail_runtime' : 'rail',
  password: () => readFileSync(compose ? '/run/secrets/runtime_password' : '.local/password','utf8'),
  max: 2
})
pool.on('error', () => console.error('Database connection interrupted'))
export function checkLocalRequest(event:H3Event, methods:string[]) {
  setResponseHeader(event,'Cache-Control','private, no-store')
  if (!methods.includes(event.method)) throw createError({statusCode:405})
  if (cloud) {
    if (!event.context.railOwner) throw createError({statusCode:401})
    return
  }
  const host = getHeader(event,'host')
  const port = process.env.NITRO_PORT || '3210'
  if (!host || !['localhost:'+port,'127.0.0.1:'+port].includes(host) ||
      (getHeader(event,'origin') && getHeader(event,'origin') !== 'http://' + host))
    throw createError({statusCode:403})
  if (event.method !== 'GET' && getHeader(event,'origin') !== 'http://' + host)
    throw createError({statusCode:403})
}
