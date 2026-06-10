import { Command } from 'commander';
import inquirer from 'inquirer';
import { resolve } from 'path';
import { loadPlugins, type Rule } from '@genesis/engine';
import { renderError, toCliError } from '../ui/errors.js';
import { getPrinter } from '../ui/printer.js';
import { renderTable } from '../ui/table.js';

const MIN_TRIGRAM_SIMILARITY = 0.1;

export interface SearchRulesOptions {
  projectRoot: string;
  query?: string;
  tag?: string;
  format?: 'text' | 'json';
}

export interface SearchRulePayload {
  id: string;
  name: string;
  category: string;
  severity: string;
  tags: string[];
}

export interface SearchRulesPayload {
  query: string | null;
  tag: string | null;
  count: number;
  rules: SearchRulePayload[];
}

export interface SearchRulesResult {
  rules: Rule[];
  output: string;
  payload: SearchRulesPayload;
}

/** Search rules by fuzzy query and optional tag, returning ranked matches. */
export async function searchRules(options: SearchRulesOptions): Promise<SearchRulesResult> {
  const rules = await loadRules(options.projectRoot);
  const filteredByTag = filterByTag(rules, options.tag);
  const rankedRules = rankRules(filteredByTag, options.query);

  const payload: SearchRulesPayload = {
    query: options.query ?? null,
    tag: options.tag ?? null,
    count: rankedRules.length,
    rules: rankedRules.map((rule) => ({
      id: rule.metadata.id,
      name: rule.metadata.name,
      category: rule.metadata.category,
      severity: rule.metadata.severity,
      tags: rule.metadata.tags,
    })),
  };

  const output = options.format === 'json'
    ? JSON.stringify(payload, null, 2)
    : renderSearchText(payload);

  return {
    rules: rankedRules,
    output,
    payload,
  };
}

/** Build Commander command for `genesis search`. */
export function buildSearchCommand(): Command {
  return new Command('search')
    .description('Search Genesis rules by description, rationale, tags, and standards section')
    .argument('[query]', 'Query text (for example "structured logging")')
    .option('--tag <tag>', 'Filter results by tag')
    .option('--path <path>', 'Project path used to load rules', process.cwd())
    .option('--json', 'Output structured JSON', false)
    .action(
      async (
        query: string | undefined,
        options: { tag?: string; path: string; json?: boolean; verbose?: boolean },
      ) => {
        const printer = getPrinter();
        try {
          const resolvedQuery = await resolveQuery(query);
          const result = await searchRules({
            projectRoot: options.path,
            query: resolvedQuery,
            tag: options.tag,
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

/** Determine whether search should prompt for query input interactively. */
export function shouldPromptForInteractiveSearchQuery(options: {
  query: string | undefined;
  isTTY?: boolean;
}): boolean {
  if (options.query) {
    return false;
  }
  return options.isTTY ?? isInteractiveTTY();
}

/** Resolve search query from argument or interactive prompt when running in a TTY. */
async function resolveQuery(inputQuery: string | undefined): Promise<string | undefined> {
  if (!shouldPromptForInteractiveSearchQuery({ query: inputQuery })) {
    return inputQuery;
  }

  const answer = await inquirer.prompt<{ query: string }>([
    {
      type: 'input',
      name: 'query',
      message: 'Search Genesis rules:',
    },
  ]);

  const normalized = answer.query.trim();
  return normalized.length === 0 ? undefined : normalized;
}

/** Render search output in text mode as a table with context summary. */
function renderSearchText(payload: SearchRulesPayload): string {
  if (payload.rules.length === 0) {
    return [
      'No matching rules found.',
      'Hint: Try a broader term or remove --tag.',
    ].join('\n');
  }

  const summary = `Found ${payload.count} rule(s)${
    payload.query ? ` for "${payload.query}"` : ''
  }${payload.tag ? ` with tag "${payload.tag}"` : ''}.`;
  const table = renderTable({
    head: ['Rule ID', 'Name', 'Category', 'Severity', 'Tags'],
    rows: payload.rules.map((rule) => [
      rule.id,
      rule.name,
      rule.category,
      rule.severity,
      rule.tags.join(', '),
    ]),
  });

  return [summary, table].join('\n');
}

/** Filter rules by tag when one is provided. */
function filterByTag(rules: Rule[], tag: string | undefined): Rule[] {
  if (!tag) {
    return rules;
  }

  const normalizedTag = normalize(tag);
  return rules.filter((rule) =>
    rule.metadata.tags.some((ruleTag) => normalize(ruleTag) === normalizedTag),
  );
}

/** Rank rules using substring and trigram matching across searchable metadata text. */
function rankRules(rules: Rule[], query: string | undefined): Rule[] {
  const normalizedQuery = normalize(query ?? '');
  if (normalizedQuery.length === 0) {
    return [...rules].sort((left, right) => left.metadata.id.localeCompare(right.metadata.id));
  }

  return rules
    .map((rule) => ({ rule, score: scoreRule(rule, normalizedQuery) }))
    .filter((entry) => entry.score > 0)
    .sort((left, right) => {
      if (left.score !== right.score) {
        return right.score - left.score;
      }
      return left.rule.metadata.id.localeCompare(right.rule.metadata.id);
    })
    .map((entry) => entry.rule);
}

/** Compute weighted fuzzy score for a rule against the normalized query. */
function scoreRule(rule: Rule, normalizedQuery: string): number {
  const haystack = normalize([
    rule.metadata.description,
    rule.metadata.rationale,
    rule.metadata.standardsSection,
    rule.metadata.tags.join(' '),
  ].join(' '));

  if (haystack.includes(normalizedQuery)) {
    return 2;
  }

  const similarity = trigramSimilarity(haystack, normalizedQuery);
  if (similarity < MIN_TRIGRAM_SIMILARITY) {
    return 0;
  }

  return similarity;
}

/** Normalize text for fuzzy matching. */
function normalize(input: string): string {
  return input.trim().toLowerCase().replace(/\s+/g, ' ');
}

/** Compute trigram similarity between two strings using Jaccard index. */
function trigramSimilarity(left: string, right: string): number {
  const leftTrigrams = buildTrigrams(left);
  const rightTrigrams = buildTrigrams(right);
  if (leftTrigrams.size === 0 || rightTrigrams.size === 0) {
    return 0;
  }

  let intersection = 0;
  for (const trigram of leftTrigrams) {
    if (rightTrigrams.has(trigram)) {
      intersection += 1;
    }
  }

  const unionSize = leftTrigrams.size + rightTrigrams.size - intersection;
  if (unionSize === 0) {
    return 0;
  }

  return intersection / unionSize;
}

/** Build trigram set for an input string. */
function buildTrigrams(input: string): Set<string> {
  const value = normalize(input);
  if (value.length < 3) {
    return value.length === 0 ? new Set<string>() : new Set<string>([value]);
  }

  const trigrams = new Set<string>();
  for (let index = 0; index <= value.length - 3; index += 1) {
    trigrams.add(value.slice(index, index + 3));
  }
  return trigrams;
}

/** Check whether terminal supports interactive prompts. */
function isInteractiveTTY(): boolean {
  return Boolean(process.stdin.isTTY) && Boolean(process.stdout.isTTY);
}