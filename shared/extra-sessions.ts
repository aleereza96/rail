import { z } from 'zod'

export const extraSessionCommand = z.strictObject({
  action:z.literal('LogExtra'),
  id:z.uuid(),
  date:z.iso.date(),
  departmentId:z.uuid(),
  minutes:z.number().int().min(1).max(1440)
})

export type ExtraSessionCommand = z.infer<typeof extraSessionCommand>
export type ExtraSession = {id:string, date:string, department:string, minutes:number}
