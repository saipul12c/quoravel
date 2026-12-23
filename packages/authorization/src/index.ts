/**
 * @quoravel/authorization
 *
 * Role/permission checks, Laravel-style policies and gates.
 *
 * Resolution order for `allows(user, 'post.update', post)`:
 * 1. an explicitly defined gate for the full ability;
 * 2. the policy registered as `post` (`before`, then the `update` handler);
 * 3. the user's role/permission grants (supports `*` and `posts.*`).
 */

export type Permission = string;
export type Role = string;

export type PolicyHandler<TUser, TResource = unknown> = (
  user: TUser,
  resource?: TResource,
) => boolean | undefined | Promise<boolean | undefined>;

export type Policy<TUser = unknown, TResource = unknown> = Record<
  string,
  PolicyHandler<TUser, TResource>
>;

export type GateHandler<TUser, TResource = unknown> = (
  user: TUser,
  resource?: TResource,
) => boolean | Promise<boolean>;

export class AuthorizationError extends Error {
  constructor(
    readonly ability: string,
    message = `Tidak diizinkan: ${ability}`,
  ) {
    super(message);
    this.name = 'AuthorizationError';
  }
}

export class AuthorizationManager<TUser = unknown> {
  private readonly permissionsByRole = new Map<Role, Set<Permission>>();
  private readonly policies = new Map<string, Policy<TUser>>();
  private readonly gates = new Map<string, GateHandler<TUser>>();

  private roleResolver: (user: TUser) => Role[] = (user) => {
    const roles = (user as { roles?: unknown }).roles;
    return Array.isArray(roles)
      ? roles.filter((role): role is string => typeof role === 'string')
      : [];
  };

  private permissionResolver: ((user: TUser) => Permission[]) | null = null;

  /** Declares a role and the permissions it grants. */
  defineRole(role: Role, permissions: Permission[] = []): this {
    const set = this.permissionsByRole.get(role) ?? new Set<Permission>();
    for (const permission of permissions) set.add(permission);
    this.permissionsByRole.set(role, set);
    return this;
  }

  /** Adds permissions to a role, creating it when needed. */
  grant(role: Role, ...permissions: Permission[]): this {
    return this.defineRole(role, permissions);
  }

  /** Overrides how roles are read from a user (default: `user.roles`). */
  setRoleResolver(resolver: (user: TUser) => Role[]): this {
    this.roleResolver = resolver;
    return this;
  }

  /** Adds per-user permissions on top of role grants. */
  setPermissionResolver(resolver: (user: TUser) => Permission[]): this {
    this.permissionResolver = resolver;
    return this;
  }

  definePolicy(name: string, policy: Policy<TUser>): this {
    this.policies.set(name, policy);
    return this;
  }

  defineGate(ability: string, handler: GateHandler<TUser>): this {
    this.gates.set(ability, handler);
    return this;
  }

  rolesOf(user: TUser): Role[] {
    return this.roleResolver(user);
  }

  /** Union of role permissions and per-user permissions. */
  permissionsOf(user: TUser): Set<Permission> {
    const result = new Set<Permission>();
    for (const role of this.rolesOf(user)) {
      for (const permission of this.permissionsByRole.get(role) ?? []) result.add(permission);
    }
    for (const permission of this.permissionResolver?.(user) ?? []) result.add(permission);
    return result;
  }

  /** Checks a permission, honouring `*` and `posts.*` wildcards. */
  hasPermission(user: TUser, permission: Permission): boolean {
    const granted = this.permissionsOf(user);
    if (granted.has('*') || granted.has(permission)) return true;
    for (const item of granted) {
      if (item.endsWith('*') && permission.startsWith(item.slice(0, -1))) return true;
    }
    return false;
  }

  async allows(user: TUser | null, ability: string, resource?: unknown): Promise<boolean> {
    if (user === null) return false;

    const gate = this.gates.get(ability);
    if (gate) return Boolean(await gate(user, resource));

    const policyName = ability.split('.')[0] ?? ability;
    const action = ability.includes('.') ? ability.slice(policyName.length + 1) : ability;

    const policy = this.policies.get(policyName);
    if (policy) {
      const before = policy['before'];
      if (before) {
        const decision = await before(user, resource);
        if (decision !== undefined) return decision;
      }

      const handler = policy[action] ?? policy[ability];
      if (handler) {
        const decision = await handler(user, resource);
        if (decision !== undefined) return decision;
      }
    }

    return this.hasPermission(user, ability);
  }

  async denies(user: TUser | null, ability: string, resource?: unknown): Promise<boolean> {
    return !(await this.allows(user, ability, resource));
  }

  /** Alias of `allows` for template ergonomics. */
  async can(user: TUser | null, ability: string, resource?: unknown): Promise<boolean> {
    return this.allows(user, ability, resource);
  }

  async cannot(user: TUser | null, ability: string, resource?: unknown): Promise<boolean> {
    return this.denies(user, ability, resource);
  }

  /** Throws `AuthorizationError` when the user is not allowed. */
  async authorize(user: TUser | null, ability: string, resource?: unknown): Promise<void> {
    if (!(await this.allows(user, ability, resource))) {
      throw new AuthorizationError(ability);
    }
  }

  policyFor(name: string): Policy<TUser> | undefined {
    return this.policies.get(name);
  }

  /** Binds the manager to a user for view/template helpers. */
  forUser(user: TUser | null): UserAuthorization<TUser> {
    return new UserAuthorization(this, user);
  }
}

/** A user-bound view of an `AuthorizationManager`. */
export class UserAuthorization<TUser = unknown> {
  constructor(
    private readonly manager: AuthorizationManager<TUser>,
    private readonly user: TUser | null,
  ) {}

  allows(ability: string, resource?: unknown): Promise<boolean> {
    return this.manager.allows(this.user, ability, resource);
  }

  can(ability: string, resource?: unknown): Promise<boolean> {
    return this.allows(ability, resource);
  }

  denies(ability: string, resource?: unknown): Promise<boolean> {
    return this.manager.denies(this.user, ability, resource);
  }

  cannot(ability: string, resource?: unknown): Promise<boolean> {
    return this.denies(ability, resource);
  }

  authorize(ability: string, resource?: unknown): Promise<void> {
    return this.manager.authorize(this.user, ability, resource);
  }

  hasPermission(permission: Permission): boolean {
    return this.user !== null && this.manager.hasPermission(this.user, permission);
  }
}

export function createAuthorization<TUser = unknown>(): AuthorizationManager<TUser> {
  return new AuthorizationManager<TUser>();
}
