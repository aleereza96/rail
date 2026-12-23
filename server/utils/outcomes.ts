import type { PoolClient } from 'pg'
import type { Agenda, AgendaSession, OutcomeCommand } from '../../shared/agenda.ts'
import type { Version } from '../../shared/draft.ts'
import { calendar } from '../../shared/week.ts'

export class OutcomeConflict extends Error {}
export class InvalidOutcome extends Error {}

// The caller holds the planning lock. A final Undo leaves a nonzero revision
// but no current outcome, so it closes exactly like an untouched session.
export async function closePending(db: PoolClient, today: string, now: Date) {
  await db.query(`
    INSERT INTO outcome_events(session_id,revision,action,actual_minutes,source,recorded_at)
    SELECT id,revision+1,'Missed',0,'System',$2 FROM session_state
    WHERE scheduled_date < $1::date AND outcome='Pending'
  `, [today, now])
}

export async function getAgenda(db: PoolClient, active: Version|null, now: Date): Promise<Agenda> {
  if (!active) return {date:null, sessions:[]}
  const date = calendar(active.snapshot, now).today
  const {rows} = await db.query<AgendaSession>(`
    SELECT id, department_name AS department, obligation_name AS name, planned_minutes AS minutes,
           revision, outcome, actual_minutes AS actual
    FROM session_state WHERE constitution_id=$1 AND scheduled_date=$2::date
    ORDER BY department_order, obligation_order
  `, [active.id, date])
  return {date, sessions:rows}
}

export async function recordOutcome(db: PoolClient, active: Version|null, now: Date, input: OutcomeCommand) {
  const {sessions} = await getAgenda(db,active,now)
  const target = sessions.find(s => s.id === input.id)
  if (!target || target.revision !== input.revision) throw new OutcomeConflict()
  if ((input.action==='Undo') !== (target.outcome!=='Pending')) throw new InvalidOutcome()

  let actual: number|null = null
  let reason: string|null = null
  if (input.action==='Excused' || input.action==='Undo') {
    reason = input.reason.trim()
    if (!reason) throw new InvalidOutcome()
    if (input.action==='Excused') {
      if (!input.confirmed) throw new InvalidOutcome()
      actual = 0
    }
  } else {
    actual = input.actual
    if (!Number.isInteger(actual) || actual < 1 || actual > 1440 ||
        (input.action==='Completed') !== (actual >= target.minutes)) throw new InvalidOutcome()
  }
  await db.query(`
    INSERT INTO outcome_events(session_id,revision,action,actual_minutes,reason,source,recorded_at)
    VALUES ($1,$2,$3,$4,$5,'User',$6)
  `, [target.id,target.revision+1,input.action,actual,reason,now])
}
