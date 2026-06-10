import { writeFileForce } from '@genesis/engine';
import { existsSync } from 'fs';
import { join } from 'path';
import type { Rule, RuleContext, ResolvedRuleConfig, Violation, FixResult } from '@genesis/engine';
import { violation } from '../architecture/helpers.js';

const RULE_ID = 'INFRA-007';

const PRETTIER_FILES = ['.prettierrc', '.prettierrc.json', '.prettierrc.js', '.prettierrc.cjs', '.prettierrc.yml', 'prettier.config.js'];

const DEFAULT_PRETTIERRC = JSON.stringify({
  singleQuote: true,
  trailingComma: 'all',
  printWidth: 100,
  semi: true,
  tabWidth: 2,
}, null, 2) + '\n';

export const INFRA007: Rule = {
  metadata: {
    id: RULE_ID,
    name: '.prettierrc present',
    category: 'infrastructure',
    severity: 'error',
    description: 'A Prettier configuration file must be present in the project root.',
    rationale: 'Without a committed .prettierrc, every developer uses different Prettier defaults, producing noisy diffs and inconsistent code style across the codebase.',
    autoFixAvailable: true,
    appliesTo: ['service', 'production-service'],
    tags: ['prettier', 'formatting', 'infrastructure'],
    standardsSection: 'Rule 26',
    sinceVersion: '1.0',
  },
  configSchema: { type: 'object', properties: {}, additionalProperties: false },
  defaultConfig: {},

  async validate(context: RuleContext, _config: ResolvedRuleConfig): Promise<Violation[]> {
    const found = PRETTIER_FILES.some((f) => existsSync(join(context.projectRoot, f)));
    if (found) return [];

    return [
      violation(
        RULE_ID, 'error', join(context.projectRoot, '.prettierrc'),
        '.prettierrc not found.',
        'Create .prettierrc with the team standard config.',
        { autoFixAvailable: true },
      ),
    ];
  },

  async fix(context: RuleContext, _config: ResolvedRuleConfig): Promise<FixResult[]> {
    const prettierPath = join(context.projectRoot, '.prettierrc');
    await writeFileForce(prettierPath, DEFAULT_PRETTIERRC, 'utf-8');
    return [{ ruleId: RULE_ID, filePath: prettierPath, applied: true, diff: `+${DEFAULT_PRETTIERRC}` }];
  },

  explain(): string {
    return [
      `${RULE_ID}: .prettierrc must be present in the project root.`,
      '',
      'Default config written by auto-fix:',
      DEFAULT_PRETTIERRC,
    ].join('\n');
  },
};
