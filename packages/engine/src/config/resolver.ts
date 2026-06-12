import micromatch from 'micromatch';
import type {
  Rule,
  ResolvedRuleConfig,
  GenesisConfig,
  RuleConfigValue,
  RuleOverride,
  Severity,
  SyncConfig,
} from '../rule-engine/types.js';

const DEFAULT_SYNC_MANAGED_DIRS = [
  'src/models',
  'src/repositories',
  'src/services',
  'src/handlers',
  'src/dtos',
  'src/schemas',
];

/**
 * Resolves the sync config with safe defaults so sync is always opt-in.
 */
export function resolveSyncConfig(config: GenesisConfig): SyncConfig {
  const syncConfig = config.sync;

  return {
    enabled: syncConfig?.enabled ?? false,
    persistence: syncConfig?.persistence ?? 'dynamodb',
    generateSdk: syncConfig?.generateSdk ?? false,
    drift: syncConfig?.drift ?? 'error',
    managedDirs: syncConfig?.managedDirs
      ? [...syncConfig.managedDirs]
      : [...DEFAULT_SYNC_MANAGED_DIRS],
  };
}

/**
 * Resolves the effective config for a rule + optional file path.
 *
 * Merge order (later wins):
 *   1. rule.defaultConfig
 *   2. genesis.config.yml rules[ruleId] (global override)
 *   3. First matching overrides[].patterns entry for filePath
 */
export function resolveRuleConfig(
  rule: Rule,
  filePath: string | undefined,
  config: GenesisConfig,
): ResolvedRuleConfig {
  const ruleId = rule.metadata.id;

  // Layer 1: rule defaults
  const defaultConfig: RuleConfigValue = rule.defaultConfig ?? {};
  let enabled = true;
  let severity: Severity = rule.metadata.severity;
  let mergedConfig: RuleConfigValue = { ...defaultConfig };

  // Layer 2: global rules[ruleId] override
  const rawOverride = config.rules?.[ruleId];
  const globalOverride = normalizeRuleOverride(rawOverride);
  if (globalOverride) {
    if (globalOverride.enabled !== undefined) enabled = globalOverride.enabled;
    if (globalOverride.severity !== undefined) severity = globalOverride.severity;
    if (globalOverride.config) {
      mergedConfig = { ...mergedConfig, ...globalOverride.config };
    }
  }

  // Layer 3: pattern override (most specific matching pattern wins)
  if (filePath && config.overrides) {
    for (const override of config.overrides) {
      const matches = micromatch([filePath], override.patterns);
      if (matches.length > 0) {
        const patternRuleOverride = override.rules[ruleId];
        if (patternRuleOverride) {
          if (patternRuleOverride.enabled !== undefined) enabled = patternRuleOverride.enabled;
          if (patternRuleOverride.severity !== undefined) severity = patternRuleOverride.severity;
          if (patternRuleOverride.config) {
            mergedConfig = { ...mergedConfig, ...patternRuleOverride.config };
          }
          break; // first matching pattern wins
        }
      }
    }
  }

  return { enabled, severity, config: mergedConfig };
}

/** Normalize shorthand boolean overrides into RuleOverride objects. */
function normalizeRuleOverride(
  value: RuleOverride | boolean | undefined,
): RuleOverride | undefined {
  if (value === undefined || value === null) {
    return undefined;
  }
  if (typeof value === 'boolean') {
    return { enabled: value };
  }
  return value;
}
