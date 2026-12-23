/**
 * @quoravel/documents
 *
 * Structured documents made of blocks (heading, paragraph, list, code,
 * quote) with plain-text and Markdown renderers.
 */

export type BlockKind = 'heading' | 'paragraph' | 'list' | 'code' | 'quote';

export interface DocumentBlock {
  kind: BlockKind;
  text: string;
  /** Heading level (1-6). */
  level?: number;
  /** Ordered list marker. */
  ordered?: boolean;
  /** Code fence language. */
  language?: string;
}

export interface DocumentMetadata {
  title?: string;
  author?: string;
  createdAt?: Date;
}

export class Document {
  readonly blocks: DocumentBlock[] = [];
  readonly metadata: DocumentMetadata;

  constructor(metadata: DocumentMetadata = {}) {
    this.metadata = metadata;
  }

  heading(text: string, level = 1): this {
    this.blocks.push({ kind: 'heading', text, level: Math.min(6, Math.max(1, Math.trunc(level))) });
    return this;
  }

  paragraph(text: string): this {
    this.blocks.push({ kind: 'paragraph', text });
    return this;
  }

  list(items: readonly string[], ordered = false): this {
    for (const item of items) this.blocks.push({ kind: 'list', text: item, ordered });
    return this;
  }

  code(text: string, language = 'ts'): this {
    this.blocks.push({ kind: 'code', text, language });
    return this;
  }

  quote(text: string): this {
    this.blocks.push({ kind: 'quote', text });
    return this;
  }

  get wordCount(): number {
    return this.blocks.reduce((total, block) => {
      const words = block.text.trim();
      return total + (words ? words.split(/\s+/).length : 0);
    }, 0);
  }

  toPlainText(): string {
    return this.blocks
      .map((block) => {
        switch (block.kind) {
          case 'heading':
            return block.text.toUpperCase();
          case 'list':
            return `${block.ordered ? '1.' : '-'} ${block.text}`;
          case 'quote':
            return `"${block.text}"`;
          default:
            return block.text;
        }
      })
      .join('\n\n');
  }

  toMarkdown(): string {
    const lines = this.blocks.map((block) => {
      switch (block.kind) {
        case 'heading':
          return `${'#'.repeat(block.level ?? 1)} ${block.text}`;
        case 'list':
          return `${block.ordered ? '1.' : '-'} ${block.text}`;
        case 'code':
          return `\`\`\`${block.language ?? ''}\n${block.text}\n\`\`\``;
        case 'quote':
          return `> ${block.text}`;
        default:
          return block.text;
      }
    });
    if (this.metadata.title) lines.unshift(`# ${this.metadata.title}`);
    return lines.join('\n\n');
  }
}

export function createDocument(metadata: DocumentMetadata = {}): Document {
  return new Document(metadata);
}
