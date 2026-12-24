import test from 'node:test'
import assert from 'node:assert/strict'
import { isOwner } from '../server/utils/owner.ts'
test('AC-32 · require both GitHub login and immutable account ID',()=>{
  assert(isOwner({login:'aleereza96',id:68989326}))
  for(const other of [null,{}, {login:'aleereza96',id:1},{login:'other',id:68989326}]) assert(!isOwner(other))
})
