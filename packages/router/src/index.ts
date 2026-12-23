import type { Middleware, RouteHandler } from '@quoravel/contracts';
import { Router } from '@quoravel/http';

/**
 * @quoravel/router
 *
 * Routing DSL on top of the HTTP router: `defineRoutes()` and RESTful
 * `resource()` registration. The matching engine itself lives in
 * `@quoravel/http` (radix tree), so this package adds zero runtime weight.
 */

export { RadixRouter, Router } from '@quoravel/http';
export type { RouteDescriptor, RouteGroupOptions, RouteOptions } from '@quoravel/http';

export type ResourceAction = 'index' | 'show' | 'store' | 'update' | 'destroy';

export interface ResourceController {
  index?: RouteHandler;
  show?: RouteHandler;
  store?: RouteHandler;
  update?: RouteHandler;
  destroy?: RouteHandler;
}

export interface ResourceOptions {
  /** Limit registered actions. */
  only?: ResourceAction[];
  /** Skip registered actions. */
  except?: ResourceAction[];
  /** Middleware applied to every resource route. */
  middleware?: Middleware[];
  /** Route parameter name. Default `id`. */
  param?: string;
}

const RESOURCE_ACTIONS: ResourceAction[] = ['index', 'show', 'store', 'update', 'destroy'];

/** Builds a router from a registration callback. */
export function defineRoutes(callback: (router: Router) => void): Router {
  const router = new Router();
  callback(router);
  return router;
}

/** Registers RESTful routes for a controller. */
export function resource(
  router: Router,
  name: string,
  controller: ResourceController,
  options: ResourceOptions = {},
): Router {
  const base = name.startsWith('/') ? name : `/${name}`;
  const param = options.param ?? 'id';
  const enabled = new Set<ResourceAction>(options.only ?? RESOURCE_ACTIONS);
  for (const action of options.except ?? []) enabled.delete(action);

  const middleware = options.middleware ?? [];
  const routeOptions = middleware.length > 0 ? { middleware } : {};

  if (enabled.has('index') && controller.index) {
    router.get(base, controller.index, routeOptions);
  }
  if (enabled.has('store') && controller.store) {
    router.post(base, controller.store, routeOptions);
  }
  if (enabled.has('show') && controller.show) {
    router.get(`${base}/:${param}`, controller.show, routeOptions);
  }
  if (enabled.has('update') && controller.update) {
    router.put(`${base}/:${param}`, controller.update, routeOptions);
    router.patch(`${base}/:${param}`, controller.update, routeOptions);
  }
  if (enabled.has('destroy') && controller.destroy) {
    router.delete(`${base}/:${param}`, controller.destroy, routeOptions);
  }

  return router;
}

/** Resource routes without the browser-oriented `create`/`edit` pages. */
export function apiResource(
  router: Router,
  name: string,
  controller: ResourceController,
  options: ResourceOptions = {},
): Router {
  return resource(router, name, controller, options);
}
