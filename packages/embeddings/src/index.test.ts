import { describe, expect, it, vi } from 'vitest';
import { EmbeddingError, EmbeddingService, cosineSimilarity, nearestNeighbours, normalize } from './index.js';
describe('embedding helpers',()=>{
 it('normalizes vectors and ranks cosine similarity',()=>{
  expect(normalize([3,4])).toEqual([0.6,0.8]); expect(cosineSimilarity([1,0],[0,1])).toBe(0);
  expect(nearestNeighbours([1,0],[{text:'b',vector:[0,1]},{text:'a',vector:[1,0]}])[0]?.text).toBe('a');
  expect(()=>cosineSimilarity([1],[1,2])).toThrow(EmbeddingError);
 });
 it('uses registered providers and validates dimensions',async()=>{
  const embed=vi.fn(async(texts:readonly string[])=>texts.map(()=>[1,0]));
  const service=new EmbeddingService().register({id:'test',dimensions:2,embed});
  await expect(service.embed(['hello'])).resolves.toEqual([[1,0]]);
  expect(embed).toHaveBeenCalledOnce(); await expect(service.embed(['x'],'missing')).rejects.toThrow();
  expect(()=>service.register({id:'bad',dimensions:0,embed})).toThrow();
 });
});