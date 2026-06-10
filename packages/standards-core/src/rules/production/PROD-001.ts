import { readFile } from 'fs/promises';
import { join } from 'path';
import type { Rule, RuleContext, ResolvedRuleConfig, Violation } from '@genesis/engine';
import { violation, findTsFiles } from '../architecture/helpers.js';

const RULE_ID = 'PROD-001';
const DEFAULT_HEADER = 'X-Correlation-ID';

export const PROD001: Rule = {
  metadata: {
    id: RULE_ID,
    name: 'X-Correlation-ID header propagated',
    category: 'production',
    severity: 'error',
    description: 'The X-Correlation-ID header must be extracted from incoming requests and forwarded to all outbound calls.',
    rationale: 'Without correlation ID propagation, distributed traces cannot be stitched together across service boundaries. Every request is an island in CloudWatch and X-Ray, making production incidents impossible to diagnose.',
    autoFixAvailable: false,
    appliesTo: ['production-service'],
    tags: ['production', 'observability', 'correlation', 'tracing'],
    standardsSection: 'Production: Correlation IDs',
    sinceVersion: '1.0',
  },
  configSchema: {
    type: 'object',
    properties: {
      headerName: { type: 'string', description: 'The correlation ID header name to look for.', default: DEFAULT_HEADER },
    },
    additionalProperties: false,
  },
  defaultConfig: { headerName: DEFAULT_HEADER },

  async validate(context: RuleContext, config: ResolvedRuleConfig): Promise<Violation[]> {
    const headerName = (config.config['headerName'] as string | undefined) ?? DEFAULT_HEADER;
    const srcDir = join(context.projectRoot, 'src');
    const files = await findTsFiles(srcDir);

    for (const file of files) {
      const content = await readFile(file, 'utf-8');
      if (content.includes(headerName)) return [];
    }

    const pkgPath = join(context.projectRoot, 'package.json');
    return [violation(RULE_ID, 'error', pkgPath,
      `No reference to correlation ID header "${headerName}" found in src/.`,
      `Extract "${headerName}" from event.headers in handlers and pass it to all outbound calls via RESTClient or logger context.`)];
  },

  explain(): string {
    return [
      `${RULE_ID}: The ${DEFAULT_HEADER} header must be propagated through all service calls.`,
      '',
      'Example:',
      '  const correlationId = event.headers["X-Correlation-ID"] ?? ulid();',
      '  logger.addContext({ correlationId });',
      '  restClient.setHeader("X-Correlation-ID", correlationId);',
      '',
      'Override header name:',
      '  rules:',
      '    PROD-001:',
      '      config:',
      '        headerName: "X-Request-ID"',
    ].join('\n');
  },
};
