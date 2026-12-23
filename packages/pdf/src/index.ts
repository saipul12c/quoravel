/**
 * @quoravel/pdf
 *
 * Minimal PDF generation without dependencies: pages with positioned
 * text runs, serialized as bytes ready to store or download.
 */

export interface PdfPageSize {
  width: number;
  height: number;
}

/** A4 portrait in PDF points (72 dpi). */
export const A4: PdfPageSize = { width: 595.28, height: 841.89 };

export type PdfFont = 'Helvetica' | 'Helvetica-Bold' | 'Times-Roman';

export interface TextRun {
  text: string;
  x: number;
  y: number;
  size?: number;
  font?: PdfFont;
}

interface Page {
  runs: TextRun[];
}

const encoder = new TextEncoder();

const FONT_RESOURCES: Record<PdfFont, string> = {
  Helvetica: 'F1',
  'Helvetica-Bold': 'F2',
  'Times-Roman': 'F3',
};

function escapeText(text: string): string {
  return text.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
}

function byteLength(value: string): number {
  return encoder.encode(value).length;
}

export class PdfDocument {
  private readonly pages: Page[] = [{ runs: [] }];

  constructor(
    readonly size: PdfPageSize = A4,
    readonly title = 'Dokumen',
  ) {}

  get pageCount(): number {
    return this.pages.length;
  }

  addPage(): this {
    this.pages.push({ runs: [] });
    return this;
  }

  text(text: string, x: number, y: number, options: Omit<TextRun, 'text' | 'x' | 'y'> = {}): this {
    const page = this.pages[this.pages.length - 1];
    if (!page) throw new Error('Dokumen tidak memiliki halaman.');
    page.runs.push({ text, x, y, size: options.size ?? 12, font: options.font ?? 'Helvetica' });
    return this;
  }

  toBytes(): Uint8Array {
    const objects: string[] = [];
    objects.push('<< /Type /Catalog /Pages 2 0 R >>');

    const kids = this.pages.map((_, index) => `${6 + index * 2} 0 R`).join(' ');
    objects.push(`<< /Type /Pages /Kids [${kids}] /Count ${this.pages.length} >>`);
    objects.push('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>');
    objects.push('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>');
    objects.push('<< /Type /Font /Subtype /Type1 /BaseFont /Times-Roman >>');

    for (const page of this.pages) {
      const pageNumber = objects.length + 1;
      const contentNumber = pageNumber + 1;
      const content = this.renderContent(page);
      objects.push(
        `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${this.size.width} ${this.size.height}] ` +
          `/Resources << /Font << /F1 3 0 R /F2 4 0 R /F3 5 0 R >> >> /Contents ${contentNumber} 0 R >>`,
      );
      objects.push(`<< /Length ${byteLength(content)} >>\nstream\n${content}\nendstream`);
    }

    const infoNumber = objects.length + 1;
    objects.push(`<< /Title (${escapeText(this.title)}) /Producer (Quoravel) >>`);

    let output = '%PDF-1.4\n';
    const offsets: number[] = [];
    for (let index = 0; index < objects.length; index += 1) {
      offsets.push(byteLength(output));
      output += `${index + 1} 0 obj\n${objects[index] ?? ''}\nendobj\n`;
    }

    const xrefOffset = byteLength(output);
    output += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
    for (const offset of offsets) {
      output += `${String(offset).padStart(10, '0')} 00000 n \n`;
    }
    output += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R /Info ${infoNumber} 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;
    return encoder.encode(output);
  }

  toBlob(): Blob {
    return new Blob([Uint8Array.from(this.toBytes()).buffer], { type: 'application/pdf' });
  }

  private renderContent(page: Page): string {
    const lines: string[] = [];
    for (const run of page.runs) {
      lines.push(
        'BT',
        `/${FONT_RESOURCES[run.font ?? 'Helvetica']} ${run.size ?? 12} Tf`,
        `1 0 0 1 ${run.x} ${run.y} Tm`,
        `(${escapeText(run.text)}) Tj`,
        'ET',
      );
    }
    return lines.join('\n');
  }
}
