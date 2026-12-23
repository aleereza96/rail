import pg from 'pg'
import { readFileSync } from 'node:fs'
import { change, InvalidPlan, DraftConflict, RemovalRequired, planningTransaction } from '../utils/planning'

const pool = new pg.Pool({
  host:'127.0.0.1', port:55432, database:'rail', user:'rail',
  password: () => readFileSync('.local/password','utf8'),
  max: 2
})
pool.on('error', () => console.error('Database connection interrupted'))
export default defineEventHandler(async event => {
  setResponseHeader(event,'Cache-Control','private, no-store')
  const host = getHeader(event,'host')
  const port = process.env.NITRO_PORT || '3210'
  if (!host || !['localhost:'+port,'127.0.0.1:'+port].includes(host) ||
      (getHeader(event,'origin') && getHeader(event,'origin') !== 'http://' + host))
    throw createError({statusCode:403})
  if (!['GET','PUT'].includes(event.method)) throw createError({statusCode:405})
  if (event.method === 'PUT' && getHeader(event,'origin') !== 'http://' + host)
    throw createError({statusCode:403})
  const input = event.method === 'PUT' ? change.safeParse(await readBody(event)) : null
  if (input && !input.success) throw createError({
    statusCode:422,
    statusMessage:'Only draft changes and confirmed planning actions are allowed. Committed sessions are read-only.'
  })
  const db = await pool.connect()
  try {
    return await planningTransaction(db, input?.data)
  } catch (error) {
    if (error instanceof DraftConflict) throw createError({statusCode:409,statusMessage:'Draft changed'})
    if (error instanceof InvalidPlan) throw createError({statusCode:422,statusMessage:'Add an obligation and keep each day within 1440 minutes'})
    if (error instanceof RemovalRequired) throw createError({statusCode:422,statusMessage:'Confirm department removal'})
    throw createError({statusCode:503,statusMessage:'Draft storage unavailable'})
  } finally {
    db.release()
  }
})
