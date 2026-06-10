import { createRequire } from 'module';
import { fileURLToPath, pathToFileURL } from 'url';
import { readFile } from 'fs/promises';
import { dirname, join, resolve } from 'path';
import { checkPluginCompatibility } from './compatibility.js';
import type {
  Rule,
  GenesisPlugin,
  Formatter,
  CommandPlugin,
  GenesisConfig,
} from './types.js';

export interface LoadedPlugins {
  rules: Rule[];
  formatters: Formatter[];
  commands: CommandPlugin[];
  configDefaults: Array<Partial<GenesisConfig>>;
  warnings: string[];
}

/**
 * Discovers rules from @genesis/standards-core plus any installed
 * genesis-plugin-* or @genesis-plugin/* packages in the given node_modules root.
 */
export async function loadPlugins(projectRoot: string): Promise<LoadedPlugins> {
  const normalizedProjectRoot = resolve(projectRoot);
  const result: LoadedPlugins = {
    rules: [],
    formatters: [],
    commands: [],
    configDefaults: [],
    warnings: [],
  };

  const standardsCoreLoaded = await loadPackageInto(
    '@genesis/standards-core',
    normalizedProjectRoot,
    result,
  );
  if (!standardsCoreLoaded) {
    // Fallback chain for when standards-core isn't a direct dep of the user's
    // project — e.g. when the CLI is installed globally and run against an
    // arbitrary cwd. Try the engine's own resolution chain (which finds the
    // workspace-symlinked copy when running from a linked CLI install) before
    // trying the engine package's own node_modules root.
    const loadedFromEngineResolver = await loadPackageFromEngineResolver(result);
    if (!loadedFromEngineResolver) {
      const enginePackageRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
      await loadPackageInto('@genesis/standards-core', enginePackageRoot, result);
    }
  }

  const pluginNames = await discoverPluginPackages(normalizedProjectRoot);
  for (const name of pluginNames) {
    await loadPackageInto(name, normalizedProjectRoot, result);
  }

  return result;
}

async function loadPackageFromEngineResolver(result: LoadedPlugins): Promise<boolean> {
  // Walk up node_modules ancestors from known anchors and look for
  // `@genesis/standards-core/package.json` directly. This bypasses Node's
  // CJS-vs-ESM "exports" resolution quirks (the package only exposes
  // `exports.import`, so a CJS `createRequire().resolve()` fails with
  // ERR_PACKAGE_PATH_NOT_EXPORTED — but the file is right there on disk).
  // Anchors:
  // - engine's own compiled file (covers normal installs)
  // - the entrypoint script (covers `pnpm link --global` / `npm link -g` of the
  //   CLI, where standards-core is only reachable through the CLI's own
  //   node_modules tree, not the user's cwd)
  const anchorPaths: string[] = [fileURLToPath(import.meta.url)];
  const argv1 = process.argv[1];
  if (argv1) {
    try {
      const { realpathSync } = await import('fs');
      anchorPaths.push(realpathSync(argv1));
    } catch {
      anchorPaths.push(argv1);
    }
  }

  const segments = '@genesis/standards-core'.split('/');
  const visited = new Set<string>();

  for (const anchor of anchorPaths) {
    let current = dirname(anchor);
    for (;;) {
      if (visited.has(current)) break;
      visited.add(current);

      const candidate = join(current, 'node_modules', ...segments);
      const manifestPath = join(candidate, 'package.json');
      const loaded = await tryLoadManifestEntry(manifestPath, candidate, result);
      if (loaded) return true;

      const parent = dirname(current);
      if (parent === current) break;
      current = parent;
    }
  }
  return false;
}

async function tryLoadManifestEntry(
  manifestPath: string,
  packageRoot: string,
  result: LoadedPlugins,
): Promise<boolean> {
  try {
    const raw = await readFile(manifestPath, 'utf-8');
    const manifest = JSON.parse(raw) as PackageManifest;
    const entry =
      manifest.exports?.['.']?.import ?? manifest.module ?? manifest.main;
    if (!entry) return false;
    const resolvedEntry = join(packageRoot, entry);
    const mod: unknown = await import(pathToFileURL(resolvedEntry).href);
    const plugin = extractPlugin(mod);
    if (!plugin) return false;
    if (plugin.rules) result.rules.push(...plugin.rules);
    if (plugin.formatters) result.formatters.push(...plugin.formatters);
    if (plugin.commands) result.commands.push(...plugin.commands);
    if (plugin.configDefaults) result.configDefaults.push(plugin.configDefaults);
    return true;
  } catch {
    return false;
  }
}

