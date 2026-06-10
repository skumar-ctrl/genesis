import { Command } from 'commander';
import { readFile } from 'fs/promises';
import { fileURLToPath } from 'url';
import { dirname, join, resolve } from 'path';
import {
  FormatterRegistry,
  RuleRegistry,
  loadConfig,
  loadPlugins,
  runRules,
  type GenesisConfig,
  type RuleContext,
  type Severity,
  type ValidationResult,
} from '@genesis/engine';
import { TextFormatter } from '../output/text-formatter.js';
import { JsonFormatter } from '../output/json-formatter.js';
import { AdoFormatter } from '../output/ado-formatter.js';
import { withSpinner } from '../ui/spinner.js';
import { getPrinter } from '../ui/printer.js';
import { renderError } from '../ui/errors.js';

type FailOnSeverity = Severity | 'never';
type OutputFormat = string;
type LoadedPluginBundle = Awaited<ReturnType<typeof loadPlugins>>;

export interface ValidateProjectOptions {
  projectRoot: string;
  format?: OutputFormat;
  failOn?: FailOnSeverity;
  ruleIds: string[];
  decorateText?: boolean;
}

export interface ValidateProjectResult {
  result: ValidationResult;
  output: string;
  exitCode: 0 | 1;
}

const cliPackageRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');

/** Run validation for a project and return formatted output plus suggested exit code. */
export async function validateProject(
  options: ValidateProjectOptions,
): Promise<ValidateProjectResult> {
  const projectRoot = resolve(options.projectRoot);
  const { config } = await loadConfig(projectRoot);

  // CLI args take priority; fall back to genesis.config.yml; then hardcoded defaults
  const format = options.format ?? config.output?.format ?? 'text';
  const failOn: FailOnSeverity = options.failOn ?? config.validation?.failOn ?? 'error';

  const plugins = await loadPluginsWithFallbackRoots(projectRoot);

  const registry = new RuleRegistry();
  const selectedRules =
    options.ruleIds.length > 0
      ? plugins.rules.filter((rule) => options.ruleIds.includes(rule.metadata.id))
      : plugins.rules;
  if (selectedRules.length === 0) {
    if (options.ruleIds.length > 0) {
      throw new Error(`No rules matched the provided --rule filter(s): ${options.ruleIds.join(', ')}.`);
    }
    throw new Error(
      [
        'No Genesis rules were loaded for this project.',
        'Run `genesis config init` in the target repository or ensure @genesis/standards-core is resolvable.',
      ].join(' '),
    );
  }
  registry.registerMany(selectedRules);
  registry.setConfig(config);

  const context = await buildRuleContext(projectRoot, config);
  const result = await runRules(registry, context, config, {
    parallel: config.validation?.parallel ?? true,
  });

  const formatterRegistry = new FormatterRegistry();
  formatterRegistry.registerFormatter(new TextFormatter({ decorate: options.decorateText ?? false }));
  formatterRegistry.registerFormatter(new JsonFormatter());
  formatterRegistry.registerFormatter(new AdoFormatter());
  formatterRegistry.registerMany(plugins.formatters);

  const output = formatterRegistry.format(format, result);
  const shouldFail = hasViolationsAtOrAbove(result, failOn);

  return {
    result,
    output,
    exitCode: shouldFail ? 1 : 0,
  };
}

/** Build Commander command for `genesis validate`. */
export function buildValidateCommand(): Command {
  return new Command('validate')
    .description('Validate repository against Genesis standards rules')
    .argument('[path]', 'Project path', process.cwd())
    .option('--format <format>', 'Output format: text | json | ado')
    .option('--fail-on <severity>', 'Failure threshold: error | warning | info | never')
    .option('--rule <ruleId>', 'Run specific rule ID (repeatable)', collectValues, [])
    .option('--no-color', 'Disable colored output')
    .action(
      async (
        inputPath: string,
        options: {
          format?: OutputFormat;
          failOn?: FailOnSeverity;
          rule: string[];
          json?: boolean;
          noColor?: boolean;
          quiet?: boolean;
        },
      ) => {
        try {
          // --json flag forces JSON; --format takes priority over config;
          // config.output.format resolved inside validateProject when both are absent
          const cliFormat = options.json ? 'json' : options.format;
          const machineOutput = shouldTreatAsMachineOutput(cliFormat ?? 'text', options.noColor);
          const outcome = await withSpinner(
            'Running Genesis validation...',
            async () =>
              await validateProject({
                projectRoot: inputPath,
                format: cliFormat,
                failOn: options.failOn,
                ruleIds: options.rule,
                decorateText: (cliFormat ?? 'text') === 'text' && !machineOutput,
              }),
            {
              quiet: options.quiet,
              machineOutput,
              format: cliFormat ?? 'text',
            },
          );

          getPrinter().raw(`${outcome.output}\n`);
          process.exitCode = outcome.exitCode;
        } catch (error) {
          getPrinter().rawError(`${renderError(error)}\n`);
          process.exitCode = 2;
        }
      },
    );
}

