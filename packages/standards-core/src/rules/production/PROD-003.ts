import { readFile } from 'fs/promises';
import { join } from 'path';
import type { Rule, RuleContext, ResolvedRuleConfig, Violation } from '@genesis/engine';
import { violation, findTsFiles } from '../architecture/helpers.js';

const RULE_ID = 'PROD-003';

const DOWNSTREAM_PATTERNS = [
  /DynamoDB|dynamo/i,
  /SQSClient|sendMessage/i,
  /SSMService|GetParameter/i,
  /RESTClient|fetch|axios/i,
  /await.*client/i,
];

export const PROD003: Rule = {
  metadata: {
    id: RULE_ID,
    name: 'Enhanced /health checks downstream dependency availability',
    category: 'production',
    severity: 'error',
    description: 'The /health endpoint must check downstream dependency availability, not just return a static status.',
    rationale: 'A shallow health check that always returns 200 cannot detect when a downstream database or API is unreachable. Load balancers and orchestrators use /health to remove unhealthy instances — a static response defeats this.',
    autoFixAvailable: false,
    appliesTo: ['production-service'],
    tags: ['production', 'health', 'monitoring', 'downstream'],
    standardsSection: 'Production: Enhanced health checks',
    sinceVersion: '1.0',
  },
  configSchema: { type: 'object', properties: {}, additionalProperties: false },
  defaultConfig: {},

  async validate(context: RuleContext, _config: ResolvedRuleConfig): Promise<Violation[]> {
    const srcDir = join(context.projectRoot, 'src');
    const files = await findTsFiles(srcDir);

    const healthFiles = files.filter((f) => f.toLowerCase().includes('health'));
    if (healthFiles.length === 0) return [];

    const violations: Violation[] = [];
    for (const file of healthFiles) {
      const content = await readFile(file, 'utf-8');
      const hasDownstreamCheck = DOWNSTREAM_PATTERNS.some((p) => p.test(content));
      if (!hasDownstreamCheck) {
        violations.push(violation(RULE_ID, 'error', file,
          'Health handler looks like it does not check any downstream dependencies.',
          'Add DynamoDB, SQS, or SSM checks to confirm downstream availability before returning healthy.'));
      }
    }
    return violations;
  },

  explain(): string {
    return [
      `${RULE_ID}: The /health endpoint must verify downstream dependencies are reachable.`,
      '',
      'Example enhanced health check:',
      '  const dbStatus = await checkDynamoDb();',
      '  const ssmStatus = await checkSsm();',
      '  return { status: dbStatus && ssmStatus ? "ok" : "degraded", checks: { db: dbStatus, ssm: ssmStatus } };',
      '',
      'Note: this is a heuristic check — files containing "health" in their name are inspected.',
    ].join('\n');
  },
};
