import { correction, type Correction, type History, type HistorySession } from "../../shared/history.ts"
import type { PoolClient } from 'pg'
import type { Agenda, AgendaSession, OutcomeCommand } from '../../shared/agenda.ts'
import type { Version } from '../../shared/draft.ts'
import { calendar } from '../../shared/week.ts'
import { getExtraSessions } from './extra-sessions.ts'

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
  if (!active) return {date:null, sessions:[], extraSessions:[]}
  const date = calendar(active.snapshot, now).today
  const {rows} = await db.query<AgendaSession>(`
    SELECT id, department_name AS department, obligation_name AS name, planned_minutes AS minutes,
           revision, outcome, actual_minutes AS actual
    FROM session_state WHERE constitution_id=$1 AND scheduled_date=$2::date
    ORDER BY department_order, obligation_order
  `, [active.id, date])
  return {date, sessions:rows, extraSessions:await getExtraSessions(db,date,date)}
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

// Use coverage across all activated versions, including superseded constitutions.
export async function getHistory(db:PoolClient, active:Version|null, now:Date, requested?:string):Promise<History> {
  if (!active) return {date:null,today:null,first:null,zone:null,sessions:[]}
  const today = calendar(active.snapshot,now).today
  const date = requested ?? today
  const {rows:[coverage]} = await db.query(`
    SELECT to_char(min(effective_from),'YYYY-MM-DD') AS first
    FROM constitutions WHERE status IN ('active','superseded')
  `)
  if (date < coverage.first || date > today) throw new InvalidOutcome()
  const {rows} = await db.query<HistorySession>(`
    SELECT s.id, s.department_name AS department, s.obligation_name AS name,
           s.planned_minutes AS minutes, s.revision, s.outcome, s.actual_minutes AS actual,
           coalesce((SELECT jsonb_agg(jsonb_build_object(
             'revision',e.revision, 'action',e.action, 'actual',e.actual_minutes,
             'reason',e.reason, 'correctionReason',e.correction_reason,
             'recordedAt',e.recorded_at, 'source',e.source
           ) ORDER BY e.revision) FROM outcome_events e WHERE e.session_id=s.id),'[]') AS history
    FROM session_state s WHERE s.scheduled_date=$1::date
    ORDER BY s.department_order, s.obligation_order
  `,[date])
  return {date,today,first:coverage.first,zone:active.snapshot.zone,sessions:rows}
}

export async function correctOutcome(db:PoolClient, active:Version|null, now:Date,
  requested:string|undefined, input:Correction) {
  const parsed = correction.safeParse(input)
  if (!parsed.success) throw new InvalidOutcome()
  const {id,revision,actual,action,reason,exceptionReason} = parsed.data
  const history = await getHistory(db,active,now,requested)
  const target = history.sessions.find(s=>s.id===id)
  if (!target || target.revision!==revision) throw new OutcomeConflict()
  if (target.outcome==='Pending' || (action==='Missed' && history.date===history.today)
      || (action==='Completed' && actual<target.minutes)
      || (action==='Partial' && actual>=target.minutes)) throw new InvalidOutcome()
  await db.query(`
    INSERT INTO outcome_events(session_id,revision,action,actual_minutes,reason,source,recorded_at,correction_reason)
    VALUES ($1,$2,$3,$4,$5,'User',$6,$7)
  `,[id,revision+1,action,actual,exceptionReason??null,now,reason])
}
