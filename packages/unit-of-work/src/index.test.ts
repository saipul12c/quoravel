import { describe, expect, it, vi } from 'vitest';
import { UnitOfWork } from './index.js';
describe('UnitOfWork',()=>{
 it('detects changes and commits insert, update and delete atomically',async()=>{
  const uow=new UnitOfWork(); const fresh={id:1}; const existing={id:2,name:'old'}; const removed={id:3};
  uow.register(fresh,'new'); uow.register(existing); uow.register(removed); existing.name='new'; uow.remove(removed);
  expect(uow.detectChanges()).toBe(1);
  const calls:string[]=[]; const port={begin:async()=>{calls.push('begin')},persist:async(change:{type:string})=>{calls.push(change.type)},commit:async()=>{calls.push('commit')},rollback:async()=>{calls.push('rollback')}};
  await expect(uow.commit(port)).resolves.toEqual({inserted:1,updated:1,deleted:1});
  expect(calls).toEqual(['begin','insert','update','delete','commit']); expect(uow.isDirty()).toBe(false);
 });
 it('rolls back on persistence failure',async()=>{
  const uow=new UnitOfWork(); uow.register({id:1},'new'); const rollback=vi.fn(async()=>{});
  await expect(uow.commit({begin:async()=>{},persist:async()=>{throw new Error('fail')},commit:async()=>{},rollback})).rejects.toThrow('fail');
  expect(rollback).toHaveBeenCalledOnce();
 });
});