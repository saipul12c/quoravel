/**
 * @quoravel/database-introspection
 *
 * Inspeksi struktur database lewat adapter: daftar tabel, kolom, snapshot,
 * dan diff antar snapshot skema.
 */

export interface ColumnDefinition {
  readonly name: string;
  readonly type: string;
  readonly nullable: boolean;
  readonly defaultValue: string | null;
  readonly primaryKey?: boolean;
}

export interface IndexDefinition {
  readonly name: string;
  readonly columns: readonly string[];
  readonly unique: boolean;
}

export interface ForeignKeyDefinition {
  readonly name: string;
  readonly columns: readonly string[];
  readonly references: {
    readonly table: string;
    readonly columns: readonly string[];
  };
  readonly onDelete?: string;
  readonly onUpdate?: string;
}

export interface TableDefinition {
  readonly name: string;
  readonly columns: readonly ColumnDefinition[];
  readonly indexes?: readonly IndexDefinition[];
  readonly foreignKeys?: readonly ForeignKeyDefinition[];
}

export interface SchemaSnapshot {
  readonly version: 1;
  readonly capturedAt: string;
  readonly tables: readonly TableDefinition[];
}

export type SchemaChangeKind =
  | 'table-added'
  | 'table-removed'
  | 'column-added'
  | 'column-removed'
  | 'column-changed';

export interface SchemaChange {
  readonly kind: SchemaChangeKind;
  readonly table: string;
  readonly column?: string;
  readonly detail?: string;
}

/** Sumber struktur database; implementasi bebas (driver SQL apa pun). */
export interface IntrospectionAdapter {
  listTables(): Promise<readonly TableDefinition[]>;
}

export class SchemaIntrospector {
  constructor(private readonly adapter: IntrospectionAdapter) {}

  async tables(): Promise<TableDefinition[]> {
    const tables = await this.adapter.listTables();
    return [...tables].sort((a, b) => a.name.localeCompare(b.name));
  }

  async tableNames(): Promise<string[]> {
    return (await this.tables()).map((table) => table.name);
  }

  async hasTable(name: string): Promise<boolean> {
    return (await this.table(name)) !== null;
  }

  async table(name: string): Promise<TableDefinition | null> {
    const tables = await this.tables();
    return tables.find((definition) => definition.name === name) ?? null;
  }

  async columns(table: string): Promise<ColumnDefinition[]> {
    const definition = await this.table(table);
    if (!definition) throw new Error(`Tabel "${table}" tidak ditemukan.`);
    return [...definition.columns];
  }

  async snapshot(): Promise<SchemaSnapshot> {
    return { version: 1, capturedAt: new Date().toISOString(), tables: await this.tables() };
  }

  /** Membandingkan snapshot lama dengan struktur saat ini. */
  async diff(previous: SchemaSnapshot): Promise<SchemaChange[]> {
    return diffSchemas(previous.tables, await this.tables());
  }
}

export function diffSchemas(
  previous: readonly TableDefinition[],
  current: readonly TableDefinition[],
): SchemaChange[] {
  const changes: SchemaChange[] = [];
  const before = new Map<string, TableDefinition>(
    previous.map((table): [string, TableDefinition] => [table.name, table]),
  );
  const after = new Map<string, TableDefinition>(
    current.map((table): [string, TableDefinition] => [table.name, table]),
  );

  for (const [name, table] of after) {
    const previousTable = before.get(name);
    if (!previousTable) {
      changes.push({ kind: 'table-added', table: name });
      continue;
    }

    const oldColumns = new Map<string, ColumnDefinition>(
      previousTable.columns.map((column): [string, ColumnDefinition] => [column.name, column]),
    );
    const newColumns = new Map<string, ColumnDefinition>(
      table.columns.map((column): [string, ColumnDefinition] => [column.name, column]),
    );

    for (const [columnName, column] of newColumns) {
      const oldColumn = oldColumns.get(columnName);
      if (!oldColumn) {
        changes.push({ kind: 'column-added', table: name, column: columnName, detail: column.type });
        continue;
      }
      const oldShape = describeColumn(oldColumn);
      const newShape = describeColumn(column);
      if (oldShape !== newShape) {
        changes.push({
          kind: 'column-changed',
          table: name,
          column: columnName,
          detail: `${oldShape} -> ${newShape}`,
        });
      }
    }

    for (const columnName of oldColumns.keys()) {
      if (!newColumns.has(columnName)) {
        changes.push({ kind: 'column-removed', table: name, column: columnName });
      }
    }
  }

  for (const name of before.keys()) {
    if (!after.has(name)) changes.push({ kind: 'table-removed', table: name });
  }

  return changes;
}

function describeColumn(column: ColumnDefinition): string {
  const flags = [column.type, column.nullable ? 'null' : 'not null'];
  if (column.defaultValue !== null) flags.push(`default ${column.defaultValue}`);
  if (column.primaryKey) flags.push('primary key');
  return flags.join(' ');
}
