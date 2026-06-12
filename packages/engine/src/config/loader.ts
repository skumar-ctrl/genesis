import { readFile } from 'fs/promises';
import { existsSync } from 'fs';
import { join, isAbsolute, resolve } from 'path';
import yaml from 'js-yaml';
import { createRequire } from 'module';
import type { GenesisConfig, Severity, RuleOverride } from '../rule-engine/types.js';
import type { ConfigLoadResult } from './types.js';

const VALID_SEVERITIES = new Set<string>(['error', 'warning', 'info']);
const PRIMARY_CONFIG_FILE_NAME = 'genesis.config.yml';
const SECONDARY_CONFIG_FILE_NAME = 'genesis.config.yaml';

const KNOWN_TOP_LEVEL_KEYS = new Set([
  'version',
  'standards',
  'projectType',
  'extends',
  'rules',
  'overrides',
  'validation',
  'output',
  'scaffold',
  'mcp',
  'hooks',
  'sync',
]);

/**
 * Loads and validates genesis.config.yml (or genesis.config.yaml) from the given directory.
 * Returns a ConfigLoadResult with config, warnings, and errors.
 * Absence of the file is not an error — returns default config.
 */
export async function loadConfig(projectRoot: string): Promise<ConfigLoadResult> {
  const resolvedConfig = resolveConfigPath(projectRoot);
  const warnings: string[] = [];
  const errors: string[] = [];
  if (!resolvedConfig) {
    return {
      config: { version: '1.0' },
      warnings,
      errors,
    };
  }
  const { configPath, displayName, bothFound } = resolvedConfig;
  if (bothFound) {
    warnings.push(
      `Both ${PRIMARY_CONFIG_FILE_NAME} and ${SECONDARY_CONFIG_FILE_NAME} were found. Using ${PRIMARY_CONFIG_FILE_NAME}.`,
    );
  }

  let raw: unknown;
  try {
    const content = await readFile(configPath, 'utf-8');
    raw = yaml.load(content);
  } catch (err) {
    errors.push(`Failed to parse ${displayName}: ${String(err)}`);
    return { config: { version: '1.0' }, warnings, errors };
  }

  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    errors.push(`${displayName} must be a YAML object at the top level.`);
    return { config: { version: '1.0' }, warnings, errors };
  }

  const obj = raw as Record<string, unknown>;

  // Warn on unknown top-level keys
  for (const key of Object.keys(obj)) {
    if (!KNOWN_TOP_LEVEL_KEYS.has(key)) {
      warnings.push(`Unknown key in ${displayName}: "${key}"`);
    }
  }

  // Validate and normalize rule overrides
  if (obj['rules'] && typeof obj['rules'] === 'object') {
    const normalizedRules: Record<string, unknown> = {};
    for (const [ruleId, override] of Object.entries(obj['rules'] as Record<string, unknown>)) {
      // Shorthand: `ARCH-001: false` → `ARCH-001: { enabled: false }`
      if (typeof override === 'boolean') {
        warnings.push(
          `Rule "${ruleId}" uses shorthand boolean — normalized to { enabled: ${String(override)} }.`,
        );
        normalizedRules[ruleId] = { enabled: override };
        continue;
      }
      if (override !== null && typeof override === 'object' && !Array.isArray(override)) {
        const ro = override as RuleOverride;
        if (ro.severity && !VALID_SEVERITIES.has(ro.severity)) {
          errors.push(
            `Invalid severity "${ro.severity}" for rule "${ruleId}". Must be one of: error, warning, info.`,
          );
        }
        normalizedRules[ruleId] = override;
        continue;
      }
      // null, string, array, number — invalid shape
      warnings.push(
        `Rule "${ruleId}" has invalid override value (expected object or boolean). Ignored.`,
      );
    }
    obj['rules'] = normalizedRules;
  }

  if (errors.length > 0) {
    return { config: { version: '1.0' }, warnings, errors };
  }

  let config = parseConfig(obj);

  // Resolve extends chain
  if (config.extends && config.extends.length > 0) {
    const req = createRequire(`${projectRoot}/`);
    for (const ext of config.extends) {
      try {
        let extConfig: GenesisConfig;
        if (ext.startsWith('.')) {
          const extPath = isAbsolute(ext) ? ext : resolve(projectRoot, ext);
          extConfig = await loadConfigFile(extPath, warnings, errors);
        } else {
          // npm package — require it
          // eslint-disable-next-line @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-member-access
          const mod = req(ext) as { default?: GenesisConfig } | GenesisConfig;
          extConfig = ('default' in mod ? (mod as { default: GenesisConfig }).default : mod) as GenesisConfig;
        }
        config = mergeConfigs(extConfig, config); // config wins over extends
      } catch (err) {
        warnings.push(`Could not load extends entry "${ext}": ${String(err)}`);
      }
    }
  }

  return { config, warnings, errors };
}

