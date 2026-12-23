import { pool, checkLocalRequest } from '../utils/local'
import { change, InvalidPlan, DraftConflict, RemovalRequired, planningTransaction } from '../utils/planning'

export default defineEventHandler(async event => {
  checkLocalRequest(event,['GET','PUT'])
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
