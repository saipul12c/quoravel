import { describe, expect, it } from 'vitest';
import { Translator, interpolate } from './index.js';
describe('Translator',()=>{
 it('resolves nested messages and interpolates placeholders',()=>{
  const translator=new Translator({locale:'id',messages:{hello:'Halo {name}',menu:{home:'Beranda'}},fallbackMessages:{bye:'Goodbye'}});
  expect(translator.t('hello',{name:'Dina'})).toBe('Halo Dina'); expect(translator.t('menu.home')).toBe('Beranda');
  expect(translator.t('bye')).toBe('Goodbye'); expect(translator.has('menu.home')).toBe(true);
  expect(interpolate('{n} {missing}',{n:2})).toBe('2 {missing}');
 });
 it('adds catalogs and rejects unknown locales',()=>{
  const translator=new Translator({locale:'en',messages:{greet:'Hi'}}); translator.addMessages('en',{nested:{x:'X'}});
  expect(translator.t('nested.x')).toBe('X'); expect(()=>translator.setLocale('fr')).toThrow();
 });
});