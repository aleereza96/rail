import type { PoolClient } from 'pg'
import type { AgendaSession } from '../../shared/agenda.ts'
import type { Version } from '../../shared/draft.ts'
import { score, type Cycle, type Review } from '../../shared/review.ts'
import { addDays, calendar } from '../../shared/week.ts'
import { getExtraSessions } from './extra-sessions.ts'

export class InvalidCycle extends Error {}

// Reconciliation holds the planning lock and has already settled closed days.
export async function getReview(db:PoolClient, active:Version|null, now:Date, requested?:string):Promise<Review> {
  if (!active) {
    if (requested) throw new InvalidCycle()
    return {cycles:[],selected:null,overall:score([]),departments:[],extraSessions:[],zone:null,today:null}
  }
  const {start,today} = calendar(active.snapshot,now)
  const zone = active.snapshot.zone
  // Once activated, a plan covers every subsequent week until replaced.
  // Build the selector from that interval so it also includes weeks without sessions.
  const {rows:[coverage]} = await db.query<{first:string}>(`
    SELECT to_char(min(effective_from),'YYYY-MM-DD') AS first FROM constitutions
    WHERE status IN ('active','superseded')
  `)
  if (!coverage?.first) throw new Error('Missing constitution coverage')
  const cycles:Cycle[] = []
  for (let key=start; ; key=addDays(key,-7)) {
    const end = addDays(key,6)
    if (end < coverage.first) break
    cycles.push({start:key,first:key<coverage.first ? coverage.first : key,end,provisional:key===start})
  }
  const selected = cycles.find(c=>c.start===(requested ?? start))
  if (!selected) throw new InvalidCycle()
  const last = selected.provisional ? today : selected.end

  const {rows:departments} = await db.query<{id:string,name:string}>(`
    SELECT (d.value->>'id')::uuid AS id, d.value->>'name' AS name
    FROM constitutions c
    CROSS JOIN LATERAL jsonb_array_elements(c.snapshot->'departments') WITH ORDINALITY d
    WHERE c.status IN ('active','superseded') AND c.effective_from <= $1::date
      AND (c.effective_until IS NULL OR c.effective_until > $1::date)
    ORDER BY d.ordinality
  `,[selected.first])
  type Outcome = AgendaSession['outcome']
  const {rows} = await db.query<{department_id:string,outcome:Outcome}>(`
    SELECT department_id, outcome FROM session_state
    WHERE scheduled_date BETWEEN $1::date AND $2::date AND cycle_start=$3::date
  `,[selected.first,last,selected.start])
  const grouped = new Map<string,Outcome[]>()
  for (const row of rows) {
    const list = grouped.get(row.department_id) ?? []
    list.push(row.outcome)
    grouped.set(row.department_id,list)
  }
  return {
    cycles, selected, zone, today,
    extraSessions:await getExtraSessions(db,selected.first,last),
    overall:score(rows.map(r=>r.outcome)),
    departments:departments.map(d=>({...d,...score(grouped.get(d.id) ?? [])}))
  }
}
