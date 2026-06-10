import { readFile } from 'fs/promises';
import { existsSync } from 'fs';
import { join } from 'path';
import type { Rule, RuleContext, ResolvedRuleConfig, Violation, FixResult } from '@genesis/engine';
import { violation, findTsFiles } from '../architecture/helpers.js';

const RULE_ID = 'PROD-002';

export const PROD002: Rule = {
  metadata: {
    id: RULE_ID,
    name: 'GET /metrics endpoint present in Prometheus format',
    category: 'production',
    severity: 'error',
    description: 'A GET /metrics endpoint must be present and return Prometheus text format metrics.',
    rationale: 'The /metrics endpoint is the contract between the service and the platform monitoring stack. Without it, the service is invisible to Prometheus scraping, alerting rules, and SLA dashboards.',
    autoFixAvailable: true,
    appliesTo: ['production-service'],
    tags: ['production', 'metrics', 'prometheus', 'monitoring'],
    standardsSection: 'Production: Metrics endpoint',
    sinceVersion: '1.0',
  },
  configSchema: { type: 'object', properties: {}, additionalProperties: false },
  defaultConfig: {},

  async validate(context: RuleContext, _config: ResolvedRuleConfig): Promise<Violation[]> {
    const srcDir = join(context.projectRoot, 'src');
    const files = await findTsFiles(srcDir);

    for (const file of files) {
      const content = await readFile(file, 'utf-8');
      if (content.includes('/metrics') && content.includes('GET')) return [];
      if (content.includes("'/metrics'") || content.includes('"/metrics"')) return [];
    }

    const openApiPath = context.openApiPath ?? join(context.projectRoot, 'docs/openapi.yaml');
    if (existsSync(openApiPath)) {
      const content = await readFile(openApiPath, 'utf-8');
      if (content.includes('/metrics')) return [];
    }

    const pkgPath = join(context.projectRoot, 'package.json');
    return [violation(RULE_ID, 'error', pkgPath,
      'No GET /metrics endpoint found. Production services must expose Prometheus metrics.',
      'Add a GET /metrics handler that returns metrics in Prometheus text format.',
      { autoFixAvailable: true })];
  },

  async fix(context: RuleContext, _config: ResolvedRuleConfig): Promise<FixResult[]> {
    const { mkdir, writeFile } = await import('fs/promises');
    const handlersDir = join(context.projectRoot, 'src', 'handlers');
    await mkdir(handlersDir, { recursive: true });
    const metricsPath = join(handlersDir, 'metrics.ts');
    if (existsSync(metricsPath)) return [];

    const content = `import type { APIGatewayProxyHandler } from 'aws-lambda';

/** Returns Prometheus text format metrics for the service. */
export const handler: APIGatewayProxyHandler = async (_event) => {
  const lines = [
    '# HELP http_requests_total Total HTTP requests',
    '# TYPE http_requests_total counter',
    'http_requests_total 0',
  ];
  return {
    statusCode: 200,
    headers: { 'Content-Type': 'text/plain; version=0.0.4' },
    body: lines.join('\\n') + '\\n',
  };
};
`;
    await writeFile(metricsPath, content, 'utf-8');
    return [{ ruleId: RULE_ID, filePath: metricsPath, applied: true, diff: 'Created src/handlers/metrics.ts stub' }];
  },

  explain(): string {
    return [
      `${RULE_ID}: A GET /metrics endpoint returning Prometheus text format is required.`,
      '',
      'The endpoint must:',
      '  - respond to GET /metrics',
      '  - return Content-Type: text/plain; version=0.0.4',
      '  - include at minimum http_requests_total counter',
    ].join('\n');
  },
};
