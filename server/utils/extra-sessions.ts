import type { PoolClient } from 'pg'
import type { Version } from '../../shared/draft.ts'
import { extraSessionCommand, type ExtraSession, type ExtraSessionCommand } from '../../shared/extra-sessions.ts'
import { calendar } from '../../shared/week.ts'

export class ExtraSessionConflict extends Error {}
export class InvalidExtraSession extends Error {}

// Reconciliation has established the active version and sampled the clock.
export async function recordExtraSession(db:PoolClient, active:Version|null, now:Date, input:ExtraSessionCommand) {
  const parsed = extraSessionCommand.safeParse(input)
  if (!parsed.success) throw new InvalidExtraSession()
  const {id,date,departmentId,minutes} = parsed.data
  if (!active || calendar(active.snapshot,now).today !== date) throw new ExtraSessionConflict()
  if (!active.snapshot.departments.some(department => department.id.toLowerCase() === departmentId.toLowerCase()))
    throw new InvalidExtraSession()

  const {rowCount} = await db.query(`
    INSERT INTO extra_sessions(id,constitution_id,department_id,local_date,actual_minutes,recorded_at)
    VALUES ($1,$2,$3,$4,$5,$6) ON CONFLICT (id) DO NOTHING
  `,[id,active.id,departmentId,date,minutes,now])
  if (rowCount) return
  const {rows} = await db.query(`
    SELECT 1 FROM extra_sessions WHERE id=$1 AND constitution_id=$2
      AND department_id=$3 AND local_date=$4 AND actual_minutes=$5
  `,[id,active.id,departmentId,date,minutes])
  if (!rows.length) throw new ExtraSessionConflict()
}

export async function getExtraSessions(db:PoolClient, first:string, last:string):Promise<ExtraSession[]> {
  const {rows} = await db.query<ExtraSession>(`
    SELECT e.id, to_char(e.local_date,'YYYY-MM-DD') AS date,
           d.value->>'name' AS department, e.actual_minutes AS minutes
    FROM extra_sessions e JOIN constitutions c ON c.id=e.constitution_id
    CROSS JOIN LATERAL jsonb_array_elements(c.snapshot->'departments') d
    WHERE e.local_date BETWEEN $1::date AND $2::date AND (d.value->>'id')::uuid=e.department_id
    ORDER BY e.local_date DESC, e.recorded_at DESC, e.id
  `,[first,last])
  return rows
}
