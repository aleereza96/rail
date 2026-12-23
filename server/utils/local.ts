import type { H3Event } from 'h3'
import pg from 'pg'
import { readFileSync } from 'node:fs'
export const pool = new pg.Pool({
  host:'127.0.0.1', port:55432, database:'rail', user:'rail',
  password: () => readFileSync('.local/password','utf8'),
  max: 2
})
pool.on('error', () => console.error('Database connection interrupted'))
export function checkLocalRequest(event:H3Event, methods:string[]) {
  setResponseHeader(event,'Cache-Control','private, no-store')
  const host = getHeader(event,'host')
  const port = process.env.NITRO_PORT || '3210'
  if (!host || !['localhost:'+port,'127.0.0.1:'+port].includes(host) ||
      (getHeader(event,'origin') && getHeader(event,'origin') !== 'http://' + host))
    throw createError({statusCode:403})
  if (!methods.includes(event.method)) throw createError({statusCode:405})
  if (event.method !== 'GET' && getHeader(event,'origin') !== 'http://' + host)
    throw createError({statusCode:403})
}