/** Create a complete rule context object for rule execution. */
async function buildRuleContext(projectRoot: string, config: GenesisConfig): Promise<RuleContext> {
  const packageJson = await readPackageJson(projectRoot);
  const projectType = config.projectType ?? 'service';

  return {
    projectRoot,
    tsConfigPath: join(projectRoot, 'tsconfig.json'),
    packageJson,
    projectType,
    samTemplatePath: join(projectRoot, 'template.yaml'),
    openApiPath: join(projectRoot, 'docs/openapi.yaml'),
    pipelinePath: join(projectRoot, 'azure-pipelines.yml'),
    genesisConfig: config,
  };
}

/** Read package.json from target path, falling back to empty object when absent. */
async function readPackageJson(projectRoot: string): Promise<Record<string, unknown>> {
  try {
    const packageJsonContent = await readFile(join(projectRoot, 'package.json'), 'utf-8');
    return JSON.parse(packageJsonContent) as Record<string, unknown>;
  } catch {
    return {};
  }
}

/** Determine whether result should fail based on selected threshold. */
function hasViolationsAtOrAbove(result: ValidationResult, failOn: FailOnSeverity): boolean {
  if (failOn === 'never') {
    return false;
  }

  const thresholdValue = severityWeight(failOn);
  return result.violations.some((violation) => severityWeight(violation.severity) >= thresholdValue);
}

/** Convert severity to comparable numeric weight. */
function severityWeight(severity: Severity): number {
  if (severity === 'error') return 3;
  if (severity === 'warning') return 2;
  return 1;
}

/** Commander helper for repeatable option collection. */
function collectValues(value: string, previous: string[]): string[] {
  return [...previous, value];
}

async function loadPluginsWithFallbackRoots(projectRoot: string): Promise<LoadedPluginBundle> {
  const candidateRoots = dedupeRoots([projectRoot, cliPackageRoot, process.cwd()]);
  const loaded = await Promise.all(candidateRoots.map((root) => loadPlugins(root)));
  const merged = {
    rules: [] as (typeof loaded)[number]['rules'],
    formatters: [] as (typeof loaded)[number]['formatters'],
    commands: [] as (typeof loaded)[number]['commands'],
    configDefaults: [] as (typeof loaded)[number]['configDefaults'],
    warnings: [] as string[],
  };

  const seenRuleIds = new Set<string>();
  const seenFormatterNames = new Set<string>();
  const seenCommandNames = new Set<string>();

  for (const item of loaded) {
    for (const rule of item.rules) {
      if (seenRuleIds.has(rule.metadata.id)) {
        continue;
      }
      seenRuleIds.add(rule.metadata.id);
      merged.rules.push(rule);
    }
    for (const formatter of item.formatters) {
      if (seenFormatterNames.has(formatter.name)) {
        continue;
      }
      seenFormatterNames.add(formatter.name);
      merged.formatters.push(formatter);
    }
    for (const command of item.commands) {
      if (seenCommandNames.has(command.name)) {
        continue;
      }
      seenCommandNames.add(command.name);
      merged.commands.push(command);
    }
    merged.configDefaults.push(...item.configDefaults);
    merged.warnings.push(...item.warnings);
  }

  return merged;
}

function dedupeRoots(roots: string[]): string[] {
  const values = new Set<string>();
  for (const root of roots) {
    values.add(resolve(root));
  }
  return [...values];
}

/** Resolve whether validate should emit machine-safe undecorated output. */
function shouldTreatAsMachineOutput(format: string, noColorOption: boolean | undefined): boolean {
  return (
    format === 'json' ||
    format === 'ado' ||
    noColorOption === true ||
    process.env.NO_COLOR !== undefined ||
    !process.stdout.isTTY
  );
}
