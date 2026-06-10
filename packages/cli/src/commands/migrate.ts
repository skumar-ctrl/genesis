import { randomUUID } from 'crypto';
import { Command } from 'commander';
import { existsSync } from 'fs';
import { writeFile } from 'fs/promises';
import inquirer from 'inquirer';
import { join, resolve } from 'path';
import yaml from 'js-yaml';
import {
  buildMigrationPlanMarkdown,
  ensureGenesisGitignore,
  type GenesisConfig,
  loadConfig,
  openCache,
  type Severity,
  scoreValidationResult,
  writeMigrationPlan,
} from '@genesis/engine';
import { fixProject } from './fix.js';
import { validateProject } from './validate.js';
import { getPrinter } from '../ui/printer.js';
import { renderError } from '../ui/errors.js';
import { withSpinner } from '../ui/spinner.js';
import { getSymbols } from '../ui/symbols.js';
import { c } from '../ui/theme.js';

export interface MigrateProjectOptions {
  projectRoot: string;
  planOnly: boolean;
  apply: boolean;
  yes: boolean;
  disableRules?: string[];
  setSeverities?: string[];
}

export interface MigrateProjectResult {
  planPath: string;
  score: number;
  postApplyScore: number;
  scoreDelta: number | null;
  fixesApplied: number;
}

const DEFAULT_CONFIG_FILE_NAME = 'genesis.config.yml';
const ALTERNATE_CONFIG_FILE_NAME = 'genesis.config.yaml';
const DEFAULT_DISABLE_REASON = 'Disabled during migration.';
const DEFAULT_SEVERITY_REASON = 'Severity adjusted during migration.';

interface ParsedDisableRuleOverride {
  ruleId: string;
  reason: string;
}

interface ParsedSeverityRuleOverride {
  ruleId: string;
  severity: Severity;
  reason: string;
}

/** Generate migration plan and optionally apply autofixes. */
export async function migrateProject(
  options: MigrateProjectOptions,
): Promise<MigrateProjectResult> {
  const projectRoot = resolve(options.projectRoot);
  await ensureGenesisGitignore(projectRoot);
  const disableRules = options.disableRules ?? [];
  const setSeverities = options.setSeverities ?? [];
  await ensureMigrationConfig(projectRoot);
  await applyRuleOverrides(projectRoot, disableRules, setSeverities);
  const validation = await validateProject({
    projectRoot,
    format: 'json',
    failOn: 'never',
    ruleIds: [],
  });
  const initialScore = scoreValidationResult(validation.result).score;
  const { config } = await loadConfig(projectRoot);
  const disabledRules = Object.entries(config.rules ?? {})
    .filter(([, override]) => override.enabled === false)
    .map(([ruleId, override]) => ({
      ruleId,
      reason: override.reason ?? 'No reason provided',
    }));

  const planMarkdown = buildMigrationPlanMarkdown({
    projectRoot,
    score: scoreValidationResult(validation.result),
    validation: validation.result,
    disabledRules,
  });
  const planPath = await writeMigrationPlan(projectRoot, planMarkdown);

  let fixesApplied = 0;
  let postApplyScore = initialScore;

  if (!options.planOnly && options.apply) {
    const fixResult = await fixProject({
      projectRoot,
      ruleIds: [],
      dryRun: false,
      noBackup: false,
    });
    fixesApplied = fixResult.fixesApplied.filter((fix) => fix.applied).length;

    const postValidation = await validateProject({
      projectRoot,
      format: 'json',
      failOn: 'never',
      ruleIds: [],
    });
    postApplyScore = scoreValidationResult(postValidation.result).score;
  }

  const cache = openCache(projectRoot);
  const previousRun = cache.getLastRun(projectRoot);
  const scoreDelta = previousRun ? postApplyScore - previousRun.score : null;

  cache.saveRun({
    id: randomUUID(),
    projectRoot,
    timestamp: new Date().toISOString(),
    score: postApplyScore,
    violationCount: validation.result.violations.length,
  });
  cache.recordDisabledRules(disabledRules);
  cache.close();

  return {
    planPath,
    score: initialScore,
    postApplyScore,
    scoreDelta,
    fixesApplied,
  };
}

