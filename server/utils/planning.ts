import type { PoolClient } from 'pg'
import { z } from 'zod'
import { draft, type State } from '../../shared/draft.ts'

export const change = z.object({
  revision: z.number().int().nonnegative(),
  plan: draft,
  confirmedRemoval: z.uuid().optional()
})

export class DraftConflict extends Error {}
export class RemovalRequired extends Error {}

export async function planningTransaction(db: PoolClient, input?: z.infer<typeof change>) {
  await db.query('BEGIN')
  try {
    const {rows:[state]} = await db.query<State>('SELECT revision, plan FROM planning WHERE singleton FOR UPDATE')
    if (!state) throw new Error('Missing planning row')
    if (input) {
      const {revision,plan,confirmedRemoval} = input
      if (state.revision !== revision) throw new DraftConflict()
      for (const prior of state.plan?.departments ?? []) {
        if (prior.obligations.length && !plan.departments.some(d => d.id === prior.id) && confirmedRemoval !== prior.id)
          throw new RemovalRequired()
      }
      await db.query('UPDATE planning SET plan = $1, revision = revision + 1 WHERE singleton',[plan])
      state.plan = plan
      state.revision++
    }
    await db.query('COMMIT')
    return state
  } catch (error) {
    await db.query('ROLLBACK')
    throw error
  }
}
