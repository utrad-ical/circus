import type { z } from 'zod';
import type { RouteMiddleware } from './typings/middlewares.ts';

type OneOrMore = string | string[];

/**
 * The metadata of an API route.
 * It is bound to its handler in `defineRouteGroup()` with `route()`.
 */
export interface RouteDefinition {
  verb: 'get' | 'put' | 'post' | 'patch' | 'delete';
  path: string;
  description?: string;
  requiredGlobalPrivilege?: OneOrMore;
  requiredProjectPrivilege?: OneOrMore;
  requiredPluginPrivilege?: OneOrMore;
  requiredSeriesDomainCheck?: string | boolean;
  /** Registered only when the server runs in the debug mode */
  forDebug?: boolean;
  expectedContentType?: string;
  /** Schema of the request body */
  request?: z.ZodType;
  /** Schema of the response body */
  response?: z.ZodType;

  // Reference metadata only. The handler still parses the query and sends the response.
  internal?: true;
  query?: z.ZodType;
  /** Success status, defaulting to 200. */
  responseStatus?: number;
  /** Defaults to JSON for a response schema and no body otherwise. */
  responseContentTypes?: readonly string[];
  noAuthentication?: true;
}

/** A route bound to its handler */
export interface BoundRoute extends RouteDefinition {
  handler: RouteMiddleware<RouteDefinition>;
}

/**
 * The routes defined in `routes.ts` of each directory under `api/`.
 */
export interface RouteGroup {
  /** Omit the entire group from the public API reference. */
  internal?: true;
  name: string;
  description?: string;
  routes: BoundRoute[];
}

export const defineRoute = <const T extends RouteDefinition>(route: T): T =>
  route;

/** Binds a route to its handler, which is typed with the route */
export const route = <R extends RouteDefinition>(
  definition: R,
  handler: RouteMiddleware<R>
): BoundRoute => ({
  ...definition,
  handler: handler as BoundRoute['handler']
});

export const defineRouteGroup = (group: RouteGroup): RouteGroup => group;