/** Build Commander command for `genesis migrate`. */
export function buildMigrateCommand(): Command {
  return new Command('migrate')
    .description('Generate migration plan and optionally apply auto-fixes')
    .argument('[path]', 'Project path', process.cwd())
    .option('--plan-only', 'Generate migration plan without applying fixes', false)
    .option('--apply', 'Apply available auto-fixes', false)
    .option(
      '--disable-rule <spec>',
      'Persist a disable override as RULE_ID or RULE_ID:reason (repeatable)',
      collectValues,
      [],
    )
    .option(
      '--set-severity <spec>',
      'Persist a severity override as RULE_ID:severity[:reason] (repeatable)',
      collectValues,
      [],
    )
    .option('--yes', 'Assume yes for apply operations', false)
    .action(
      async (
        inputPath: string,
        options: {
          planOnly: boolean;
          apply: boolean;
          disableRule: string[];
          setSeverity: string[];
          yes: boolean;
          quiet?: boolean;
          verbose?: boolean;
        },
      ) => {
        const printer = getPrinter();
        try {
          let applyFixes = options.apply;
          if (
            shouldPromptForApplyConfirmation({
              apply: options.apply,
              planOnly: options.planOnly,
              yes: options.yes,
            })
          ) {
            const confirmed = await confirmApplyOperation(inputPath);
            if (!confirmed) {
              applyFixes = false;
              printer.warn('Apply cancelled. Continuing with plan generation only.');
            }
          }

          const result = await withSpinner(
            'Running Genesis migration...',
            async () =>
              await migrateProject({
                projectRoot: inputPath,
                planOnly: options.planOnly,
                apply: applyFixes,
                yes: options.yes,
                disableRules: options.disableRule,
                setSeverities: options.setSeverity,
              }),
            { quiet: options.quiet },
          );

          printer.success(`Migration plan: ${result.planPath}`);
          printer.blankLine();
          printer.sectionHeader('Migration Results');
          printer.keyValue('Score', `${result.score}/100`);
          if (applyFixes && !options.planOnly) {
            printer.keyValue('Post-apply', `${result.postApplyScore}/100`);
            printer.keyValue('Fixes applied', String(result.fixesApplied));
          }
          if (result.scoreDelta !== null) {
            const directionSymbol = result.scoreDelta >= 0 ? getSymbols().up : getSymbols().down;
            const formattedDelta = `${result.scoreDelta >= 0 ? '+' : ''}${result.scoreDelta}`;
            const coloredDelta =
              result.scoreDelta >= 0 ? c.ok(formattedDelta) : c.warn(formattedDelta);
            printer.keyValue('Score delta', `${directionSymbol} ${coloredDelta}`);
          }
          process.exitCode = 0;
        } catch (error) {
          printer.rawError(`${renderError(error, { verbose: options.verbose })}\n`);
          process.exitCode = 2;
        }
      },
    );
}

/** Determine whether migrate should prompt before applying auto-fixes. */
export function shouldPromptForApplyConfirmation(options: {
  apply: boolean;
  planOnly: boolean;
  yes: boolean;
  isTTY?: boolean;
}): boolean {
  if (!options.apply || options.planOnly || options.yes) {
    return false;
  }
  return options.isTTY ?? isInteractiveTTY();
}

/** Prompt user confirmation before apply mode mutates project files. */
async function confirmApplyOperation(projectPath: string): Promise<boolean> {
  const answers = await inquirer.prompt<{ confirmed: boolean }>([
    {
      type: 'confirm',
      name: 'confirmed',
      message: `Apply Genesis auto-fixes during migration for ${projectPath}?`,
      default: false,
    },
  ]);
  return answers.confirmed;
}

/** Check whether the current terminal can support interactive prompts. */
function isInteractiveTTY(): boolean {
  return Boolean(process.stdin.isTTY) && Boolean(process.stdout.isTTY);
}

/** Commander helper for repeatable option collection. */
function collectValues(value: string, previous: string[]): string[] {
  return [...previous, value];
}

/** Ensure migration has a baseline config file to persist rule overrides into. */
async function ensureMigrationConfig(projectRoot: string): Promise<void> {
  const existingPath = resolveMigrationConfigPath(projectRoot);
  if (existingPath) {
    return;
  }

  const config: GenesisConfig = { version: '1.0' };
  await writeFile(
    join(projectRoot, DEFAULT_CONFIG_FILE_NAME),
    `${yaml.dump(config, { lineWidth: 120 }).trimEnd()}\n`,
    'utf-8',
  );
}

