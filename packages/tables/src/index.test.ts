import { describe, expect, it } from 'vitest';
import { DataTable, compareValues } from './index.js';
describe('DataTable',()=>{
 it('filters, sorts and paginates rows',()=>{
  const table=new DataTable({columns:[{id:'name',header:'Name',accessor:r=>r.name}],rows:[{name:'B'},{name:'A'},{name:'C'}],pageSize:2,filter:(row,q)=>row.name.includes(q)});
  table.toggleSort('name'); expect(table.state.pageRows.map(r=>r.name)).toEqual(['A','B']);
  table.nextPage(); expect(table.state.pageRows).toEqual([{name:'C'}]); table.setQuery('B'); expect(table.state.total).toBe(1);
 });
 it('handles null comparisons and page bounds',()=>{
  expect(compareValues(null,'a')).toBeGreaterThan(0);
  const table=new DataTable({columns:[],rows:[1,2,3],pageSize:1}); table.setPage(99); expect(table.state.page).toBe(2);
 });
});