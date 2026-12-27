import { todayCommand } from '../../shared/agenda'
import { checkLocalRequest, pool } from '../utils/local'
import { reconcilePlanning } from '../utils/planning'
import { getAgenda, recordOutcome, OutcomeConflict, InvalidOutcome } from '../utils/outcomes'
import { recordExtraSession, ExtraSessionConflict, InvalidExtraSession } from '../utils/extra-sessions'

export default defineEventHandler(async event => {
  checkLocalRequest(event,['POST'])
  const parsed = todayCommand.safeParse(await readBody(event))
  if (!parsed.success) throw createError({statusCode:422,statusMessage:'Invalid session recording'})
  const db = await pool.connect()
  try {
    await db.query('BEGIN')
    const {active,now} = await reconcilePlanning(db,()=>new Date())
    if (parsed.data.action === 'LogExtra') await recordExtraSession(db,active,now,parsed.data)
    else await recordOutcome(db,active,now,parsed.data)
    const agenda = await getAgenda(db,active,now)
    await db.query('COMMIT')
    return {agenda,now:now.toISOString()}
  } catch (error) {
    if (error instanceof ExtraSessionConflict || error instanceof InvalidExtraSession) {
      await db.query('COMMIT')
      throw createError({statusCode:error instanceof ExtraSessionConflict ? 409 : 422,
        statusMessage:error instanceof ExtraSessionConflict ? 'Extra session request changed or its date closed' : 'Invalid department or minutes'})
    }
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
