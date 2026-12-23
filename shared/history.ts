import { z } from 'zod'
import type { AgendaSession } from './agenda.ts'

export const correction = z.strictObject({
  id:z.uuid(), revision:z.number().int().positive(),
  action:z.enum(['Completed','Partial','Missed','Excused']),
  actual:z.number().int().min(0).max(1440),
  reason:z.string().trim().min(1),
  exceptionReason:z.string().trim().min(1).optional()
}).refine(c => (c.action==='Excused') === !!c.exceptionReason)
  .refine(c => (c.action==='Excused' || c.action==='Missed') === (c.actual===0))

export type Correction = z.infer<typeof correction>
export type HistoryEvent = {
  revision:number
  action:Correction['action']|'Undo'
  actual:number|null
  source:'User'|'System'
  reason:string|null
  correctionReason:string|null
  recordedAt:string
}
export type HistorySession = AgendaSession & {history:HistoryEvent[]}
export type History = {
  date:string|null
  today:string|null
  first:string|null
  zone:string|null
  sessions:HistorySession[]
}
