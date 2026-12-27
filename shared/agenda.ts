import { z } from 'zod'
import { extraSessionCommand, type ExtraSession } from './extra-sessions.ts'

const target = { id:z.uuid(), revision:z.number().int().nonnegative() }
const reason = z.string().trim().min(1)
export const outcomeCommand = z.discriminatedUnion('action',[
  z.strictObject({...target,action:z.enum(['Completed','Partial']),actual:z.number().int().min(1).max(1440)}),
  z.strictObject({...target,action:z.literal('Excused'),reason,confirmed:z.literal(true)}),
  z.strictObject({...target,action:z.literal('Undo'),reason})
])
export type OutcomeCommand = z.infer<typeof outcomeCommand>
export const todayCommand = z.union([outcomeCommand,extraSessionCommand])
export type TodayCommand = z.infer<typeof todayCommand>
export type AgendaSession = {
  id:string
  department:string
  name:string
  minutes:number
  revision:number
  outcome:'Pending'|'Completed'|'Partial'|'Excused'|'Missed'
  actual:number|null
}
export type Agenda = {date:string|null, sessions:AgendaSession[], extraSessions:ExtraSession[]}
