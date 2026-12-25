import { describe, expect, it } from 'vitest';
import { IconRegistry, escapeAttribute, renderIcon } from './index.js';
describe('icons',()=>{
 it('renders accessible and decorative SVG safely',()=>{
  const icon={name:'test',paths:[{d:'M0 0',stroke:'currentColor'}]};
  expect(renderIcon(icon)).toContain('aria-hidden="true"');
  expect(renderIcon(icon,{title:'A < B',size:16})).toContain('<title>A &lt; B</title>');
  expect(escapeAttribute('"&<>')).toBe('&quot;&amp;&lt;&gt;');
 });
 it('registers and looks up icon definitions',()=>{
  const registry=new IconRegistry([{name:'check',paths:[]}]); expect(registry.has('check')).toBe(true);
  expect(registry.get('missing')).toBeUndefined();
 });
});