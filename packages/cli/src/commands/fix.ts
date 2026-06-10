import { Command } from 'commander';
import { existsSync } from 'fs';
import { readFile } from 'fs/promises';
import { join, resolve } from 'path';
import inquirer from 'inquirer';
import {
  RuleRegistry,
  backupFiles,
  ensureGenesisGitignore,
  loadConfig,
  loadPlugins,
  resolveRuleConfig,
  runRules,
  type FixResult,
  type GenesisConfig,
  type RuleContext,
  type Violation,
} from '@genesis/engine';
import { getPrinter } from '../ui/printer.js';
import { renderError } from '../ui/errors.js';
import { withSpinner } from '../ui/spinner.js';
import { getSymbols } from '../ui/symbols.js';
import { c } from '../ui/theme.js';

export interface FixProjectOptions {
  projectRoot: string;
  ruleIds: string[];
  dryRun: boolean;
  noBackup: boolean;
}

export interface FixProjectResult {
  fixesApplied: FixResult[];
  remainingViolations: Violation[];
  backupDir: string | null;
  exitCode: 0 | 1;
}

/** Execute autofixes for current project and return results. */
export async function fixProject(options: FixProjectOptions): Promise<FixProjectResult> {
  const projectRoot = resolve(options.projectRoot);
  const { config } = await loadConfig(projectRoot);

  let plugins = await loadPlugins(projectRoot);
  if (plugins.rules.length === 0 && projectRoot !== process.cwd()) {
    plugins = await loadPlugins(process.cwd());
  }

  const registry = new RuleRegistry();
  const selectedRules =
    options.ruleIds.length > 0
      ? plugins.rules.filter((rule) => options.ruleIds.includes(rule.metadata.id))
      : plugins.rules;
  registry.registerMany(selectedRules);
  registry.setConfig(config);

  const context = await buildRuleContext(projectRoot, config);
  const initialResult = await runRules(registry, context, config, {
    parallel: config.validation?.parallel ?? true,
  });
  const initialAutoFixViolations = initialResult.violations.filter(
    (violation) => violation.autoFixAvailable,
  );
  if (initialAutoFixViolations.length === 0 || options.dryRun) {
    return {
      fixesApplied: [],
      remainingViolations: initialResult.violations,
      backupDir: null,
      exitCode: initialResult.violations.length === 0 ? 0 : 1,
    };
  }
  await ensureGenesisGitignore(projectRoot);

  const backupDir = options.noBackup
    ? null
    : await backupFixableFiles(projectRoot, initialAutoFixViolations);

  const fixesApplied: FixResult[] = [];
  const maxFixPasses = Math.max(selectedRules.length, 1);
  let currentResult = initialResult;
  for (let passIndex = 0; passIndex < maxFixPasses; passIndex += 1) {
    const autoFixViolations = currentResult.violations.filter(
      (violation) => violation.autoFixAvailable,
    );
    if (autoFixViolations.length === 0) {
      break;
    }

    const fixableRuleIds = Array.from(
      new Set(autoFixViolations.map((violation) => violation.ruleId)),
    );
    const passFixes: FixResult[] = [];

    for (const ruleId of fixableRuleIds) {
      const rule = registry.getRule(ruleId);
      if (!rule?.fix) {
        continue;
      }

      const resolved = resolveRuleConfig(rule, undefined, config);
      if (!resolved.enabled) {
        continue;
      }

      const ruleFixes = await rule.fix(context, resolved);
      if (ruleFixes.length > 0) {
        passFixes.push(...ruleFixes);
      }
    }

    if (passFixes.length === 0) {
      break;
    }

    fixesApplied.push(...passFixes);
    currentResult = await runRules(registry, context, config, {
      parallel: config.validation?.parallel ?? true,
    });
  }

  return {
    fixesApplied,
    remainingViolations: currentResult.violations,
    backupDir,
    exitCode: currentResult.violations.length === 0 ? 0 : 1,
  };
}

