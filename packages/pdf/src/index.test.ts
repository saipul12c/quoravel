import { describe, expect, it } from 'vitest';
import { A4, PdfDocument } from './index.js';
describe('PdfDocument',()=>{
 it('serializes pages, text and metadata into PDF bytes',()=>{
  const pdf=new PdfDocument(A4,'Quoravel Report').text('Hello (world)',40,700,{size:16}).addPage().text('Second page',40,700);
  const bytes=pdf.toBytes(); const source=new TextDecoder().decode(bytes);
  expect(pdf.pageCount).toBe(2); expect(source.startsWith('%PDF-1.4')).toBe(true);
  expect(source).toContain('Hello \\(world\\)'); expect(source).toContain('/Count 2'); expect(source).toContain('Quoravel Report');
 });
});