import { describe, expect, it, vi } from 'vitest';
import { HttpClient, HttpError } from './index.js';
describe('HttpClient',()=>{
 it('serializes query, applies interceptors and parses JSON',async()=>{
  const fetcher=vi.fn(async (url:RequestInfo|URL,init?:RequestInit)=>new Response(JSON.stringify({url:String(url),method:init?.method}),{headers:{'content-type':'application/json'}}));
  const client=new HttpClient({baseUrl:'https://api.test/',fetch:fetcher}).withHeaders({authorization:'Bearer x'}).use(ctx=>({...ctx,init:{...ctx.init,method:'GET'}}));
  await expect(client.get('/users',{query:{tag:['a','b'],skip:null}})).resolves.toMatchObject({url:'https://api.test/users?tag=a&tag=b',method:'GET'});
  expect(fetcher).toHaveBeenCalledOnce();
 });
 it('throws structured HTTP errors and can return raw responses',async()=>{
  const client=new HttpClient({fetch:async()=>new Response(JSON.stringify({error:{message:'denied'}}),{status:403,headers:{'content-type':'application/json'}})});
  await expect(client.get('/private')).rejects.toMatchObject({status:403,message:'403: denied'});
  const raw=await client.request('/private',{raw:true}); expect(raw).toBeInstanceOf(Response);
 });
});