import { readFile } from 'fs/promises';
import { existsSync } from 'fs';
import { join } from 'path';

// ─── Router helpers ───────────────────────────────────────────────────────────

/** Returns the path to router.ts, or null if not found. */
export function findRouterPath(projectRoot: string): string | null {
  const candidates = [
    join(projectRoot, 'src', 'routes', 'router.ts'),
    join(projectRoot, 'src', 'router.ts'),
    join(projectRoot, 'src', 'api', 'routes', 'router.ts'),
    join(projectRoot, 'src', 'api', 'routes', 'system.routes.ts'),
  ];
  for (const p of candidates) {
    if (existsSync(p)) return p;
  }
  return null;
}

export interface RouteSource {
  filePath: string;
  content: string;
  routes: RouteMatch[];
}

/** Reads router.ts content, returns null if absent. */
export async function readRouterText(projectRoot: string): Promise<string | null> {
  const p = findRouterPath(projectRoot);
  if (!p) return null;
  try {
    return await readFile(p, 'utf-8');
  } catch {
    return null;
  }
}

export interface RouteMatch {
  method: string;
  path: string;
  raw: string;
  filePath?: string;
}

/**
 * Extract route objects from router.ts text.
 * Finds `method: 'VERB'` occurrences and captures surrounding context.
 */
export function extractRoutes(content: string): RouteMatch[] {
  const routes: RouteMatch[] = [];
  const methodRe = /method\s*:\s*(?:['"`]([A-Za-z]+)['"`]|(?:[A-Za-z0-9_]+\.)?([A-Za-z]+))/g;
  let m: RegExpExecArray | null;
  while ((m = methodRe.exec(content)) !== null) {
    const objectStart = content.lastIndexOf('{', m.index);
    const ctxStart = objectStart === -1 ? m.index : objectStart;
    const ctxEnd = findObjectEnd(content, ctxStart);
    const ctx = content.slice(ctxStart, ctxEnd);
    const pathMatch = /path\s*:\s*['"`]([^'"`]+)['"`]/.exec(ctx);
    const method = (m[1] ?? m[2] ?? '').toUpperCase();
    if (pathMatch) {
      routes.push({ method, path: pathMatch[1]!, raw: ctx });
    }
  }
  return routes;
}

function findObjectEnd(content: string, startIndex: number): number {
  if (startIndex < 0 || startIndex >= content.length) {
    return Math.min(content.length, startIndex + 1200);
  }
  let depth = 0;
  const maxScanLength = Math.min(content.length, startIndex + 5000);
  for (let i = startIndex; i < maxScanLength; i += 1) {
    const char = content[i];
    if (char === '{') {
      depth += 1;
      continue;
    }
    if (char === '}') {
      depth -= 1;
      if (depth === 0) {
        return i + 1;
      }
    }
  }
  return Math.min(content.length, startIndex + 1200);
}

export function normalizeRoutePath(path: string): string {
  return path
    .replace(/\$\{BASE_URL\}/g, '/v1')
    .replace(/\$\{[^}]+\}/g, '')
    .replace(/\/:([A-Za-z0-9_]+)/g, '/{$1}')
    .replace(/\/{2,}/g, '/');
}

export async function readRouteSources(projectRoot: string): Promise<RouteSource[]> {
  const routeFiles = await findRouteFiles(projectRoot);
  const routeSources: RouteSource[] = [];

  for (const filePath of routeFiles) {
    try {
      const content = await readFile(filePath, 'utf-8');
      const routes = extractRoutes(content).map((route) => ({ ...route, filePath }));
      if (routes.length === 0) {
        continue;
      }
      routeSources.push({ filePath, content, routes });
    } catch {
      // skip unreadable route files
    }
  }

  return routeSources;
}

async function findRouteFiles(projectRoot: string): Promise<string[]> {
  const directories = [
    join(projectRoot, 'src', 'routes'),
    join(projectRoot, 'src', 'api', 'routes'),
  ];
  const directCandidates = [
    join(projectRoot, 'src', 'router.ts'),
    join(projectRoot, 'src', 'routes', 'router.ts'),
    join(projectRoot, 'src', 'api', 'router.ts'),
  ];

  const discovered = new Set<string>();
  for (const filePath of directCandidates) {
    if (existsSync(filePath)) {
      discovered.add(filePath);
    }
  }

  const { readdir } = await import('fs/promises');
  for (const dirPath of directories) {
    if (!existsSync(dirPath)) {
      continue;
    }
    try {
      const entries = await readdir(dirPath, { recursive: true });
      for (const entry of entries) {
        if (!entry.endsWith('.ts') || entry.endsWith('.test.ts')) {
          continue;
        }
        discovered.add(join(dirPath, entry));
      }
    } catch {
      // ignore unreadable route directories
    }
  }

  return [...discovered];
}

// ─── Schema helpers ───────────────────────────────────────────────────────────

export async function readSchemaFiles(projectRoot: string): Promise<Array<{ filePath: string; content: string }>> {
  const schemasDir = join(projectRoot, 'src', 'schemas');
  if (!existsSync(schemasDir)) return [];
  try {
    const { readdir } = await import('fs/promises');
    const entries = await readdir(schemasDir);
    const results: Array<{ filePath: string; content: string }> = [];
    for (const entry of entries) {
      if (!entry.endsWith('.json')) continue;
      const fp = join(schemasDir, entry);
      try {
        const content = await readFile(fp, 'utf-8');
        results.push({ filePath: fp, content });
      } catch { /* skip unreadable */ }
    }
    return results;
  } catch {
    return [];
  }
}