async function loadPackageInto(
  packageName: string,
  projectRoot: string,
  result: LoadedPlugins,
): Promise<boolean> {
  const req = createRequire(`${projectRoot}/node_modules/`);
  const mod = await loadPackageModule(req, projectRoot, packageName);
  if (mod === undefined || mod === null) return false;
  const plugin = extractPlugin(mod);
  if (!plugin) return false;

  if (plugin.rules) result.rules.push(...plugin.rules);
  if (plugin.formatters) result.formatters.push(...plugin.formatters);
  if (plugin.commands) result.commands.push(...plugin.commands);
  if (plugin.configDefaults) result.configDefaults.push(plugin.configDefaults);

  const manifest = await readPackageManifest(projectRoot, packageName);
  const compatibility = checkPluginCompatibility(
    packageName,
    manifest?.peerDependencies,
    getEngineVersion(),
  );
  result.warnings.push(...compatibility.warnings);
  return true;
}

async function loadPackageModule(
  req: NodeRequire,
  projectRoot: string,
  packageName: string,
): Promise<unknown> {
  try {
    const loadedModule: unknown = req(packageName) as unknown;
    return loadedModule;
  } catch {
    try {
      const resolved = req.resolve(packageName);
      const loadedModule: unknown = await import(pathToFileURL(resolved).href);
      return loadedModule;
    } catch {
      return await loadFromPackageManifest(projectRoot, packageName);
    }
  }
}

async function loadFromPackageManifest(
  projectRoot: string,
  packageName: string,
): Promise<unknown> {
  const manifest = await readPackageManifest(projectRoot, packageName);
  if (!manifest) {
    return undefined;
  }

  try {
    const packageSegments = packageName.split('/');
    const packageJsonPath = join(projectRoot, 'node_modules', ...packageSegments, 'package.json');
    const entry =
      manifest.exports?.['.']?.import ??
      manifest.module ??
      manifest.main;
    if (!entry) {
      return undefined;
    }

    const resolvedEntry = join(dirname(packageJsonPath), entry);
    const loadedModule: unknown = await import(pathToFileURL(resolvedEntry).href);
    return loadedModule;
  } catch {
    return undefined;
  }
}

async function readPackageManifest(
  projectRoot: string,
  packageName: string,
): Promise<PackageManifest | undefined> {
  try {
    const packageSegments = packageName.split('/');
    const packageJsonPath = join(projectRoot, 'node_modules', ...packageSegments, 'package.json');
    const packageRaw = await readFile(packageJsonPath, 'utf-8');
    return JSON.parse(packageRaw) as PackageManifest;
  } catch {
    return undefined;
  }
}

async function discoverPluginPackages(projectRoot: string): Promise<string[]> {
  try {
    const fs = await import('fs/promises');
    const pathModule = await import('path');
    const pkgRaw = await fs.readFile(pathModule.join(projectRoot, 'package.json'), 'utf-8');
    const pkg = JSON.parse(pkgRaw) as {
      dependencies?: Record<string, string>;
      devDependencies?: Record<string, string>;
      optionalDependencies?: Record<string, string>;
    };
    const allDeps = {
      ...pkg.dependencies,
      ...pkg.devDependencies,
      ...pkg.optionalDependencies,
    };
    return Object.keys(allDeps).filter(
      (name) => name.startsWith('genesis-plugin-') || name.startsWith('@genesis-plugin/'),
    );
  } catch {
    return [];
  }
}

let cachedEngineVersion: string | undefined;

function getEngineVersion(): string {
  if (cachedEngineVersion) {
    return cachedEngineVersion;
  }

  try {
    const req = createRequire(import.meta.url);
    const pkg = req('../../package.json') as { version?: string };
    cachedEngineVersion = pkg.version ?? '0.0.0';
    return cachedEngineVersion;
  } catch {
    cachedEngineVersion = '0.0.0';
    return cachedEngineVersion;
  }
}

interface PackageManifest {
  exports?: Record<string, { import?: string }>;
  module?: string;
  main?: string;
  peerDependencies?: Record<string, string>;
}

function extractPlugin(mod: unknown): GenesisPlugin | undefined {
  const moduleRecord = asRecord(mod);
  if (!moduleRecord) {
    return undefined;
  }

  const namedPlugin = moduleRecord['plugin'];
  if (isGenesisPlugin(namedPlugin)) {
    return namedPlugin;
  }

  const defaultPlugin = moduleRecord['default'];
  if (isGenesisPlugin(defaultPlugin)) {
    return defaultPlugin;
  }

  if (isGenesisPlugin(moduleRecord)) {
    return moduleRecord;
  }

  return undefined;
}

function asRecord(value: unknown): Record<string, unknown> | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return undefined;
  }
  return value as Record<string, unknown>;
}

function isGenesisPlugin(value: unknown): value is GenesisPlugin {
  const record = asRecord(value);
  if (!record) {
    return false;
  }

  return (
    Array.isArray(record['rules']) ||
    Array.isArray(record['formatters']) ||
    Array.isArray(record['commands']) ||
    (record['configDefaults'] !== undefined &&
      record['configDefaults'] !== null &&
      typeof record['configDefaults'] === 'object')
  );
}
