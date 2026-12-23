import { outcomeCommand } from '../../shared/agenda'
import { checkLocalRequest, pool } from '../utils/local'
import { reconcilePlanning } from '../utils/planning'
import { getAgenda, recordOutcome, OutcomeConflict, InvalidOutcome } from '../utils/outcomes'

export default defineEventHandler(async event => {
  checkLocalRequest(event,['POST'])
  const parsed = outcomeCommand.safeParse(await readBody(event))
  if (!parsed.success) throw createError({statusCode:422,statusMessage:'Invalid session outcome'})
  const db = await pool.connect()
  try {
    await db.query('BEGIN')
    const {active,now} = await reconcilePlanning(db,()=>new Date())
    await recordOutcome(db,active,now,parsed.data)
    const agenda = await getAgenda(db,active,now)
    await db.query('COMMIT')
    return {agenda,now:now.toISOString()}
  } catch (error) {
    // State checks happen before the user event. Keep any midnight reconciliation.
    if (error instanceof OutcomeConflict || error instanceof InvalidOutcome) {
      await db.query('COMMIT')
      throw createError({statusCode:error instanceof OutcomeConflict ? 409 : 422,
        statusMessage:'Session changed or outcome is invalid'})
    }
    await db.query('ROLLBACK')
    throw createError({statusCode:503,statusMessage:'Outcome storage unavailable'})
  } finally {
    db.release()
  }
})
