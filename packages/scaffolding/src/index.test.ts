import { describe, expect, it } from 'vitest';
import { Scaffolder, interpolate, kebabCase, pascalCase } from './index.js';
describe('Scaffolder',()=>{
 it('renders paths and contents with derived variables',()=>{
  const scaffold=new Scaffolder().register({name:'component',files:[{path:'{{kebabName}}/{{pascalName}}.tsx',content:'export default {{pascalName}}'}]});
  expect(scaffold.render('component',{variables:{name:'user profile'}})[0]).toEqual({path:'user-profile/UserProfile.tsx',content:'export default UserProfile'});
 });
 it('supports strict placeholders and naming helpers',()=>{
  expect(pascalCase('hello-world')).toBe('HelloWorld'); expect(kebabCase('HelloWorld')).toBe('hello-world');
  expect(interpolate('{{x}}',{},false)).toBe('{{x}}'); expect(()=>interpolate('{{x}}',{})).toThrow();
 });
});