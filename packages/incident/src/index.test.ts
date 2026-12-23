import { describe, expect, it } from 'vitest';
import { IncidentManager } from './index.js';
describe('IncidentManager',()=>{
 it('tracks status transitions, notes and resolution time',()=>{
  let now=10; const manager=new IncidentManager({now:()=>now++});
  const incident=manager.open({title:'API down',severity:'sev1',services:['api']});
  expect(incident.status).toBe('investigating'); manager.note(incident.id,'Investigating logs','ops');
  const updated=manager.update(incident.id,'identified','Root cause found'); expect(updated?.timeline).toHaveLength(3);
  const resolved=manager.resolve(incident.id); expect(resolved?.resolvedAt).toBeDefined();
  expect(manager.update(incident.id,'monitoring')).toBeUndefined();
 });
 it('filters incidents and isolates returned snapshots',()=>{
  const manager=new IncidentManager(); const incident=manager.open({title:'Queue lag',services:['queue']});
  incident.services.push('mutated'); expect(manager.get(incident.id)?.services).toEqual(['queue']);
  expect(manager.list({service:'queue'})).toHaveLength(1); expect(manager.list({severity:'sev1'})).toHaveLength(0);
 });
});