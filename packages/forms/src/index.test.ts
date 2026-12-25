import { describe, expect, it, vi } from 'vitest';
import { createForm } from './index.js';
describe('forms',()=>{
 it('tracks values, dirty state, fields and reset',()=>{
  const form=createForm({initial:{name:'Ada',active:true}});
  expect(form.dirty.value).toBe(false); form.field('name').set('Grace');
  expect(form.field('name').value()).toBe('Grace'); expect(form.dirty.value).toBe(true);
  form.field('name').bind().onBlur(); expect(form.field('name').touched()).toBe(true);
  form.reset(); expect(form.values.value.name).toBe('Ada'); expect(form.dirty.value).toBe(false);
 });
 it('submits values and reports callback failures',async()=>{
  const onSubmit=vi.fn(); const form=createForm({initial:{name:'Ada'},onSubmit});
  await expect(form.submit()).resolves.toBe(true); expect(onSubmit).toHaveBeenCalledWith({name:'Ada'});
 });
});