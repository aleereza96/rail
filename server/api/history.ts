import { z } from 'zod'
import { correction } from '../../shared/history'
import { checkLocalRequest, pool } from '../utils/local'
import { reconcilePlanning } from '../utils/planning'
import { getHistory, correctOutcome, OutcomeConflict, InvalidOutcome } from '../utils/outcomes'

export default defineEventHandler(async event => {
  checkLocalRequest(event,['GET','POST'])
  const date = z.iso.date().optional().safeParse(getQuery(event).date)
  const input = event.method==='POST' ? correction.safeParse(await readBody(event)) : null
  if (!date.success || (input && !input.success))
    throw createError({statusCode:422,statusMessage:'Invalid history date or correction'})
  const db = await pool.connect()
  try {
    await db.query('BEGIN')
    const {active,now} = await reconcilePlanning(db,()=>new Date())
    if (input?.success) await correctOutcome(db,active,now,date.data,input.data)
    const history = await getHistory(db,active,now,date.data)
    await db.query('COMMIT')
    return history
  } catch (error) {
    // Reconcile closed dates even when stale commands are rejected before writing.
    if (error instanceof OutcomeConflict || error instanceof InvalidOutcome) {
      await db.query('COMMIT')
      throw createError({statusCode:error instanceof OutcomeConflict ? 409 : 422,
        statusMessage:'Session changed or correction is invalid'})
    }
    await db.query('ROLLBACK')
    throw createError({statusCode:503,statusMessage:'History storage unavailable'})
  } finally {
    db.release()
  }
})
