import { readdirSync } from 'node:fs';
import { join, relative } from 'node:path';

import { APP_ROUTES, appRoutes } from '../routes';

const APP_DIR = join(__dirname, '../../app');

function routeFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return entry.name === '__tests__' ? [] : routeFiles(path);
    if (!entry.name.endsWith('.tsx') || entry.name.startsWith('_')) return [];
    return [relative(APP_DIR, path).replace(/\.tsx$/, '')];
  });
}

describe('appRoutes', () => {
  it('lists every route file in src/app', () => {
    expect([...APP_ROUTES].sort()).toEqual(routeFiles(APP_DIR).sort());
  });

  it('stubs the routes a test leaves out and keeps the ones it passes', () => {
    const Index = () => null;
    const routes = appRoutes({ index: Index });
    expect(Object.keys(routes).sort()).toEqual([...APP_ROUTES].sort());
    expect(routes.index).toBe(Index);
    expect(routes.export).not.toBe(Index);
  });
});
