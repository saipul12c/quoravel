/**
 * @quoravel/schematics
 *
 * Project transformation: an in-memory file tree plus rules that
 * rename, move, merge and delete files before anything is written.
 */

export interface FileEntry {
  path: string;
  content: string;
}

export interface TreeChange {
  kind: 'create' | 'update' | 'delete';
  path: string;
}

export interface SchematicContext {
  /** Root directory of the project being transformed. */
  root: string;
  /** Records a message shown when the schematic finishes. */
  log(message: string): void;
}

export type SchematicRule = (tree: Tree, context: SchematicContext) => void;

/** Normalises separators so `a\\b`, `a//b` and `./a/b` compare equal. */
export function normalizePath(path: string): string {
  return path.replace(/\\/g, '/').replace(/\/+/g, '/').replace(/^\.\//, '');
}

export class Tree {
  private readonly files = new Map<string, string>();

  constructor(entries: FileEntry[] = []) {
    for (const entry of entries) this.files.set(normalizePath(entry.path), entry.content);
  }

  get(path: string): string | undefined {
    return this.files.get(normalizePath(path));
  }

  has(path: string): boolean {
    return this.files.has(normalizePath(path));
  }

  write(path: string, content: string): this {
    this.files.set(normalizePath(path), content);
    return this;
  }

  rename(from: string, to: string): boolean {
    const source = normalizePath(from);
    const content = this.files.get(source);
    if (content === undefined) return false;
    this.files.delete(source);
    this.files.set(normalizePath(to), content);
    return true;
  }

  delete(path: string): boolean {
    return this.files.delete(normalizePath(path));
  }

  paths(): string[] {
    return [...this.files.keys()].sort();
  }

  entries(): FileEntry[] {
    return this.paths().map((path) => ({ path, content: this.files.get(path) ?? '' }));
  }
}

/** Compares two trees and reports what changed. */
export function diff(before: Tree, after: Tree): TreeChange[] {
  const changes: TreeChange[] = [];
  for (const path of after.paths()) {
    if (!before.has(path)) changes.push({ kind: 'create', path });
    else if (before.get(path) !== after.get(path)) changes.push({ kind: 'update', path });
  }
  for (const path of before.paths()) {
    if (!after.has(path)) changes.push({ kind: 'delete', path });
  }
  return changes;
}

export interface SchematicResult {
  tree: Tree;
  changes: TreeChange[];
  logs: string[];
}

/** Applies every rule to a copy of the input and reports the resulting changes. */
export function runSchematic(entries: FileEntry[], rules: SchematicRule[], root = '.'): SchematicResult {
  const before = new Tree(entries);
  const tree = new Tree(entries);
  const logs: string[] = [];
  const context: SchematicContext = {
    root,
    log: (message) => logs.push(message),
  };
  for (const rule of rules) rule(tree, context);
  return { tree, changes: diff(before, tree), logs };
}