function resolveConfigPath(projectRoot: string): {
  configPath: string;
  displayName: string;
  bothFound: boolean;
} | null {
  const primaryPath = join(projectRoot, PRIMARY_CONFIG_FILE_NAME);
  const secondaryPath = join(projectRoot, SECONDARY_CONFIG_FILE_NAME);
  const hasPrimary = existsSync(primaryPath);
  const hasSecondary = existsSync(secondaryPath);

  if (hasPrimary) {
    return {
      configPath: primaryPath,
      displayName: PRIMARY_CONFIG_FILE_NAME,
      bothFound: hasSecondary,
    };
  }

  if (hasSecondary) {
    return {
      configPath: secondaryPath,
      displayName: SECONDARY_CONFIG_FILE_NAME,
      bothFound: false,
    };
  }

  return null;
}

async function loadConfigFile(
  filePath: string,
  warnings: string[],
  errors: string[],
): Promise<GenesisConfig> {
  try {
    const content = await readFile(filePath, 'utf-8');
    const raw = yaml.load(content);
    if (!raw || typeof raw !== 'object') return { version: '1.0' };
    return parseConfig(raw as Record<string, unknown>);
  } catch (err) {
    warnings.push(`Could not read extends file "${filePath}": ${String(err)}`);
    errors.push(`Failed to load extends file "${filePath}"`);
    return { version: '1.0' };
  }
}

function parseConfig(obj: Record<string, unknown>): GenesisConfig {
  return {
    version: String(obj['version'] ?? '1.0'),
    standards: obj['standards'] as string | undefined,
    projectType: obj['projectType'] as GenesisConfig['projectType'],
    extends: obj['extends'] as string[] | undefined,
    rules: obj['rules'] as GenesisConfig['rules'],
    overrides: obj['overrides'] as GenesisConfig['overrides'],
    validation: obj['validation'] as GenesisConfig['validation'],
    output: obj['output'] as GenesisConfig['output'],
    scaffold: obj['scaffold'] as GenesisConfig['scaffold'],
    mcp: obj['mcp'] as GenesisConfig['mcp'],
    hooks: obj['hooks'] as GenesisConfig['hooks'],
    sync: obj['sync'] as GenesisConfig['sync'],
  };
}

function mergeSyncConfig(
  parent: GenesisConfig['sync'] | undefined,
  child: GenesisConfig['sync'] | undefined,
): GenesisConfig['sync'] | undefined {
  if (!parent && !child) {
    return undefined;
  }

  const merged = { ...parent, ...child };
  if (child?.managedDirs) {
    merged.managedDirs = child.managedDirs;
  } else if (!child && parent?.managedDirs) {
    merged.managedDirs = parent.managedDirs;
  }

  return merged;
}

/** Merge two configs: later (b) wins over earlier (a). */
function mergeConfigs(a: GenesisConfig, b: GenesisConfig): GenesisConfig {
  return {
    version: b.version ?? a.version,
    standards: b.standards ?? a.standards,
    projectType: b.projectType ?? a.projectType,
    extends: b.extends ?? a.extends,
    rules: { ...a.rules, ...b.rules },
    overrides: [...(a.overrides ?? []), ...(b.overrides ?? [])],
    validation: { ...a.validation, ...b.validation },
    output: { ...a.output, ...b.output },
    scaffold: { ...a.scaffold, ...b.scaffold },
    mcp: { ...a.mcp, ...b.mcp },
    hooks: { ...a.hooks, ...b.hooks },
    sync: mergeSyncConfig(a.sync, b.sync),
  };
}

export { VALID_SEVERITIES };
export type { Severity };
