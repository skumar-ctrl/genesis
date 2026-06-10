import { readFile } from 'fs/promises';
import { existsSync } from 'fs';
import { join } from 'path';
import type { Rule, RuleContext, ResolvedRuleConfig, Violation, FixResult } from '@genesis/engine';
import { violation } from '../architecture/helpers.js';

const RULE_ID = 'PROD-009';

export const PROD009: Rule = {
  metadata: {
    id: RULE_ID,
    name: 'README.md documents RTO and RPO targets',
    category: 'production',
    severity: 'warning',
    description: 'README.md must document the service\'s Recovery Time Objective (RTO) and Recovery Point Objective (RPO).',
    rationale: 'RTO and RPO are the reliability contract with the business. Without documenting them, on-call engineers have no target to recover to, and service owners cannot claim any reliability guarantee to stakeholders.',
    autoFixAvailable: true,
    appliesTo: ['production-service'],
    tags: ['production', 'reliability', 'rto', 'rpo', 'documentation'],
    standardsSection: 'Production: RTO/RPO targets',
    sinceVersion: '1.0',
  },
  configSchema: { type: 'object', properties: {}, additionalProperties: false },
  defaultConfig: {},

  async validate(context: RuleContext, _config: ResolvedRuleConfig): Promise<Violation[]> {
    const readmePath = join(context.projectRoot, 'README.md');
    if (!existsSync(readmePath)) {
      return [violation(RULE_ID, 'warning', readmePath,
        'README.md is missing. RTO and RPO targets must be documented.',
        'Create README.md and add an RTO/RPO section.',
        { autoFixAvailable: true })];
    }

    const content = await readFile(readmePath, 'utf-8');
    const hasRto = /\bRTO\b/i.test(content);
    const hasRpo = /\bRPO\b/i.test(content);

    if (hasRto && hasRpo) return [];

    const missing = [!hasRto && 'RTO', !hasRpo && 'RPO'].filter(Boolean).join(' and ');
    return [violation(RULE_ID, 'warning', readmePath,
      `README.md does not document ${missing} targets.`,
      `Add an ## RTO / RPO section to README.md with concrete time targets.`,
      { autoFixAvailable: true })];
  },

  async fix(context: RuleContext, _config: ResolvedRuleConfig): Promise<FixResult[]> {
    const { writeFile } = await import('fs/promises');
    const readmePath = join(context.projectRoot, 'README.md');

    const rtoSection = `\n## RTO / RPO\n\n| Target | Value |\n|--------|-------|\n| RTO (Recovery Time Objective) | 1 hour |\n| RPO (Recovery Point Objective) | 15 minutes |\n`;

    if (!existsSync(readmePath)) {
      await writeFile(readmePath, `# Service\n${rtoSection}`, 'utf-8');
      return [{ ruleId: RULE_ID, filePath: readmePath, applied: true, diff: 'Created README.md with RTO/RPO section' }];
    }

    const content = await readFile(readmePath, 'utf-8');
    if (/\bRTO\b/i.test(content) && /\bRPO\b/i.test(content)) return [];

    await writeFile(readmePath, content + rtoSection, 'utf-8');
    return [{ ruleId: RULE_ID, filePath: readmePath, applied: true, diff: 'Added RTO/RPO section to README.md' }];
  },

  explain(): string {
    return [
      `${RULE_ID}: README.md must document RTO and RPO targets.`,
      '',
      'Example:',
      '  ## RTO / RPO',
      '  | Target | Value |',
      '  |--------|-------|',
      '  | RTO    | 1 hour |',
      '  | RPO    | 15 minutes |',
    ].join('\n');
  },
};
