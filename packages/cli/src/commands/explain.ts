import { Command } from 'commander';
import inquirer from 'inquirer';
import { resolve } from 'path';
import { loadPlugins, type Rule } from '@genesis/engine';
import { renderBox } from '../ui/box.js';
import { CliError, renderError, toCliError } from '../ui/errors.js';
import { getPrinter } from '../ui/printer.js';
import { suggestClosest } from '../ui/suggest.js';
import { c } from '../ui/theme.js';

const STANDARDS_SECTION_TITLES: Record<string, string> = {
  'Rule 10': 'Rule 10 — Jest Test Harness',
  'Rule 23': 'Rule 23 — Structured Logging via ChassisLibs',
};

export interface ExplainRuleOptions {
  projectRoot: string;
  ruleId?: string;
  format?: 'text' | 'json';
}

export interface ExplainRulePayload {
  ruleId: string;
  name: string;
  category: string;
  severity: string;
  standardsSection: string;
  autoFixAvailable: boolean;
  tags: string[];
  appliesTo: string[];
  configSchema: Record<string, unknown>;
  defaultConfig: Record<string, unknown>;
  description: string;
  rationale: string;
  fixGuidance: string;
  explanation: string;
}

export interface ExplainRuleResult {
  rule: Rule;
  output: string;
  payload: ExplainRulePayload;
}

/** Load a single rule and render detailed documentation output for CLI users. */
export async function explainRule(options: ExplainRuleOptions): Promise<ExplainRuleResult> {
  const rules = await loadRules(options.projectRoot);
  const resolvedRuleId = await resolveRuleId(options.ruleId, rules);
  const normalizedRuleId = resolvedRuleId.toUpperCase();
  const rule = rules.find((entry) => entry.metadata.id.toUpperCase() === normalizedRuleId);
  if (!rule) {
    const suggestion = suggestClosest(normalizedRuleId, rules.map((entry) => entry.metadata.id));
    if (suggestion) {
      throw new CliError(`Rule not found: ${resolvedRuleId}`, {
        hint: `Did you mean ${suggestion}?`,
      });
    }
    throw new CliError(`Rule not found: ${resolvedRuleId}`, {
      hint: 'Try `genesis search <keyword>` to find matching rules.',
    });
  }

  const payload = buildExplainPayload(rule);
  const output = options.format === 'json'
    ? JSON.stringify(payload, null, 2)
    : renderExplainText(payload);

  return { rule, output, payload };
}

/** Build Commander command for `genesis explain`. */
export function buildExplainCommand(): Command {
  return new Command('explain')
    .description('Explain a Genesis rule in detail')
    .argument('[ruleId]', 'Rule ID (for example OBS-001)')
    .option('--path <path>', 'Project path used to load rules', process.cwd())
    .option('--json', 'Output structured JSON', false)
    .action(
      async (
        ruleId: string | undefined,
        options: { path: string; json?: boolean; verbose?: boolean },
      ) => {
        const printer = getPrinter();
        try {
          const result = await explainRule({
            projectRoot: options.path,
            ruleId,
            format: options.json ? 'json' : 'text',
          });
          printer.raw(`${result.output}\n`);
          process.exitCode = 0;
        } catch (error) {
          const cliError = toCliError(error);
          printer.rawError(`${renderError(cliError, { verbose: options.verbose })}\n`);
          process.exitCode = cliError.exitCode;
        }
      },
    );
}

/** Load all available rules with fallback to cwd for fixture-based calls. */
async function loadRules(projectRoot: string): Promise<Rule[]> {
  const normalizedProjectRoot = resolve(projectRoot);
  let plugins = await loadPlugins(normalizedProjectRoot);
  if (plugins.rules.length === 0 && normalizedProjectRoot !== process.cwd()) {
    plugins = await loadPlugins(process.cwd());
  }
  return plugins.rules;
}

/** Expand short standards-section labels to canonical names when known. */
function resolveStandardsSection(standardsSection: string): string {
  return STANDARDS_SECTION_TITLES[standardsSection] ?? standardsSection;
}

/** Build a concise example fix sentence for explain output. */
function buildExampleFix(rule: Rule): string {
  if (rule.metadata.autoFixAvailable) {
    return `Run genesis fix --rule ${rule.metadata.id} or follow the rule explanation.`;
  }
  return `Follow the explanation guidance for ${rule.metadata.id}.`;
}

/** Render config schema with compact {} for schema objects that declare no properties. */
function formatConfigSchema(rule: Rule): string {
  const schema = rule.configSchema;
  if (!schema) {
    return '{}';
  }

  const hasProperties = Object.keys(schema.properties).length > 0;
  const hasRequired = Boolean(schema.required && schema.required.length > 0);
  if (!hasProperties && !hasRequired) {
    return '{}';
  }

  return JSON.stringify(schema, null, 2);
}

