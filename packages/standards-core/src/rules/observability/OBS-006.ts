import { readFile } from 'fs/promises';
import { join } from 'path';
import type { Rule, RuleContext, ResolvedRuleConfig, Violation } from '@genesis/engine';
import { violation, findTsFiles } from '../architecture/helpers.js';

const RULE_ID = 'OBS-006';

export const OBS006: Rule = {
  metadata: {
    id: RULE_ID,
    name: 'SSM parameters stored individually — no JSON blobs',
    category: 'observability',
    severity: 'error',
    description: 'Each SSM parameter must hold a single scalar value. Storing JSON blobs in SSM is prohibited.',
    rationale: 'JSON blob SSM params prevent per-secret IAM policies, break automatic rotation, and make audit logs ambiguous about which secret was accessed.',
    autoFixAvailable: false,
    appliesTo: ['service', 'production-service'],
    tags: ['ssm', 'config', 'observability'],
    standardsSection: 'Rule 21',
    sinceVersion: '1.0',
  },
  configSchema: { type: 'object', properties: {}, additionalProperties: false },
  defaultConfig: {},

  async validate(context: RuleContext, _config: ResolvedRuleConfig): Promise<Violation[]> {
    const srcDir = join(context.projectRoot, 'src');
    const files = await findTsFiles(srcDir);
    const violations: Violation[] = [];

    for (const file of files) {
      const content = await readFile(file, 'utf-8');
      // Detect JSON.parse applied to SSM parameter values
      const hasSSM = content.includes('SSMService') || content.includes('GetParameterCommand') || content.includes('getParameter');
      const hasJsonParse = content.includes('JSON.parse');

      if (hasSSM && hasJsonParse) {
        violations.push(
          violation(
            RULE_ID, 'error', file,
            'JSON.parse used on SSM parameter value — SSM parameters must be stored as individual scalar values, not JSON blobs.',
            'Store each config value as a separate SSM parameter with a dedicated path.',
          ),
        );
      }
    }
    return violations;
  },

  explain(): string {
    return [
      `${RULE_ID}: Each SSM parameter must be a single scalar — no JSON blobs.`,
      '',
      'Prohibited pattern:',
      "  const config = JSON.parse(await SSMService.get('/prod/service/Config'));",
      '',
      'Required pattern (one param per value):',
      "  const dbUrl = await SSMService.get('/prod/service/DbUrl');",
      "  const apiKey = await SSMService.get('/prod/service/ApiKey');",
    ].join('\n');
  },
};
