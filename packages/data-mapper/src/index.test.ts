import { describe, expect, it } from 'vitest';
import { DataMapper, toCamelCaseKeys, toSnakeCaseKeys } from './index.js';
describe('data mapper',()=>{
 it('maps snake and camel keys recursively',()=>{
  expect(toCamelCaseKeys({user_name:'A',meta_data:{created_at:'now'}},{deep:true})).toEqual({userName:'A',metaData:{createdAt:'now'}});
  expect(toSnakeCaseKeys({userName:'A'})).toEqual({user_name:'A'});
 });
 it('maps selected properties and rejects duplicate targets',()=>{
  const mapper=new DataMapper<{id:number,name:string},{userId:number,label:string}>([
   {from:'id',to:'userId'},{from:'name',to:'label',transform:(value)=>String(value).toUpperCase()},
  ]);
  expect(mapper.toTarget({id:1,name:'Ada'})).toEqual({userId:1,label:'ADA'});
  expect(mapper.toSource({userId:1,label:'ADA'})).toEqual({id:1,name:'ADA'});
  expect(()=>new DataMapper([{from:'id',to:'x'},{from:'name',to:'x'}] as never)).toThrow();
 });
});