/** Apply CLI-provided rule override entries into genesis config and persist to disk. */
async function applyRuleOverrides(
  projectRoot: string,
  disableRuleSpecs: string[],
  setSeveritySpecs: string[],
): Promise<void> {
  if (disableRuleSpecs.length === 0 && setSeveritySpecs.length === 0) {
    return;
  }

  const disableOverrides = parseDisableRuleOverrides(disableRuleSpecs);
  const severityOverrides = parseSeverityOverrides(setSeveritySpecs);
  validateOverrideConflicts(disableOverrides, severityOverrides);

  const configResult = await loadConfig(projectRoot);
  if (configResult.errors.length > 0) {
    throw new Error(
      `Cannot apply migrate rule overrides because config is invalid: ${configResult.errors.join('; ')}`,
    );
  }

  const rules = { ...(configResult.config.rules ?? {}) };
  for (const override of disableOverrides) {
    rules[override.ruleId] = {
      ...(rules[override.ruleId] ?? {}),
      enabled: false,
      reason: override.reason,
    };
  }
  for (const override of severityOverrides) {
    rules[override.ruleId] = {
      ...(rules[override.ruleId] ?? {}),
      severity: override.severity,
      reason: override.reason,
    };
  }

  const nextConfig: GenesisConfig = {
    ...configResult.config,
    version: configResult.config.version || '1.0',
    rules,
  };
  const targetPath = resolveMigrationConfigPath(projectRoot) ?? join(projectRoot, DEFAULT_CONFIG_FILE_NAME);
  await writeFile(targetPath, `${yaml.dump(nextConfig, { lineWidth: 120 }).trimEnd()}\n`, 'utf-8');
}

/** Parse repeatable disable override specifications from CLI into normalized entries. */
function parseDisableRuleOverrides(specs: string[]): ParsedDisableRuleOverride[] {
  return specs.map((spec) => {
    const [rawRuleId, ...rawReasonParts] = spec.split(':');
    const ruleId = rawRuleId?.trim() ?? '';
    if (ruleId.length === 0) {
      throw new Error(
        `Invalid --disable-rule value "${spec}". Expected RULE_ID or RULE_ID:reason.`,
      );
    }

    const reason = rawReasonParts.join(':').trim() || DEFAULT_DISABLE_REASON;
    return { ruleId, reason };
  });
}

/** Parse repeatable severity override specifications from CLI into normalized entries. */
function parseSeverityOverrides(specs: string[]): ParsedSeverityRuleOverride[] {
  return specs.map((spec) => {
    const [rawRuleId, rawSeverity, ...rawReasonParts] = spec.split(':');
    const ruleId = rawRuleId?.trim() ?? '';
    if (ruleId.length === 0 || !rawSeverity) {
      throw new Error(
        `Invalid --set-severity value "${spec}". Expected RULE_ID:severity[:reason].`,
      );
    }

    const severity = parseSeverity(rawSeverity.trim());
    if (!severity) {
      throw new Error(
        `Invalid severity "${rawSeverity}" in --set-severity value "${spec}". Use error|warning|info.`,
      );
    }

    const reason = rawReasonParts.join(':').trim() || DEFAULT_SEVERITY_REASON;
    return { ruleId, severity, reason };
  });
}

/** Validate that override directives do not conflict for the same rule in one invocation. */
function validateOverrideConflicts(
  disableOverrides: ParsedDisableRuleOverride[],
  severityOverrides: ParsedSeverityRuleOverride[],
): void {
  const disabledRuleIds = new Set(disableOverrides.map((override) => override.ruleId));
  for (const override of severityOverrides) {
    if (disabledRuleIds.has(override.ruleId)) {
      throw new Error(
        `Rule "${override.ruleId}" cannot be both disabled and severity-overridden in the same migrate command.`,
      );
    }
  }
}

/** Parse severity text to a strict Severity value. */
function parseSeverity(value: string): Severity | null {
  if (value === 'error' || value === 'warning' || value === 'info') {
    return value;
  }
  return null;
}

/** Resolve migration config path, preferring genesis.config.yml when both extensions exist. */
function resolveMigrationConfigPath(projectRoot: string): string | null {
  const ymlPath = join(projectRoot, DEFAULT_CONFIG_FILE_NAME);
  if (existsSync(ymlPath)) {
    return ymlPath;
  }

  const yamlPath = join(projectRoot, ALTERNATE_CONFIG_FILE_NAME);
  if (existsSync(yamlPath)) {
    return yamlPath;
  }

  return null;
}
