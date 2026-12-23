import { z } from 'zod'
import { checkLocalRequest, pool } from '../utils/local'
import { reconcilePlanning } from '../utils/planning'
import { getReview, InvalidCycle } from '../utils/review'

export default defineEventHandler(async event => {
  checkLocalRequest(event,['GET'])
  const cycle = z.iso.date().optional().safeParse(getQuery(event).cycle)
  if (!cycle.success) throw createError({statusCode:422,statusMessage:'Invalid cycle date'})
  const db = await pool.connect()
  try {
    await db.query('BEGIN')
    const {active,now} = await reconcilePlanning(db,()=>new Date())
    const review = await getReview(db,active,now,cycle.data)
    await db.query('COMMIT')
    return review
  } catch (error) {
    if (error instanceof InvalidCycle) {
      await db.query('COMMIT')
      throw createError({statusCode:422,statusMessage:'Cycle outside the committed routine'})
    }
    await db.query('ROLLBACK')
    throw createError({statusCode:503,statusMessage:'Review unavailable'})
  } finally {
    db.release()
  }
})
