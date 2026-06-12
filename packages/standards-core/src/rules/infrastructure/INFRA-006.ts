import { readFile } from 'fs/promises';
import { writeFileForce } from '@genesis/engine';
import { existsSync } from 'fs';
import { join } from 'path';
import type { Rule, RuleContext, ResolvedRuleConfig, Violation, FixResult } from '@genesis/engine';
import { violation } from '../architecture/helpers.js';

const RULE_ID = 'INFRA-006';

const DEFAULT_REQUIRED_RULES = [
  '@typescript-eslint/no-explicit-any',
  'no-console',
  '@typescript-eslint/explicit-function-return-type',
  'eqeqeq',
  'no-shadow',
];

const DEFAULT_REQUIRED_CONFIG_FILE = '.eslintrc.cjs';

const ESLINT_FILES = ['.eslintrc.cjs', '.eslintrc.js', '.eslintrc.json', '.eslintrc.yml', 'eslint.config.js', 'eslint.config.mjs'];

function findEslintFile(projectRoot: string): string | null {
  for (const name of ESLINT_FILES) {
    const p = join(projectRoot, name);
    if (existsSync(p)) return p;
  }
  return null;
}

export const INFRA006: Rule = {
  metadata: {
    id: RULE_ID,
    name: 'ESLint config with required rules',
    category: 'infrastructure',
    severity: 'error',
    description: 'An ESLint config must be present and include all required rules.',
    rationale: 'ESLint enforces the no-explicit-any, no-console, and other rules that the standards document mandates. Without a locked ESLint config, violations accumulate silently.',
    autoFixAvailable: true,
    appliesTo: ['service', 'production-service'],
    tags: ['eslint', 'infrastructure', 'typescript'],
    standardsSection: 'Rule 26',
    sinceVersion: '1.0',
  },
  configSchema: {
    type: 'object',
    properties: {
      requiredRules: { type: 'array', description: 'List of required ESLint rule names.' },
      requiredConfigFile: {
        type: 'string',
        description: 'Required ESLint config filename that must exist.',
        default: DEFAULT_REQUIRED_CONFIG_FILE,
      },
    },
    additionalProperties: false,
  },
  defaultConfig: { requiredRules: DEFAULT_REQUIRED_RULES, requiredConfigFile: DEFAULT_REQUIRED_CONFIG_FILE },

  async validate(context: RuleContext, config: ResolvedRuleConfig): Promise<Violation[]> {
    const requiredRules = (config.config['requiredRules'] as string[] | undefined) ?? DEFAULT_REQUIRED_RULES;
    const requiredConfigFile = (config.config['requiredConfigFile'] as string | undefined) ?? DEFAULT_REQUIRED_CONFIG_FILE;
    const hasExplicitRequiredConfigFile = typeof config.config['requiredConfigFile'] === 'string';
    const requiredConfigPath = join(context.projectRoot, requiredConfigFile);
    const hasRequiredConfigFile = existsSync(requiredConfigPath);
    const eslintPath = hasRequiredConfigFile ? requiredConfigPath : findEslintFile(context.projectRoot);
    const violations: Violation[] = [];
    if (!hasRequiredConfigFile && hasExplicitRequiredConfigFile) {
      violations.push(
        violation(
          RULE_ID,
          'error',
          requiredConfigPath,
          `Required ESLint config file "${requiredConfigFile}" is missing.`,
          `Create ${requiredConfigFile} and align it with the standards-required ESLint rules.`,
          { autoFixAvailable: true },
        ),
      );
    }

    if (!eslintPath) {
      violations.push(
        violation(
          RULE_ID,
          'error',
          requiredConfigPath,
          `No ESLint config was found. Expected ${requiredConfigFile} or another supported ESLint config file.`,
          `Create ${requiredConfigFile} and align it with the standards-required ESLint rules.`,
          { autoFixAvailable: true },
        ),
      );
      return violations;
    }
    const ruleTargetPath = hasRequiredConfigFile ? requiredConfigPath : eslintPath;

    const content = await readFile(eslintPath, 'utf-8');

    for (const rule of requiredRules) {
      if (!content.includes(rule)) {
        violations.push(
          violation(
            RULE_ID, 'error', eslintPath,
            `ESLint config is missing required rule: "${rule}".`,
            `Add "${rule}": "error" to the rules section of ${ruleTargetPath}.`,
            { autoFixAvailable: true },
          ),
        );
      }

      if (isRuleDowngradedToWarning(content, rule)) {
        violations.push(
          violation(
            RULE_ID,
            'error',
            eslintPath,
            `ESLint rule "${rule}" is downgraded to warning in source configuration.`,
            `Set "${rule}" to "error" in source overrides to maintain standards-level lint strictness.`,
            { autoFixAvailable: false },
          ),
        );
      }
    }
    return violations;
  },

  async fix(context: RuleContext, config: ResolvedRuleConfig): Promise<FixResult[]> {
    const requiredRules = (config.config['requiredRules'] as string[] | undefined) ?? DEFAULT_REQUIRED_RULES;
    const requiredConfigFile = (config.config['requiredConfigFile'] as string | undefined) ?? DEFAULT_REQUIRED_CONFIG_FILE;
    const eslintPath = join(context.projectRoot, requiredConfigFile);

    const rulesObj = Object.fromEntries(requiredRules.map((r) => [r, 'error']));
    const eslintContent = `module.exports = {
  parser: '@typescript-eslint/parser',
  plugins: ['@typescript-eslint'],
  extends: ['eslint:recommended', 'plugin:@typescript-eslint/recommended'],
  rules: ${JSON.stringify(rulesObj, null, 4).replace(/"/g, "'")},
};\n`;

    await writeFileForce(eslintPath, eslintContent, 'utf-8');
    return [{ ruleId: RULE_ID, filePath: eslintPath, applied: true, diff: `Created ${requiredConfigFile} with rules: ${requiredRules.join(', ')}` }];
  },

  explain(): string {
    return [
      `${RULE_ID}: ESLint config must be present with all required rules.`,
      '',
      `Default required rules: ${DEFAULT_REQUIRED_RULES.join(', ')}`,
      '',
      'Override via genesis.config.yml:',
      '  rules:',
      '    INFRA-006:',
      '      requiredRules: ["@typescript-eslint/no-explicit-any", "no-console", "myTeamRule"]',
    ].join('\n');
  },
};

function isRuleDowngradedToWarning(eslintConfigText: string, ruleName: string): boolean {
  const escapedRule = escapeRegex(ruleName);
  const warnPattern = new RegExp(`(?:['"]${escapedRule}['"]|${escapedRule})\\s*:\\s*(?:['"]warn['"]|1\\b|\\[\\s*['"]warn['"])`, 'm');
  return warnPattern.test(eslintConfigText);
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
