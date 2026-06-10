import { join } from 'path';
import type { Rule, RuleContext, ResolvedRuleConfig, Violation } from '@genesis/engine';
import { readSamTemplate, violation } from './helpers.js';

const RULE_ID = 'ARCH-007';

export const ARCH007: Rule = {
  metadata: {
    id: RULE_ID,
    name: 'One Lambda per bounded context',
    category: 'architecture',
    severity: 'warning',
    description:
      'A service should declare exactly one AWS::Serverless::Function per bounded context.',
    rationale:
      'Multiple Lambdas in one SAM template may indicate splitting a bounded context across functions, violating domain boundaries.',
    autoFixAvailable: false,
    appliesTo: ['service', 'production-service'],
    tags: ['architecture', 'lambda', 'sam'],
    standardsSection: 'ARCH Rule 4',
    sinceVersion: '1.0',
  },
  configSchema: { type: 'object', properties: {}, additionalProperties: false },
  defaultConfig: {},

  async validate(context: RuleContext, _config: ResolvedRuleConfig): Promise<Violation[]> {
    const templatePath = context.samTemplatePath ?? join(context.projectRoot, 'template.yaml');
    const template = await readSamTemplate(context.projectRoot, context.samTemplatePath);
    if (!template) return [];

    const functions = Object.entries(template.Resources ?? {}).filter(
      ([, r]) => r.Type === 'AWS::Serverless::Function',
    );

    if (functions.length <= 1) return [];

    const names = functions.map(([k]) => k).join(', ');
    return [
      violation(
        RULE_ID,
        'warning',
        templatePath,
        `template.yaml declares ${functions.length} Lambda functions (${names}). Each bounded context should have at most one Lambda.`,
        'Consider whether these functions represent separate bounded contexts that should be in separate repositories.',
      ),
    ];
  },

  explain(): string {
    return [
      `${RULE_ID}: One Lambda per bounded context.`,
      '',
      'Each SAM template should declare at most one AWS::Serverless::Function.',
      'Multiple functions may indicate that distinct bounded contexts are mixed in',
      'one repository, which makes each harder to deploy and evolve independently.',
      '',
      'This is a warning (heuristic) — some patterns like a dedicated warmup Lambda',
      'are acceptable; use genesis.config.yml to disable for those cases.',
    ].join('\n');
  },
};