/** Determine whether explain should prompt for interactive rule selection. */
export function shouldPromptForInteractiveRuleSelection(options: {
  ruleId: string | undefined;
  isTTY?: boolean;
}): boolean {
  if (options.ruleId) {
    return false;
  }
  return options.isTTY ?? isInteractiveTTY();
}

/** Resolve rule ID argument from direct input or interactive prompt. */
async function resolveRuleId(inputRuleId: string | undefined, rules: Rule[]): Promise<string> {
  if (!shouldPromptForInteractiveRuleSelection({ ruleId: inputRuleId })) {
    if (inputRuleId) {
      return inputRuleId;
    }
    throw new CliError('Rule ID is required in non-interactive mode.', {
      hint: 'Provide a rule ID, for example `genesis explain ARCH-001`.',
    });
  }

  const queryAnswer = await inquirer.prompt<{ query: string }>([
    {
      type: 'input',
      name: 'query',
      message: 'Search rule IDs or names:',
    },
  ]);

  const rankedRules = rankRulesForPrompt(rules, queryAnswer.query);
  if (rankedRules.length === 0) {
    throw new CliError(`No rules matched "${queryAnswer.query}".`, {
      hint: 'Try a broader search term.',
    });
  }

  const ruleSelection = await inquirer.prompt<{ ruleId: string }>([
    {
      type: 'select',
      name: 'ruleId',
      message: 'Select a rule to explain:',
      choices: rankedRules.slice(0, 50).map((rule) => ({
        name: `${rule.metadata.id} — ${rule.metadata.name}`,
        value: rule.metadata.id,
      })),
      pageSize: 12,
    },
  ]);

  return ruleSelection.ruleId;
}

/** Rank explain prompt candidates by simple text match on key metadata fields. */
function rankRulesForPrompt(rules: Rule[], query: string): Rule[] {
  const normalizedQuery = query.trim().toLowerCase();
  const sortedRules = [...rules].sort((left, right) => left.metadata.id.localeCompare(right.metadata.id));
  if (normalizedQuery.length === 0) {
    return sortedRules;
  }

  return sortedRules.filter((rule) =>
    [
      rule.metadata.id,
      rule.metadata.name,
      rule.metadata.description,
      rule.metadata.tags.join(' '),
    ]
      .join(' ')
      .toLowerCase()
      .includes(normalizedQuery),
  );
}

/** Build normalized explain payload used for text and JSON rendering paths. */
function buildExplainPayload(rule: Rule): ExplainRulePayload {
  return {
    ruleId: rule.metadata.id,
    name: rule.metadata.name,
    category: rule.metadata.category,
    severity: rule.metadata.severity,
    standardsSection: resolveStandardsSection(rule.metadata.standardsSection),
    autoFixAvailable: rule.metadata.autoFixAvailable,
    tags: rule.metadata.tags,
    appliesTo: rule.metadata.appliesTo,
    configSchema: JSON.parse(formatConfigSchema(rule)) as Record<string, unknown>,
    defaultConfig: (rule.defaultConfig ?? {}) as Record<string, unknown>,
    description: rule.metadata.description,
    rationale: rule.metadata.rationale,
    fixGuidance: buildExampleFix(rule),
    explanation: rule.explain(),
  };
}

/** Render sectioned explain output for terminal text mode. */
function renderExplainText(payload: ExplainRulePayload): string {
  const header = renderBox({
    title: `${payload.ruleId} — ${payload.name}`,
    lines: [
      `Severity: ${payload.severity}`,
      `Category: ${payload.category}`,
      `Standards: ${payload.standardsSection}`,
      `Auto-fix: ${payload.autoFixAvailable ? 'yes' : 'no'}`,
      `Applies to: ${payload.appliesTo.join(', ')}`,
      `Tags: ${payload.tags.length > 0 ? payload.tags.join(', ') : 'none'}`,
    ],
  });

  const sections = [
    `${c.bold('Description')}\n${payload.description}`,
    `${c.bold('Rationale')}\n${payload.rationale}`,
    `${c.bold('Config schema')}\n${JSON.stringify(payload.configSchema, null, 2)}`,
    `${c.bold('Default config')}\n${JSON.stringify(payload.defaultConfig, null, 2)}`,
    `${c.bold('Fix guidance')}\n${payload.fixGuidance}`,
    `${c.bold('Explanation')}\n${payload.explanation}`,
  ];

  return [header, ...sections].join('\n\n');
}

/** Check whether terminal supports interactive prompts. */
function isInteractiveTTY(): boolean {
  return Boolean(process.stdin.isTTY) && Boolean(process.stdout.isTTY);
}