/** Build Commander command for `genesis fix`. */
export function buildFixCommand(): Command {
  return new Command('fix')
    .description('Apply available Genesis auto-fixes')
    .argument('[path]', 'Project path', process.cwd())
    .option('--rule <ruleId>', 'Limit fixes to specific rule ID (repeatable)', collectValues, [])
    .option('--dry-run', 'Show candidates only, do not modify files', false)
    .option('--no-backup', 'Skip creating .genesis backup snapshot', false)
    .option('--yes', 'Skip interactive confirmation for mutating fixes', false)
    .action(
      async (
        inputPath: string,
        options: {
          rule: string[];
          dryRun: boolean;
          noBackup: boolean;
          yes: boolean;
          quiet?: boolean;
          verbose?: boolean;
        },
      ) => {
        const printer = getPrinter();
        try {
          if (shouldPromptForMutationConfirmation({ dryRun: options.dryRun, yes: options.yes })) {
            const confirmed = await confirmFixOperation(inputPath);
            if (!confirmed) {
              printer.warn('Fix cancelled.');
              process.exitCode = 0;
              return;
            }
          }

          const result = await withSpinner(
            'Running Genesis fix...',
            async () =>
              await fixProject({
                projectRoot: inputPath,
                ruleIds: options.rule,
                dryRun: options.dryRun,
                noBackup: options.noBackup,
              }),
            { quiet: options.quiet },
          );

          if (options.dryRun) {
            printer.info(`Dry-run complete: ${result.remainingViolations.length} violations remain.`);
          } else if (result.fixesApplied.length > 0) {
            printer.success(`Applied ${result.fixesApplied.length} fixes.`);
          } else {
            printer.warn('No fixes were applied.');
          }

          if (result.backupDir) {
            printer.info(`Backup: ${result.backupDir}`);
          }

          if (!options.quiet && result.fixesApplied.length > 0) {
            printer.blankLine();
            printer.sectionHeader('Changes Applied');
            for (const fix of result.fixesApplied) {
              const symbol = fix.applied ? c.ok(getSymbols().success) : c.error(getSymbols().error);
              const status = fix.applied ? c.ok('applied') : c.error('failed');
              printer.line(`  ${symbol} ${c.dim(fix.ruleId)} ${fix.filePath} ${status}`);
              if (fix.diff) {
                printer.indent(c.muted(`diff: ${fix.diff}`), 2);
              }
              if (fix.error) {
                printer.indent(c.error(`error: ${fix.error}`), 2);
              }
            }
          }

          process.exitCode = result.exitCode;
        } catch (error) {
          printer.rawError(`${renderError(error, { verbose: options.verbose })}\n`);
          process.exitCode = 2;
        }
      },
    );
}

/** Build rule context used for fix+validate runs. */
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

/** Read package.json from project root; return empty object when absent. */
async function readPackageJson(projectRoot: string): Promise<Record<string, unknown>> {
  try {
    const packageJsonContent = await readFile(join(projectRoot, 'package.json'), 'utf-8');
    return JSON.parse(packageJsonContent) as Record<string, unknown>;
  } catch {
    return {};
  }
}

/** Backup all existing files referenced by autofix violations. */
async function backupFixableFiles(
  projectRoot: string,
  violations: Violation[],
): Promise<string | null> {
  const existingPaths = Array.from(
    new Set(
      violations
        .map((violation) => violation.filePath)
        .filter((filePath) => filePath.length > 0 && existsSync(filePath)),
    ),
  );
  if (existingPaths.length === 0) {
    return null;
  }

  return await backupFiles(existingPaths, projectRoot);
}

/** Commander helper for repeatable option collection. */
function collectValues(value: string, previous: string[]): string[] {
  return [...previous, value];
}

/** Determine whether interactive confirmation should run for mutating fix execution. */
export function shouldPromptForMutationConfirmation(options: {
  dryRun: boolean;
  yes: boolean;
  isTTY?: boolean;
}): boolean {
  if (options.dryRun || options.yes) {
    return false;
  }
  return options.isTTY ?? isInteractiveTTY();
}

/** Prompt for confirmation before applying fix mutations. */
async function confirmFixOperation(projectPath: string): Promise<boolean> {
  const answers = await inquirer.prompt<{ confirmed: boolean }>([
    {
      type: 'confirm',
      name: 'confirmed',
      message: `Apply Genesis auto-fixes to ${resolve(projectPath)}?`,
      default: false,
    },
  ]);
  return answers.confirmed;
}

/** Check whether the current terminal can support interactive prompts. */
function isInteractiveTTY(): boolean {
  return Boolean(process.stdin.isTTY) && Boolean(process.stdout.isTTY);
}
