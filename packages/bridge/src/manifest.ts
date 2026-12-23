import type { Action } from './action.js';
import type { Schema } from './schema.js';
import { sha256 } from './sha256.js';

/** Action identity hash: first 16 hex chars of SHA-256(name + ':' + file). */
export function actionHash(name: string, file = ''): string {
  return sha256(`${name}:${file}`).slice(0, 16);
}

export interface ActionManifest {
  readonly byHash: ReadonlyMap<string, Action<any, any>>;
  readonly byName: ReadonlyMap<string, Action<any, any>>;
  readonly list: readonly Action<any, any>[];
}

/** Builds the server-side hash registry for a set of actions. */
export function createActionManifest(actions: Iterable<Action<any, any>>): ActionManifest {
  const byHash = new Map<string, Action<any, any>>();
  const byName = new Map<string, Action<any, any>>();

  for (const action of actions) {
    const hash = actionHash(action.name, action.file);
    const existing = byHash.get(hash);
    if (existing && existing !== action) {
      throw new Error(
        `Hash action bentrok antara "${existing.name}" dan "${action.name}" (${hash}). Ubah nama atau path berkas.`,
      );
    }
    byHash.set(hash, action);
    const existingName = byName.get(action.name);
    if (existingName && existingName !== action) {
      throw new Error(
        `Nama action bentrok: "${action.name}" dipakai oleh "${existingName.file || '(tanpa file)'}" dan "${action.file || '(tanpa file)'}". Gunakan nama unik.`,
      );
    }
    byName.set(action.name, action);
  }

  return { byHash, byName, list: [...byName.values()] };
}

export interface ClientActionMeta {
  hash: string;
  input?: Schema<unknown>;
}

export type ClientManifest = Record<string, ClientActionMeta>;

/**
 * Client-side counterpart of the manifest. Input schemas are included so the
 * same validation runs in the browser for UX (the server stays authoritative).
 */
export function toClientManifest(manifest: ActionManifest): ClientManifest {
  const client = Object.create(null) as ClientManifest;
  for (const action of manifest.list) {
    client[action.name] = {
      hash: actionHash(action.name, action.file),
      ...(action.input ? { input: action.input as Schema<unknown> } : {}),
    };
  }
  return client;
}

export function clientManifestFromActions(actions: Iterable<Action<any, any>>): ClientManifest {
  return toClientManifest(createActionManifest(actions));
}
