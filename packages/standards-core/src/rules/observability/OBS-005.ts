import { readFile } from 'fs/promises';
import { join } from 'path';
import type { Rule, RuleContext, ResolvedRuleConfig, Violation } from '@genesis/engine';
import { violation, findTsFiles } from '../architecture/helpers.js';

const RULE_ID = 'OBS-005';
const DEFAULT_SSM_PATTERN = '/{Environment}/{ServiceName}/{param}';

// Matches SSM param name strings: Name: '/...' or SSMService.get('/...')
const SSM_PATH_RE = /(?:Name\s*:\s*|SSMService\.get\s*\(\s*)['"](\/.+?)['"]/g;

function countSegments(path: string): number {
  return path.split('/').filter(Boolean).length;
}

export const OBS005: Rule = {
  metadata: {
    id: RULE_ID,
    name: 'SSM parameter naming convention',
    category: 'observability',
    severity: 'error',
    description: `SSM parameter names must follow the /{Environment}/{ServiceName}/{param} convention.`,
    rationale: 'Consistent SSM naming enables environment-scoped deployments, cross-service discovery, and IAM path-based access policies.',
    autoFixAvailable: false,
    appliesTo: ['service', 'production-service'],
    tags: ['ssm', 'config', 'observability', 'naming'],
    standardsSection: 'Rule 21',
    sinceVersion: '1.0',
  },
  configSchema: {
    type: 'object',
    properties: {
      ssmPattern: { type: 'string', description: 'Expected SSM parameter path template, e.g. /{Environment}/{ServiceName}/{param}.' },
    },
    additionalProperties: false,
  },
  defaultConfig: { ssmPattern: DEFAULT_SSM_PATTERN },

  async validate(context: RuleContext, config: ResolvedRuleConfig): Promise<Violation[]> {
    const ssmPattern = (config.config['ssmPattern'] as string | undefined) ?? DEFAULT_SSM_PATTERN;
    const requiredSegments = ssmPattern.split('/').filter(Boolean).length;

    const srcDir = join(context.projectRoot, 'src');
    const files = await findTsFiles(srcDir);
    const violations: Violation[] = [];

    for (const file of files) {
      const content = await readFile(file, 'utf-8');
      const matches = [...content.matchAll(SSM_PATH_RE)];

      for (const match of matches) {
        const path = match[1]!;
        if (countSegments(path) < requiredSegments) {
          violations.push(
            violation(
              RULE_ID, 'error', file,
              `SSM parameter path "${path}" does not follow the convention "${ssmPattern}".`,
              `Use the format ${ssmPattern}, e.g., /prod/user-service/DbPassword.`,
            ),
          );
        }
      }
    }
    return violations;
  },

  explain(): string {
    return [
      `${RULE_ID}: SSM parameter names must follow /{Environment}/{ServiceName}/{param}.`,
      '',
      'Examples:',
      '  /prod/user-service/DbPassword',
      '  /staging/order-service/StripeApiKey',
      '',
      'This enables IAM policies like:',
      '  Resource: arn:aws:ssm:*:*:parameter/prod/user-service/*',
      '',
      `Default pattern: ${DEFAULT_SSM_PATTERN}`,
      'Override with: genesis.config.yml rules.OBS-005.ssmPattern',
    ].join('\n');
  },
};
