import test from 'node:test'
import assert from 'node:assert/strict'
import { draft, obligation, cycleStart } from '../shared/draft.ts'

const item = {id: crypto.randomUUID(), name:'Study', minutes:45, weekdays:[6,0]}
const dept = {id: crypto.randomUUID(), name:' Work ', obligations:[item]}
const plan = {zone:'Asia/Tehran',start:6,departments:[dept]}
test('AC-02,05 · normalize names and enforce department uniqueness',()=>{
  assert.equal(draft.parse(plan).departments[0].name,'Work')
  assert(!draft.safeParse({...plan,departments:[dept,{id:crypto.randomUUID(),name:'work',obligations:[]}]}).success)
  assert(draft.safeParse({...plan,departments:[{...dept,obligations:[item,{...item,id:crypto.randomUUID()}]}]}).success)
})
test('AC-05 · duration and weekdays',()=>{
  for(const minutes of [1,1440]) assert(obligation.safeParse({...item,minutes}).success)
  for(const bad of [{minutes:0},{minutes:1.5},{minutes:1441},{name:' '},{weekdays:[]},{weekdays:[7]},{weekdays:[1,1]}])
    assert(!obligation.safeParse({...item,...bad}).success)
})
test('AC-30 · configured zone and calendar boundary across DST',()=>{
  assert(!draft.safeParse({...plan,zone:'+03:30'}).success)
  const t = new Date('2026-03-09T03:30Z')
  assert.equal(cycleStart(t,'America/New_York',1),'2026-03-02')
  assert.equal(cycleStart(t,'Asia/Tehran',1),'2026-03-09')
})

import { calendar, workload } from '../shared/week.ts'
test('AC-07/08 · shortened Tuesday start validates the whole week',()=>{
  const {start,today,next} = calendar(plan,new Date('2026-03-03T12:00Z'))
  assert.equal(next,'2026-03-07')
  const monday = {...item,weekdays:[1],minutes:1440}
  const p = {...plan,departments:[{...dept,obligations:[monday]}]}
  const result = workload(p,today,start)
  assert.equal(result.initial.rows.length,4)
  assert.equal(result.initial.sessions,0)
  assert.equal(result.full.minutes,1440)
  assert(result.allowed)
  p.departments[0].obligations.push({...monday,id:crypto.randomUUID(),minutes:1})
  assert(!workload(p,today,start).allowed)
  assert.equal(calendar(plan,new Date('2026-03-07T12:00Z')).next,'2026-03-14')
})
