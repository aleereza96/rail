import test from 'node:test'
import assert from 'node:assert/strict'
import { score } from '../shared/review.ts'

test('AC-25,27 · zero denominator and half-up rounding',()=>{
  assert.equal(score([]).percent,null)
  assert.equal(score(['Pending','Excused']).percent,null)
  assert.equal(score(['Missed','Partial']).percent,0)
  assert.equal(score(['Completed','Missed','Missed','Missed','Partial','Missed','Missed','Missed']).percent,13)
})

test('AC-27 · pending expires without changing the planned count',()=>{
  const settled = ['Completed','Completed','Completed','Completed','Completed','Completed','Partial','Missed','Excused'] as const
  assert.deepEqual(score([...settled,'Pending']),{
    planned:10,completed:6,pending:1,partial:1,missed:1,excused:1,denominator:8,percent:75
  })
  assert.deepEqual(score([...settled,'Missed']),{
    planned:10,completed:6,pending:0,partial:1,missed:2,excused:1,denominator:9,percent:67
  })
})
