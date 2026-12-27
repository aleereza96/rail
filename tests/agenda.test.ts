import assert from 'node:assert/strict'
import test from 'node:test'
import { outcomeCommand, todayCommand } from '../shared/agenda.ts'

test('AC-15,18–21 · restrict declarations to allowed fields and require explicit reasons',()=>{
  const target = {id:crypto.randomUUID(),revision:0}
  const valid = [
    {action:'Completed',actual:1440}, {action:'Partial',actual:1},
    {action:'Excused',confirmed:true,reason:'Travel'}, {action:'Undo',reason:'Wrong row'}
  ]
  const invalid = [
    {action:'Missed'}, {action:'Completed',actual:0}, {action:'Partial',actual:1.1},
    {action:'Completed',actual:1441}, {action:'Partial',actual:10,minutes:12},
    {action:'Excused',confirmed:true,reason:'   '}, {action:'Excused',reason:'Travel'},
    {action:'Undo',reason:''}, {action:'Undo',reason:'mistake',revision:-1}
  ]
  for (const command of valid) assert(outcomeCommand.safeParse({...target,...command}).success)
  for (const command of invalid) assert(!outcomeCommand.safeParse({...target,...command}).success)
})

test('AC-34 · accept only a date, department, submission ID and valid whole minutes for extra work',()=>{
  const input = {action:'LogExtra',id:crypto.randomUUID(),date:'2026-03-06',
    departmentId:crypto.randomUUID(),minutes:1}
  assert(todayCommand.safeParse(input).success)
  assert(todayCommand.safeParse({...input,minutes:1440}).success)
  for (const overrides of [
    {minutes:0},{minutes:1.5},{minutes:1441},{date:'2026-02-30'},{departmentId:''},{outcome:'Completed'}
  ]) assert(!todayCommand.safeParse({...input,...overrides}).success)
})
