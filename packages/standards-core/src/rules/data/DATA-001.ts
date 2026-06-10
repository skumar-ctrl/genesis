import { readFile } from 'fs/promises';
import { join } from 'path';
import type { Rule, RuleContext, ResolvedRuleConfig, Violation } from '@genesis/engine';
import { violation, findTsFiles } from '../architecture/helpers.js';
import { existsSync } from 'fs';

const RULE_ID = 'DATA-001';

export const DATA001: Rule = {
  metadata: {
    id: RULE_ID,
    name: 'ULID for all entity IDs',
    category: 'data',
    severity: 'error',
    description: 'All entity IDs must use the `ulid` package. UUID v4 is prohibited.',
    rationale: 'ULIDs are time-sortable, URL-safe, and avoid DynamoDB hot partitions caused by random UUID v4 keys.',
    autoFixAvailable: false,
    appliesTo: ['service', 'production-service'],
    tags: ['data', 'dynamo', 'ulid'],
    standardsSection: 'Rule 6',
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
      const usesUuid = /from ['"]uuid['"]/.test(content);
      const usesV4 = /\bv4\b|uuidv4/.test(content);
      if (usesUuid && usesV4) {
        violations.push(
          violation(
            RULE_ID, 'error', file,
            'UUID v4 usage detected. Use the `ulid` package instead.',
            "Replace `import { v4 as uuidv4 } from 'uuid'` with `import { ulid } from 'ulid'` and call `ulid()` to generate IDs.",
          ),
        );
      }
      if (/format\s*:\s*['"]uuid['"]/i.test(content)) {
        violations.push(
          violation(
            RULE_ID,
            'error',
            file,
            'UUID format detected in route/schema declaration. ULID format must be used for entity identifiers.',
            'Replace uuid format validation with an ULID-compatible validator/format.',
          ),
        );
      }
    }

    const schemaDir = join(context.projectRoot, 'src', 'schemas');
    if (existsSync(schemaDir)) {
      const { readdir } = await import('fs/promises');
      try {
        const entries = await readdir(schemaDir, { recursive: true });
        for (const entry of entries) {
          if (!entry.endsWith('.json')) {
            continue;
          }
          const schemaPath = join(schemaDir, entry);
          const schemaContent = await readFile(schemaPath, 'utf-8');
          if (!/"format"\s*:\s*"uuid"/i.test(schemaContent)) {
            continue;
          }
          violations.push(
            violation(
              RULE_ID,
              'error',
              schemaPath,
              'JSON schema declares format "uuid" for an identifier field.',
              'Use an ULID-compatible schema constraint instead of uuid format.',
            ),
          );
        }
      } catch {
        // ignore unreadable schema directories
      }
    }

    const openApiPath = context.openApiPath ?? join(context.projectRoot, 'docs', 'openapi.yaml');
    if (existsSync(openApiPath)) {
      try {
        const openApiContent = await readFile(openApiPath, 'utf-8');
        if (/format:\s*uuid/i.test(openApiContent)) {
          violations.push(
            violation(
              RULE_ID,
              'error',
              openApiPath,
              'OpenAPI contract declares format: uuid for one or more identifier fields.',
              'Update API contracts to use ULID identifier format constraints.',
            ),
          );
        }
      } catch {
        // ignore unreadable OpenAPI files
      }
    }
    return violations;
  },

  explain(): string {
    return [
      `${RULE_ID}: ULID required for all entity IDs — UUID v4 is prohibited.`,
      '',
      'ULIDs (Universally Unique Lexicographically Sortable Identifiers) are:',
      '  - Time-sortable, enabling chronological range scans on DynamoDB',
      '  - URL-safe (no hyphens, no special chars)',
      '  - Non-random in their high bits → avoid DynamoDB hot partition issues',
      '',
      'Install: npm install ulid',
      "Usage: import { ulid } from 'ulid'; const id = ulid();",
    ].join('\n');
  },
};
