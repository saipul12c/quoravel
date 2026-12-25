import { describe, expect, it } from 'vitest';
import { SchemaIntrospector, diffSchemas } from './index.js';
const users={name:'users',columns:[{name:'id',type:'integer',nullable:false,defaultValue:null},{name:'email',type:'text',nullable:false,defaultValue:null}]};
describe('schema introspection',()=>{
 it('sorts tables and returns lookup metadata',async()=>{
  const introspector=new SchemaIntrospector({listTables:async()=>[users,{name:'posts',columns:[]}]});
  expect(await introspector.tableNames()).toEqual(['posts','users']); expect(await introspector.hasTable('users')).toBe(true);
  expect(await introspector.columns('users')).toHaveLength(2); await expect(introspector.columns('missing')).rejects.toThrow();
  expect((await introspector.snapshot()).version).toBe(1);
 });
 it('diffs table and column additions, removals and changes',()=>{
  const changes=diffSchemas([{name:'users',columns:[{name:'id',type:'int',nullable:false,defaultValue:null},{name:'old',type:'text',nullable:true,defaultValue:null}] }],
   [{name:'users',columns:[{name:'id',type:'bigint',nullable:false,defaultValue:null},{name:'new',type:'text',nullable:true,defaultValue:null}]},{name:'posts',columns:[]}]);
  expect(changes.map(c=>c.kind)).toEqual(expect.arrayContaining(['table-added','column-added','column-removed','column-changed']));
 });
});