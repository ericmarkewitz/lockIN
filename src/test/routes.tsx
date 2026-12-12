import type { ComponentType } from 'react';

/** Every route file in `src/app`, as `renderRouter` names them. `routes.test.ts` keeps it in step with the folder. */
export const APP_ROUTES = [
  'index',
  'setup',
  'day/[date]',
  'workout/[date]',
  'export',
  'history',
  'settings',
  'disclaimer',
] as const;

const Stub = () => null;

type Route = (typeof APP_ROUTES)[number];

/**
 * The route map for `renderRouter` when a test renders the real root layout: the screens the test passes,
 * and a blank stub for every other route, so the layout's `Stack.Screen`s all have a route to match.
 */
export function appRoutes<T extends Partial<Record<Route | '_layout', ComponentType<any>>>>(screens: T) {
  const stubs = Object.fromEntries(APP_ROUTES.map((name) => [name, Stub])) as Record<string, ComponentType<any>> as Record<
    Route,
    ComponentType<any>
  >;
  return { ...stubs, ...screens };
}
