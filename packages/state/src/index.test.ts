import { describe, expect, it } from 'vitest';
import { createStore } from './index.js';
describe('reactive state store',()=>{
 it('updates snapshots, selectors, subscriptions and reset',()=>{
  const store=createStore({count:1,name:'Ada'}); const values:Array<number>=[];
  const stop=store.subscribe(snapshot=>values.push(snapshot.count)); const doubled=store.select(signals=>signals.count.value*2);
  store.set('count',2); expect(store.get('count')).toBe(2); expect(doubled.value).toBe(4);
  store.patch({name:'Grace'}); expect(values).toEqual([2,2]); store.reset(); stop(); expect(store.snapshot()).toEqual({count:1,name:'Ada'});
 });
 it('persists selected state using an injected storage adapter',()=>{
  const data=new Map<string,string>(); const storage={getItem:(key:string)=>data.get(key)??null,setItem:(key:string,value:string)=>data.set(key,value),removeItem:(key:string)=>data.delete(key)};
  const store=createStore({count:1,secret:'x'}); const dispose=store.persist({key:'app',storage,pick:s=>({count:s.count})});
  store.set('count',2); expect(data.get('app')).toContain('"count":2'); dispose();
 });
});