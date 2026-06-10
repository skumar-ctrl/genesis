import type { Rule, RuleContext, ResolvedRuleConfig, Violation } from '@genesis/engine';
import { violation } from '../architecture/helpers.js';

const RULE_ID = 'FLOW-003';
const WORK_ITEM_RE = /(?:Fixes|Refs|Closes|Resolves)\s+#\d+|[A-Z]+-\d+/i;

export const FLOW003: Rule = {
  metadata: {
    id: RULE_ID,
    name: 'Commit messages reference work item',
    category: 'workflow',
    severity: 'warning',
    description: 'Recent commit messages must reference a work item (Fixes #N, Refs #N, or JIRA-KEY).',
    rationale: 'Work item references in commits enable automatic ADO/Jira status transitions, full audit trails from requirement to production, and automated release notes generation.',
    autoFixAvailable: false,
    appliesTo: ['service', 'production-service'],
    tags: ['workflow', 'commits', 'traceability'],
    standardsSection: 'Rule 30',
    sinceVersion: '1.0',
  },
  configSchema: { type: 'object', properties: {}, additionalProperties: false },
  defaultConfig: {},

  async validate(context: RuleContext, _config: ResolvedRuleConfig): Promise<Violation[]> {
    const messages = context.git?.recentCommitMessages;
    if (!messages || messages.length === 0) return [];

    const unlinked = messages.filter((msg) => !WORK_ITEM_RE.test(msg));
    if (unlinked.length === 0) return [];

    const pkgPath = `${context.projectRoot}/package.json`;
    return [violation(RULE_ID, 'warning', pkgPath,
      `${unlinked.length} commit(s) do not reference a work item: ${unlinked.map((m) => `"${m.slice(0, 60)}"`).join('; ')}.`,
      'Include "Fixes #12345", "Refs #12345", or a Jira key like "PROJ-678" in each commit message.')];
  },

  explain(): string {
    return [
      `${RULE_ID}: Commit messages must reference a work item.`,
      '',
      'Accepted formats:',
      '  Fixes #12345 — closes the ADO work item on merge',
      '  Refs #12345  — links without closing',
      '  PROJ-678     — Jira issue key anywhere in message',
      '',
      'Example:',
      '  Add user creation endpoint',
      '  ',
      '  Implements the POST /users handler with ULID generation.',
      '  Fixes #12345',
    ].join('\n');
  },
};
