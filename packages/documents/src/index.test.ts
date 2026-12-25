import { describe, expect, it } from 'vitest';
import { createDocument } from './index.js';
describe('Document',()=>{
 it('renders structured blocks as Markdown and plain text',()=>{
  const doc=createDocument({title:'Guide'}).heading('Intro',2).paragraph('Hello world').list(['one','two'],true).quote('quoted').code('const x = 1','ts');
  expect(doc.wordCount).toBeGreaterThan(5);
  expect(doc.toMarkdown()).toContain('## Intro'); expect(doc.toMarkdown()).toContain('```ts');
  expect(doc.toPlainText()).toContain('INTRO'); expect(doc.toPlainText()).toContain('1. one');
 });
 it('clamps heading levels and supports empty documents',()=>{
  const doc=createDocument().heading('Top',99).heading('Low',0);
  expect(doc.blocks[0]?.level).toBe(6); expect(doc.blocks[1]?.level).toBe(1);
  expect(createDocument().wordCount).toBe(0);
 });
});