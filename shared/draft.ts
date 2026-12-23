import type { Agenda } from './agenda.ts'
import { z } from 'zod'

export const days = ['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday']
export const zones = new Set([...Intl.supportedValuesOf('timeZone'), 'UTC'])
const name = z.string().trim().min(1, 'Enter a name.')
const weekday = z.number().int().min(0).max(6)
export const obligation = z.object({
  id: z.uuid(), name,
  minutes: z.number().int().min(1).max(1440),
  weekdays: z.array(weekday).min(1, 'Select at least one weekday.')
    .refine(a => new Set(a).size === a.length, 'Select each day once.')
})
const department = z.object({ id: z.uuid(), name, obligations: z.array(obligation) })
export const draft = z.object({
  zone: z.string().refine(v => zones.has(v), 'Choose a listed time zone.'),
  start: weekday,
  departments: z.array(department)
}).refine(d => new Set(d.departments.map(x => x.name.toLowerCase())).size === d.departments.length,
  'Department names must be unique.').refine(d => {
    const ids = d.departments.flatMap(x => [x.id, ...x.obligations.map(y => y.id)])
    return ids.length === new Set(ids.map(id => id.toLowerCase())).size
  }, 'Duplicate item identifier.')
export type Draft = z.infer<typeof draft>
export type Department = Draft['departments'][number]
export type Obligation = z.infer<typeof obligation>
export type State = { revision: number, plan: Draft | null }

export function cycleStart(instant: Date, zone: string, start: number) {
  const date = new Intl.DateTimeFormat('sv-SE', {timeZone: zone}).format(instant)
  const local = new Date(date + 'T00:00:00Z')
  local.setUTCDate(local.getUTCDate() - (local.getUTCDay() - start + 7) % 7)
  return local.toISOString().slice(0,10)
}

export type Version = { id:string, snapshot:Draft, first:string }
export type Planning = State & { active:Version|null, queued:Version|null, now:string, agenda:Agenda }
