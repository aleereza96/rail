import type { PoolClient } from 'pg'
import { closePending, getAgenda } from './outcomes.ts'
import { generateSessions } from './sessions.ts'
import { z } from 'zod'
import { draft, type State, type Planning, type Version } from '../../shared/draft.ts'
import { calendar, workload } from '../../shared/week.ts'

const revision = z.number().int().nonnegative()
export const change = z.union([
  z.object({revision,plan:draft,confirmedRemoval:z.uuid().optional()}).strict(),
  z.object({revision,action:z.literal('commit'),first:z.iso.date(),confirmed:z.literal(true)}).strict(),
  z.object({revision,action:z.literal('withdraw'),confirmed:z.literal(true)}).strict(),
  z.object({revision,action:z.literal('clone')}).strict()
])

export class DraftConflict extends Error {}
export class RemovalRequired extends Error {}
export class InvalidPlan extends Error {}

async function versions(db:PoolClient) {
  const {rows} = await db.query<Version & {status:string}>(`
    SELECT id, snapshot, status, to_char(effective_from,'YYYY-MM-DD') AS first
    FROM constitutions WHERE status IN ('active','queued')`)
  return {active:rows.find(r=>r.status==='active') ?? null,
    queued:rows.find(r=>r.status==='queued') ?? null}
}

// Call within a transaction before reading or mutating planning or execution state.
export async function reconcilePlanning(db:PoolClient, clock:()=>Date) {
  const {rows:[state]} = await db.query<State>('SELECT revision, plan FROM planning WHERE singleton FOR UPDATE')
  if (!state) throw new Error('Missing planning row')
  const now = clock()
  let {active,queued} = await versions(db)
  if (queued && queued.first <= calendar(queued.snapshot,now).today) {
    await db.query("UPDATE constitutions SET status='superseded', effective_until=$1 WHERE status='active'",[queued.first])
    await db.query("UPDATE constitutions SET status='active' WHERE id=$1",[queued.id])
    await db.query('UPDATE planning SET revision=revision+1 WHERE singleton')
    state.revision++
    active = queued
    queued = null
  }
  if (active) {
    const today = calendar(active.snapshot,now).today
    await generateSessions(db,today)
    await closePending(db,today,now)
  }
  return {state,now,active,queued}
}

export async function planningTransaction(db:PoolClient, input?:z.infer<typeof change>,
  clock:()=>Date = ()=>new Date()):Promise<Planning> {
  await db.query('BEGIN')
  try {
    const {state,now,active,queued} = await reconcilePlanning(db,clock)
    if (input) {
      if (input.revision !== state.revision) throw new DraftConflict()
      if ('plan' in input) {
        const {plan,confirmedRemoval} = input
        if (queued || (active && (!state.plan || plan.zone!==active.snapshot.zone || plan.start!==active.snapshot.start)))
          throw new DraftConflict()
        for (const prior of state.plan?.departments ?? []) {
          if (prior.obligations.length && !plan.departments.some(d=>d.id===prior.id) && confirmedRemoval!==prior.id)
            throw new RemovalRequired()
        }
        state.plan = plan
      } else if (input.action==='clone') {
        if (!active || queued || state.plan) throw new DraftConflict()
        state.plan = active.snapshot
      } else if (input.action==='withdraw') {
        if (!queued) throw new DraftConflict()
        await db.query("UPDATE constitutions SET status='withdrawn', withdrawn_at=$1 WHERE id=$2",[now,queued.id])
        state.plan = queued.snapshot
      } else {
        const plan = state.plan
        if (!plan || queued) throw new DraftConflict()
        const {today,start,next} = calendar(plan,now)
        const first = input.first
        if (first!==next && (active || first!==today)) throw new DraftConflict()
        if (!workload(plan,first,first===today?start:next).allowed) throw new InvalidPlan()
        await db.query(`INSERT INTO constitutions(id,snapshot,effective_from,committed_at,status)
          SELECT draft_id,$1,$2,$3,$4 FROM planning WHERE singleton`,[plan,first,now,first===today?'active':'queued'])
        if (first===today) await generateSessions(db,today)
        state.plan = null
      }
      await db.query(`UPDATE planning SET plan=$1,
        draft_id=CASE WHEN $1::jsonb IS NULL THEN NULL ELSE coalesce(draft_id,gen_random_uuid()) END,
        revision=revision+1 WHERE singleton`,[state.plan])
      state.revision++
    }
    const current = await versions(db)
    const agenda = await getAgenda(db,current.active,now)
    const result = {...state,...current,agenda,now:now.toISOString()}
    await db.query('COMMIT')
    return result
  } catch (error) {
    // Domain refusals occur before any command writes. Preserve prior reconciliation.
    if (error instanceof DraftConflict || error instanceof InvalidPlan || error instanceof RemovalRequired)
      await db.query('COMMIT')
    else await db.query('ROLLBACK')
    throw error
  }
}
