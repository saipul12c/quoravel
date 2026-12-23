/**
 * @quoravel/backup
 *
 * Orkestrasi backup dan restore di atas sumber dan target yang dapat ditukar.
 */

export interface BackupSource {
  readonly name: string;
  read(): Promise<Uint8Array>;
}

export interface BackupManifest {
  readonly id: string;
  readonly createdAt: string;
  readonly sources: readonly string[];
  readonly size: number;
  readonly checksum: string;
}

export interface BackupArchive {
  readonly manifest: BackupManifest;
  readonly payload: Uint8Array;
}

export interface BackupTarget {
  save(archive: BackupArchive): Promise<void>;
  load(id: string): Promise<BackupArchive>;
  list(): Promise<readonly BackupManifest[]>;
  remove(id: string): Promise<void>;
}

export class BackupService {
  constructor(
    private readonly target: BackupTarget,
    private readonly now: () => Date = () => new Date(),
  ) {}

  async create(
    sources: readonly BackupSource[],
    options: { readonly label?: string; readonly retain?: number } = {},
  ): Promise<BackupManifest> {
    if (sources.length === 0) throw new Error('Backup membutuhkan minimal satu sumber.');
    const chunks: Uint8Array[] = [];
    for (const source of sources) chunks.push(await source.read());
    const payload = concat(chunks);
    const createdAt = this.now().toISOString();
    const manifest: BackupManifest = {
      id: `${options.label ?? 'backup'}-${createdAt.replace(/[:.]/g, '-')}`,
      createdAt,
      sources: sources.map((source) => source.name),
      size: payload.length,
      checksum: checksum(payload),
    };
    await this.target.save({ manifest, payload });
    if (options.retain !== undefined) await this.prune(options.retain);
    return manifest;
  }

  async restore(
    id: string,
    sinks: readonly { readonly name: string; write(data: Uint8Array): Promise<void> }[],
  ): Promise<BackupManifest> {
    const archive = await this.target.load(id);
    if (checksum(archive.payload) !== archive.manifest.checksum) throw new Error(`Backup "${id}" rusak.`);
    for (const sink of sinks) await sink.write(archive.payload);
    return archive.manifest;
  }

  /** Menghapus arsip terlama dan mengembalikan id yang dihapus. */
  async prune(keep: number): Promise<string[]> {
    if (!Number.isInteger(keep) || keep < 0) throw new Error('Jumlah arsip yang dipertahankan harus bilangan bulat non-negatif.');
    const manifests = [...(await this.target.list())].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    const removed = manifests.slice(0, Math.max(0, manifests.length - keep)).map((manifest) => manifest.id);
    for (const id of removed) await this.target.remove(id);
    return removed;
  }
}

/** Target in-memory untuk pengembangan dan pengujian. */
export function createMemoryTarget(): BackupTarget {
  const archives = new Map<string, BackupArchive>();
  return {
    async save(archive) {
      archives.set(archive.manifest.id, archive);
    },
    async load(id) {
      const archive = archives.get(id);
      if (!archive) throw new Error(`Backup "${id}" tidak ditemukan.`);
      return archive;
    },
    async list() {
      return [...archives.values()].map((archive) => archive.manifest);
    },
    async remove(id) {
      archives.delete(id);
    },
  };
}

/** Checksum FNV-1a 32-bit dalam heksadesimal. */
export function checksum(data: Uint8Array): string {
  let hash = 0x811c9dc5;
  for (const byte of data) {
    hash ^= byte;
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

function concat(chunks: readonly Uint8Array[]): Uint8Array {
  const total = chunks.reduce((sum, chunk) => sum + chunk.length, 0);
  const output = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    output.set(chunk, offset);
    offset += chunk.length;
  }
  return output;
}
