import type { Rule, RuleContext, ResolvedRuleConfig, Violation } from '@genesis/engine';
import { violation } from '../architecture/helpers.js';

const RULE_ID = 'FLOW-001';
const DEFAULT_PATTERNS = ['workitem/\\d+-.*', 'story/[A-Z]+-\\d+-.*'];

export const FLOW001: Rule = {
  metadata: {
    id: RULE_ID,
    name: 'Branch naming convention',
    category: 'workflow',
    severity: 'warning',
    description: 'Branch name must match workitem/{ADO-number}-* or story/{JIRA-ID}-* (configurable patterns).',
    rationale: 'Consistent branch names enable automated work item linking in ADO, enforce traceability from commit to requirement, and allow PR policies to validate work items exist before merge.',
    autoFixAvailable: false,
    appliesTo: ['service', 'production-service'],
    tags: ['workflow', 'branching', 'naming', 'ado'],
    standardsSection: 'Rule 28',
    sinceVersion: '1.0',
  },
  configSchema: {
    type: 'object',
    properties: {
      patterns: { type: 'array', description: 'Regex patterns that valid branch names must match (at least one must match).', default: DEFAULT_PATTERNS },
    },
    additionalProperties: false,
  },
  defaultConfig: { patterns: DEFAULT_PATTERNS },

  async validate(context: RuleContext, config: ResolvedRuleConfig): Promise<Violation[]> {
    const branch = context.git?.branch;
    if (!branch) return [];

    const patterns = (config.config['patterns'] as string[] | undefined) ?? DEFAULT_PATTERNS;
    const matches = patterns.some((p) => {
      try { return new RegExp(`^${p}$`).test(branch); } catch { return false; }
    });

    if (matches) return [];

    const pkgPath = `${context.projectRoot}/package.json`;
    return [violation(RULE_ID, 'warning', pkgPath,
      `Branch "${branch}" does not match any allowed naming pattern (${patterns.map((p) => `^${p}$`).join(', ')}).`,
      `Rename your branch to match workitem/{ADO-ID}-{description} or story/{JIRA-ID}-{description}.`)];
  },

  explain(): string {
    return [
      `${RULE_ID}: Branch names must match an approved naming convention.`,
      '',
      `Default patterns: ${DEFAULT_PATTERNS.map((p) => `^${p}$`).join(', ')}`,
      '',
      'Examples:',
      '  workitem/12345-add-user-endpoint',
      '  story/PROJ-678-refactor-auth',
      '',
      'Override via genesis.config.yml:',
      '  rules:',
      '    FLOW-001:',
      '      config:',
      '        patterns:',
      '          - "feature/[A-Z]+-\\\\d+.*"',
    ].join('\n');
  },
};
