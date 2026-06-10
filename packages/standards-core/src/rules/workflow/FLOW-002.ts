import type { Rule, RuleContext, ResolvedRuleConfig, Violation } from '@genesis/engine';
import { violation } from '../architecture/helpers.js';

const RULE_ID = 'FLOW-002';
const DEFAULT_TITLE_PATTERN = '\\[(WorkItem #\\d+|[A-Z]+-\\d+)\\]';

export const FLOW002: Rule = {
  metadata: {
    id: RULE_ID,
    name: 'PR title format',
    category: 'workflow',
    severity: 'warning',
    description: 'PR title must match [WorkItem #{number}] or [{JIRA-ID}] prefix format.',
    rationale: 'Structured PR titles ensure work items are linked in ADO and are readable in changelogs and release notes. They enable automated PR policy enforcement.',
    autoFixAvailable: false,
    appliesTo: ['service', 'production-service'],
    tags: ['workflow', 'pr', 'pull-request', 'naming'],
    standardsSection: 'Rule 30',
    sinceVersion: '1.0',
  },
  configSchema: {
    type: 'object',
    properties: {
      titlePattern: { type: 'string', description: 'Regex pattern that PR titles must match.', default: DEFAULT_TITLE_PATTERN },
    },
    additionalProperties: false,
  },
  defaultConfig: { titlePattern: DEFAULT_TITLE_PATTERN },

  async validate(context: RuleContext, config: ResolvedRuleConfig): Promise<Violation[]> {
    const prTitle = context.git?.prTitle;
    if (!prTitle) return [];

    const pattern = (config.config['titlePattern'] as string | undefined) ?? DEFAULT_TITLE_PATTERN;
    let matches = false;
    try { matches = new RegExp(pattern).test(prTitle); } catch { return []; }

    if (matches) return [];

    const pkgPath = `${context.projectRoot}/package.json`;
    return [violation(RULE_ID, 'warning', pkgPath,
      `PR title "${prTitle}" does not match required pattern /${pattern}/.`,
      'Prefix your PR title with [WorkItem #12345] or [PROJ-678].')];
  },

  explain(): string {
    return [
      `${RULE_ID}: PR titles must reference a work item.`,
      '',
      `Default pattern: /${DEFAULT_TITLE_PATTERN}/`,
      '',
      'Examples:',
      '  [WorkItem #12345] Add user creation endpoint',
      '  [PROJ-678] Refactor authentication middleware',
      '',
      'Override via genesis.config.yml:',
      '  rules:',
      '    FLOW-002:',
      '      config:',
      '        titlePattern: "\\\\[#\\\\d+\\\\]"',
    ].join('\n');
  },
};
