import assert from 'node:assert/strict'
import test from 'node:test'
import { draft } from '../shared/draft.ts'

test('AC-11 · UUID uniqueness follows PostgreSQL regardless of letter case', () => {
  const item = {
    id:'abcdef01-1234-4321-8765-abcdeffedcba', name:'Practice', minutes:15, weekdays:[6]
  }
  const duplicate = {...item,id:item.id.toUpperCase()}
  const plan = {
    zone:'UTC', start:6,
    departments:[{id:crypto.randomUUID(),name:'Music',obligations:[item,duplicate]}]
  }
  assert.equal(draft.safeParse(plan).success,false)
})
