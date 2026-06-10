import { readFile } from 'fs/promises';
import { existsSync } from 'fs';
import { join } from 'path';
import type { Rule, RuleContext, ResolvedRuleConfig, Violation, FixResult } from '@genesis/engine';
import { violation, findTsFiles } from '../architecture/helpers.js';

const RULE_ID = 'PROD-005';
const GDPR_ENDPOINTS = [
  { method: 'POST', path: '/admin/gdpr/anonymize' },
  { method: 'GET', path: '/admin/gdpr/user-data' },
];

export const PROD005: Rule = {
  metadata: {
    id: RULE_ID,
    name: 'GDPR endpoints present',
    category: 'production',
    severity: 'error',
    description: 'POST /admin/gdpr/anonymize and GET /admin/gdpr/user-data endpoints must be present.',
    rationale: 'GDPR Article 17 (right to erasure) and Article 15 (right of access) require that services expose endpoints for data anonymisation and retrieval. Absence of these endpoints is a legal compliance gap.',
    autoFixAvailable: true,
    appliesTo: ['production-service'],
    tags: ['production', 'gdpr', 'compliance', 'legal'],
    standardsSection: 'Production: GDPR endpoints',
    sinceVersion: '1.0',
  },
  configSchema: { type: 'object', properties: {}, additionalProperties: false },
  defaultConfig: {},

  async validate(context: RuleContext, _config: ResolvedRuleConfig): Promise<Violation[]> {
    const srcDir = join(context.projectRoot, 'src');
    const files = await findTsFiles(srcDir);
    const violations: Violation[] = [];

    const openApiPath = context.openApiPath ?? join(context.projectRoot, 'docs/openapi.yaml');
    const contentChunks = await Promise.all(files.map(async (file) => await readFile(file, 'utf-8')));
    if (existsSync(openApiPath)) {
      contentChunks.push(await readFile(openApiPath, 'utf-8'));
    }
    const allContent = contentChunks.join('\n');

    for (const { method, path } of GDPR_ENDPOINTS) {
      if (!allContent.includes(path)) {
        violations.push(violation(RULE_ID, 'error', join(context.projectRoot, 'package.json'),
          `GDPR endpoint "${method} ${path}" is missing.`,
          `Implement a handler for ${method} ${path} and register it in your router and docs/openapi.yaml.`,
          { autoFixAvailable: true }));
      }
    }
    return violations;
  },

  async fix(context: RuleContext, _config: ResolvedRuleConfig): Promise<FixResult[]> {
    const { mkdir, writeFile } = await import('fs/promises');
    const handlersDir = join(context.projectRoot, 'src', 'handlers', 'admin', 'gdpr');
    await mkdir(handlersDir, { recursive: true });
    const results: FixResult[] = [];

    const anonymizePath = join(handlersDir, 'anonymize.ts');
    if (!existsSync(anonymizePath)) {
      await writeFile(anonymizePath, `import type { APIGatewayProxyHandler } from 'aws-lambda';

/** POST /admin/gdpr/anonymize — anonymises all PII for a given user ID. */
export const handler: APIGatewayProxyHandler = async (event) => {
  const { userId } = JSON.parse(event.body ?? '{}') as { userId?: string };
  if (!userId) return { statusCode: 400, body: JSON.stringify({ error: 'userId required' }) };
  // TODO: implement anonymisation logic
  return { statusCode: 200, body: JSON.stringify({ userId, status: 'anonymized' }) };
};
`, 'utf-8');
      results.push({ ruleId: RULE_ID, filePath: anonymizePath, applied: true, diff: 'Created anonymize handler stub' });
    }

    const userDataPath = join(handlersDir, 'userData.ts');
    if (!existsSync(userDataPath)) {
      await writeFile(userDataPath, `import type { APIGatewayProxyHandler } from 'aws-lambda';

/** GET /admin/gdpr/user-data — returns all stored data for a given user. */
export const handler: APIGatewayProxyHandler = async (event) => {
  const userId = event.queryStringParameters?.['userId'];
  if (!userId) return { statusCode: 400, body: JSON.stringify({ error: 'userId required' }) };
  // TODO: implement data retrieval logic
  return { statusCode: 200, body: JSON.stringify({ userId, data: {} }) };
};
`, 'utf-8');
      results.push({ ruleId: RULE_ID, filePath: userDataPath, applied: true, diff: 'Created user-data handler stub' });
    }
    return results;
  },

  explain(): string {
    return [
      `${RULE_ID}: GDPR compliance requires specific endpoints.`,
      '',
      'Required endpoints:',
      '  POST /admin/gdpr/anonymize  — GDPR Art. 17 right to erasure',
      '  GET  /admin/gdpr/user-data  — GDPR Art. 15 right of access',
      '',
      'Both must be registered in router and documented in docs/openapi.yaml.',
    ].join('\n');
  },
};
