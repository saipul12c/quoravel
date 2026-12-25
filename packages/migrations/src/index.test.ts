import { describe, expect, it, vi } from 'vitest';
import { Migrator } from './index.js';
describe('Migrator',()=>{
 it('plans and applies migrations in id order',async()=>{
  const exec=vi.fn(async()=>{}); const migrator=new Migrator({exec}).register(
   {id:'002',up:async({adapter})=>adapter.exec('up2'),down:async({adapter})=>adapter.exec('down2')},
   {id:'001',up:async({adapter})=>adapter.exec('up1'),down:async({adapter})=>adapter.exec('down1')});
  expect(migrator.pending().map(m=>m.id)).toEqual(['001','002']);
  const result=await migrator.up(1); expect(result.applied).toEqual(['001']); expect(exec).toHaveBeenCalledWith('up1');
 });
 it('rejects duplicate ids and rolls back a batch',async()=>{
  const migrator=new Migrator({exec:async()=>{}}); const migration={id:'x',up:async()=>{},down:async()=>{}};
  migrator.register(migration); expect(()=>migrator.register(migration)).toThrow();
  await migrator.up(); expect(migrator.status()[0]).toMatchObject({applied:true});
  await migrator.down(); expect(migrator.status()[0]?.applied).toBe(false);
 });
});