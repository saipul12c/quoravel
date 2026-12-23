/**
 * @quoravel/tables
 *
 * Headless data table state: typed columns, sorting, filtering and pagination
 * with no rendering dependency.
 */

export type SortDirection = 'asc' | 'desc';

export type CellValue = string | number | boolean | null | undefined;

export interface Column<T> {
  /** Unique column id. */
  id: string;
  header: string;
  accessor: (row: T) => CellValue;
  /** Set to `false` to opt out of sorting. */
  sortable?: boolean;
  align?: 'left' | 'center' | 'right';
}

export interface SortState {
  columnId: string;
  direction: SortDirection;
}

export interface TableOptions<T> {
  columns: readonly Column<T>[];
  rows: readonly T[];
  pageSize?: number;
  initialSort?: SortState;
  /** Row predicate used by `setQuery`. */
  filter?: (row: T, query: string) => boolean;
}

export interface TableState<T> {
  readonly columns: readonly Column<T>[];
  /** All rows after filtering and sorting. */
  readonly rows: readonly T[];
  /** Rows on the current page. */
  readonly pageRows: readonly T[];
  readonly page: number;
  readonly pageCount: number;
  readonly total: number;
  readonly sort: SortState | undefined;
  readonly query: string;
}

export function compareValues(a: CellValue, b: CellValue): number {
  if (a === b) return 0;
  if (a === null || a === undefined) return 1;
  if (b === null || b === undefined) return -1;
  if (typeof a === 'number' && typeof b === 'number') return a - b;
  if (typeof a === 'boolean' && typeof b === 'boolean') return Number(a) - Number(b);
  return String(a).localeCompare(String(b));
}

export class DataTable<T> {
  private readonly columns: readonly Column<T>[];
  private readonly rows: readonly T[];
  private readonly pageSize: number;
  private readonly filter: ((row: T, query: string) => boolean) | undefined;
  private sort: SortState | undefined;
  private query = '';
  private page = 0;

  constructor(options: TableOptions<T>) {
    this.columns = options.columns;
    this.rows = options.rows;
    this.pageSize = Math.max(1, options.pageSize ?? 10);
    this.sort = options.initialSort;
    this.filter = options.filter;
  }

  get state(): TableState<T> {
    const rows = this.sortedRows(this.filteredRows());
    const pageCount = Math.max(1, Math.ceil(rows.length / this.pageSize));
    const page = Math.min(this.page, pageCount - 1);
    const start = page * this.pageSize;
    return {
      columns: this.columns,
      rows,
      pageRows: rows.slice(start, start + this.pageSize),
      page,
      pageCount,
      total: rows.length,
      sort: this.sort,
      query: this.query,
    };
  }

  setQuery(query: string): void {
    this.query = query;
    this.page = 0;
  }

  setPage(page: number): void {
    this.page = Math.max(0, Math.min(Math.trunc(page), this.state.pageCount - 1));
  }

  nextPage(): void {
    this.page = Math.min(this.page + 1, this.state.pageCount - 1);
  }

  previousPage(): void {
    this.page = Math.max(0, this.page - 1);
  }

  /** Cycles asc → desc → unsorted for a sortable column. */
  toggleSort(columnId: string): void {
    const column = this.columns.find((candidate) => candidate.id === columnId);
    if (!column || column.sortable === false) return;
    const current = this.sort;
    if (!current || current.columnId !== columnId) {
      this.sort = { columnId, direction: 'asc' };
    } else if (current.direction === 'asc') {
      this.sort = { columnId, direction: 'desc' };
    } else {
      this.sort = undefined;
    }
    this.page = 0;
  }

  private filteredRows(): T[] {
    const predicate = this.filter;
    if (!this.query || !predicate) return [...this.rows];
    const query = this.query;
    return this.rows.filter((row) => predicate(row, query));
  }

  private sortedRows(rows: T[]): T[] {
    const sort = this.sort;
    if (!sort) return rows;
    const column = this.columns.find((candidate) => candidate.id === sort.columnId);
    if (!column) return rows;
    const direction = sort.direction === 'asc' ? 1 : -1;
    return [...rows].sort(
      (a, b) => direction * compareValues(column.accessor(a), column.accessor(b)),
    );
  }
}
