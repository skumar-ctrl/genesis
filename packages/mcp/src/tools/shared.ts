import { readFile } from 'fs/promises';
import { join, resolve, dirname } from 'path';
import {
  RuleRegistry,
  loadConfig,
  loadPlugins,
  runRules,
  resolveRuleConfig,
  type GenesisConfig,
  type Rule,
  type RuleContext,
  type ValidationResult,
  type Severity,
} from '@genesis/engine';

export interface ValidationRuntime {
  projectRoot: string;
  config: GenesisConfig;
  rules: Rule[];
  registry: RuleRegistry;
  context: RuleContext;
}

export interface ValidationRunResult {
  runtime: ValidationRuntime;
  result: ValidationResult;
}

/** Require a string argument by key. */
export function readRequiredString(args: Record<string, unknown>, key: string): string {
  const value = args[key];
  if (typeof value !== 'string' || value.trim().length === 0) {
    throw new Error(`Invalid or missing string argument: ${key}`);
  }
  return value;
}

/** Read optional string argument by key. */
export function readOptionalString(args: Record<string, unknown>, key: string): string | undefined {
  const value = args[key];
  return typeof value === 'string' && value.trim().length > 0 ? value : undefined;
}

/** Read optional boolean argument by key. */
export function readOptionalBoolean(args: Record<string, unknown>, key: string): boolean | undefined {
  const value = args[key];
  return typeof value === 'boolean' ? value : undefined;
}

/** Read optional array-of-strings argument by key. */
export function readOptionalStringArray(
  args: Record<string, unknown>,
  key: string,
): string[] | undefined {
  const value = args[key];
  if (!Array.isArray(value)) {
    return undefined;
  }
  const items = value.filter((item): item is string => typeof item === 'string');
  return items.length > 0 ? items : undefined;
}

/** Resolve project root from path/configPath parameters. */
export function resolveProjectRoot(
  pathValue: string | undefined,
  configPath: string | undefined,
): string {
  if (pathValue) {
    return resolve(pathValue);
  }
  if (configPath) {
    return resolve(dirname(configPath));
  }
  return process.cwd();
}

/** Create validation runtime with loaded rules, config, and registry state. */
export async function createValidationRuntime(
  projectRoot: string,
  ruleIds: string[] = [],
  fallbackToCwd = true,
): Promise<ValidationRuntime> {
  const resolvedRoot = resolve(projectRoot);
  const { config } = await loadConfig(resolvedRoot);

  let plugins = await loadPlugins(resolvedRoot);
  if (fallbackToCwd && plugins.rules.length === 0 && resolvedRoot !== process.cwd()) {
    plugins = await loadPlugins(process.cwd());
  }

  const rules =
    ruleIds.length > 0
      ? plugins.rules.filter((rule) => ruleIds.includes(rule.metadata.id))
      : plugins.rules;
  const registry = new RuleRegistry();
  registry.registerMany(rules);
  registry.setConfig(config);

  const context = await buildRuleContext(resolvedRoot, config);
  return {
    projectRoot: resolvedRoot,
    config,
    rules,
    registry,
    context,
  };
}

/** Run active rules and return validation result with runtime internals. */
export async function runValidation(
  projectRoot: string,
  options: {
    ruleIds?: string[];
    severity?: Severity;
    fallbackToCwd?: boolean;
  } = {},
): Promise<ValidationRunResult> {
  const runtime = await createValidationRuntime(
    projectRoot,
    options.ruleIds ?? [],
    options.fallbackToCwd ?? true,
  );
  const result = await runRules(runtime.registry, runtime.context, runtime.config, {
    parallel: runtime.config.validation?.parallel ?? true,
  });

  if (!options.severity) {
    return { runtime, result };
  }

  return {
    runtime,
    result: {
      ...result,
      violations: result.violations.filter((violation) => violation.severity === options.severity),
    },
  };
}

/** Resolve enabled state for a rule using current config defaults and overrides. */
export function isRuleEnabled(rule: Rule, config: GenesisConfig): boolean {
  return resolveRuleConfig(rule, undefined, config).enabled;
}

/** Build rule execution context from project path and loaded config. */
async function buildRuleContext(projectRoot: string, config: GenesisConfig): Promise<RuleContext> {
  return {
    projectRoot,
    tsConfigPath: join(projectRoot, 'tsconfig.json'),
    packageJson: await readPackageJson(projectRoot),
    projectType: config.projectType ?? 'service',
    samTemplatePath: join(projectRoot, 'template.yaml'),
    openApiPath: join(projectRoot, 'docs/openapi.yaml'),
    pipelinePath: join(projectRoot, 'azure-pipelines.yml'),
    genesisConfig: config,
  };
}

/** Read package.json from project root and return empty object when missing. */
async function readPackageJson(projectRoot: string): Promise<Record<string, unknown>> {
  try {
    const raw = await readFile(join(projectRoot, 'package.json'), 'utf-8');
    return JSON.parse(raw) as Record<string, unknown>;
  } catch {
    return {};
  }
}
