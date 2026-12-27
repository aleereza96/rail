import type { AgendaSession } from './agenda.ts'
import type { ExtraSession } from './extra-sessions.ts'

export type Cycle = {
  start:string // Configured boundary and selection key, including a shortened first cycle.
  first:string // First applicable date.
  end:string   // Inclusive final date.
  provisional:boolean
}

export type Score = {
  planned:number
  pending:number
  completed:number
  partial:number
  missed:number
  excused:number
  denominator:number
  percent:number|null
}

export type DepartmentScore = Score & {id:string, name:string}
export type Review = {
  cycles:Cycle[]
  selected:Cycle|null
  overall:Score
  departments:DepartmentScore[]
  extraSessions:ExtraSession[]
  zone:string|null
  today:string|null
}

type Outcome = AgendaSession['outcome']

export function score(outcomes:Outcome[]):Score {
  const counts = {Completed:0, Pending:0, Partial:0, Missed:0, Excused:0}
  for (const outcome of outcomes) counts[outcome]++
  const denominator = counts.Completed + counts.Partial + counts.Missed
  return {
    planned:outcomes.length, completed:counts.Completed, pending:counts.Pending,
    partial:counts.Partial, missed:counts.Missed, excused:counts.Excused,
    denominator, percent:denominator ? Math.round(100 * counts.Completed / denominator) : null
  }
}
