/**
 * @quoravel/tenancy
 *
 * Registri tenant, konteks permintaan, dan penyimpanan yang terisolasi
 * per tenant. IsolationMode adalah metadata/konfigurasi; isolasi database
 * atau schema fisik tetap harus disediakan adapter aplikasi.
 */

export type IsolationMode = 'shared' | 'schema' | 'database';

export interface Tenant {
  readonly id: string;
  readonly name: string;
  readonly domain?: string;
  readonly isolation: IsolationMode;
  readonly active: boolean;
  readonly metadata?: Readonly<Record<string, string>>;
}

export interface TenantContext {
  readonly tenantId: string;
  readonly isolation: IsolationMode;
  readonly requestId?: string;
}

export class TenantNotFoundError extends Error {
  constructor(readonly identifier: string) {
    super(`Tenant "${identifier}" tidak ditemukan.`);
    this.name = 'TenantNotFoundError';
  }
}

function normalizeDomain(domain: string): string {
  const trimmed = domain.trim();
  const normalized = (trimmed.endsWith('.') ? trimmed.slice(0, -1) : trimmed).toLowerCase();
  if (!normalized || /\\s/.test(normalized) || /[/?#@\\\\]/.test(normalized)) {
    throw new Error('Domain tenant tidak valid: "' + domain + '".');
  }
  return normalized;
}

function cloneTenant(tenant: Tenant): Tenant {
  return {
    ...tenant,
    ...(tenant.metadata === undefined ? {} : { metadata: { ...tenant.metadata } }),
  };
}

export class TenantRegistry {
  private readonly tenants = new Map<string, Tenant>();
  private readonly byDomain = new Map<string, string>();

  register(input: Omit<Tenant, 'active'> & { readonly active?: boolean }): Tenant {
    if (!input.id.trim() || !input.name.trim()) throw new Error('ID dan nama tenant wajib diisi.');
    if (this.tenants.has(input.id)) throw new Error(`Tenant "${input.id}" sudah terdaftar.`);
    const domain = input.domain === undefined ? undefined : normalizeDomain(input.domain);
    if (domain !== undefined && this.byDomain.has(domain)) {
      throw new Error(`Domain "${input.domain}" sudah dipakai tenant lain.`);
    }
    const tenant: Tenant = {
      id: input.id,
      name: input.name,
      isolation: input.isolation,
      active: input.active ?? true,
      ...(domain === undefined ? {} : { domain }),
      ...(input.metadata === undefined ? {} : { metadata: { ...input.metadata } }),
    };
    this.tenants.set(tenant.id, tenant);
    if (tenant.domain !== undefined) this.byDomain.set(tenant.domain, tenant.id);
    return cloneTenant(tenant);
  }

  /** Mencari tenant berdasarkan id atau domain. */
  resolve(identifier: string): Tenant {
    const direct = this.tenants.get(identifier);
    if (direct !== undefined) return cloneTenant(direct);
    const id = this.byDomain.get(normalizeDomain(identifier));
    const tenant = id === undefined ? undefined : this.tenants.get(id);
    if (tenant === undefined) throw new TenantNotFoundError(identifier);
    return cloneTenant(tenant);
  }

  contextFor(identifier: string, requestId?: string): TenantContext {
    const tenant = this.resolve(identifier);
    if (!tenant.active) throw new Error(`Tenant "${tenant.id}" tidak aktif.`);
    return {
      tenantId: tenant.id,
      isolation: tenant.isolation,
      ...(requestId === undefined ? {} : { requestId }),
    };
  }

  list(activeOnly = false): Tenant[] {
    const all = [...this.tenants.values()]
      .filter((tenant) => !activeOnly || tenant.active)
      .map(cloneTenant);
    return all;
  }
}

/** Penyimpanan key-value yang selalu dibatasi ke satu tenant. */
export class TenantScopedStore<T> {
  private readonly values = new Map<string, T>();

  constructor(private readonly tenantId: string) {
    if (!tenantId.trim()) throw new Error('Tenant ID wajib diisi.');
  }

  set(key: string, value: T): this {
    this.values.set(this.scoped(key), value);
    return this;
  }

  get(key: string): T | undefined {
    return this.values.get(this.scoped(key));
  }

  has(key: string): boolean {
    return this.values.has(this.scoped(key));
  }

  delete(key: string): boolean {
    return this.values.delete(this.scoped(key));
  }

  entries(): Array<[string, T]> {
    const prefix = `${this.tenantId}:`;
    const output: Array<[string, T]> = [];
    for (const [key, value] of this.values) {
      if (key.startsWith(prefix)) output.push([key.slice(prefix.length), value]);
    }
    return output;
  }

  private scoped(key: string): string {
    return `${this.tenantId}:${key}`;
  }
}
