import { cycleStart, type Draft } from './draft.ts'

export function addDays(date:string, count:number) {
  const d = new Date(date + 'T00:00:00Z')
  d.setUTCDate(d.getUTCDate() + count)
  return d.toISOString().slice(0,10)
}

export function calendar(plan:Draft, now:Date) {
  const today = new Intl.DateTimeFormat('sv-SE',{timeZone:plan.zone}).format(now)
  const start = cycleStart(now,plan.zone,plan.start)
  return {today, start, next:addDays(start,7)}
}

export function workload(plan:Draft, first:string, boundary:string) {
  const obligations = plan.departments.flatMap(d=>d.obligations)
  const week = Array.from({length:7},(_,i)=>{
    const day = (plan.start+i)%7
    const items = obligations.filter(o=>o.weekdays.includes(day))
    return {day, date:addDays(boundary,i), sessions:items.length,
      minutes:items.reduce((total,o)=>total+o.minutes,0)}
  })
  const summarize = (rows:typeof week) => ({
    rows, minutes:rows.reduce((sum,d)=>sum+d.minutes,0),
    sessions:rows.reduce((sum,d)=>sum+d.sessions,0)
  })
  return {
    full:summarize(week),
    initial:summarize(week.filter(d=>d.date>=first)),
    allowed:obligations.length>0 && week.every(d=>d.minutes<=1440)
  }
}
