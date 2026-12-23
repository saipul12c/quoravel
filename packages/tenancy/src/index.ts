/**
 * @quoravel/tenancy
 *
 * Registri tenant, konteks permintaan, dan penyimpanan yang terisolasi
 * per tenant.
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
  if (!normalized || /\\s/.test(normalized) || /[\\/?#@\\\\]/.test(normalized)) {
    throw new Error('Domain tenant tidak valid: "' + domain + '".');
  }
  return normalized;
}

export class TenantRegistry {
  private readonly tenants = new Map<string, Tenant>();
  private readonly byDomain = new Map<string, string>();

  register(input: Omit<Tenant, 'active'> & { readonly active?: boolean }): Tenant {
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
      ...(input.metadata === undefined ? {} : { metadata: input.metadata }),
    };
    this.tenants.set(tenant.id, tenant);
    if (tenant.domain !== undefined) this.byDomain.set(tenant.domain, tenant.id);
    return tenant;
  }

  /** Mencari tenant berdasarkan id atau domain. */
  resolve(identifier: string): Tenant {
    const direct = this.tenants.get(identifier);
    if (direct !== undefined) return direct;
    const id = this.byDomain.get(normalizeDomain(identifier));
    const tenant = id === undefined ? undefined : this.tenants.get(id);
    if (tenant === undefined) throw new TenantNotFoundError(identifier);
    return tenant;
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
    const all = [...this.tenants.values()];
    return activeOnly ? all.filter((tenant) => tenant.active) : all;
  }
}

/** Penyimpanan key-value yang selalu dibatasi ke satu tenant. */
export class TenantScopedStore<T> {
  private readonly values = new Map<string, T>();

  constructor(private readonly tenantId: string) {}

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
