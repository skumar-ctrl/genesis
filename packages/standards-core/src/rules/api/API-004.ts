import { mkdir } from 'fs/promises';
import { writeFileForce } from '@genesis/engine';
import { existsSync } from 'fs';
import { join } from 'path';
import type { Rule, RuleContext, ResolvedRuleConfig, Violation, FixResult } from '@genesis/engine';
import { violation } from '../architecture/helpers.js';

const RULE_ID = 'API-004';
const SCHEMAS_DIR = join('src', 'schemas');

export const API004: Rule = {
  metadata: {
    id: RULE_ID,
    name: 'Request/response schemas in src/schemas/',
    category: 'api',
    severity: 'error',
    description: 'JSON schema files for request and response bodies must be stored in src/schemas/.',
    rationale: 'Centralising schemas enables reuse, validation, and automatic OpenAPI generation from a single source of truth.',
    autoFixAvailable: true,
    appliesTo: ['service', 'production-service'],
    tags: ['schemas', 'validation'],
    standardsSection: 'API Rule 17',
    sinceVersion: '1.0',
  },
  configSchema: { type: 'object', properties: {}, additionalProperties: false },
  defaultConfig: {},

  async validate(context: RuleContext, _config: ResolvedRuleConfig): Promise<Violation[]> {
    const schemasDir = join(context.projectRoot, SCHEMAS_DIR);
    if (!existsSync(schemasDir)) {
      return [
        violation(
          RULE_ID, 'error', schemasDir,
          'src/schemas/ directory is missing.',
          'Create src/schemas/ and add JSON schema files for each request/response type.',
          { autoFixAvailable: true },
        ),
      ];
    }

    const { readdir } = await import('fs/promises');
    const entries = await readdir(schemasDir, { recursive: true });
    const files = entries.map((entry) => join(schemasDir, entry.toString()));
    const jsonSchemaFiles = files.filter((filePath) => filePath.endsWith('.json'));
    const tsSchemaFiles = files.filter((filePath) => /(^|[\\/]).*\.schema\.ts$/i.test(filePath));
    const violations: Violation[] = [];

    if (jsonSchemaFiles.length === 0) {
      violations.push(
        violation(
          RULE_ID, 'error', schemasDir,
          'src/schemas/ does not contain any JSON schema files.',
          'Add request/response schema definitions as JSON files under src/schemas/.',
        ),
      );
    }

    for (const schemaFilePath of tsSchemaFiles) {
      violations.push(
        violation(
          RULE_ID, 'error', schemaFilePath,
          'TypeScript schema source detected in src/schemas/. Standards require JSON schema files.',
          'Move schema definitions into .json files and reference those files from routes.',
        ),
      );
    }

    return violations;
  },

  async fix(context: RuleContext, _config: ResolvedRuleConfig): Promise<FixResult[]> {
    const schemasDir = join(context.projectRoot, SCHEMAS_DIR);
    if (existsSync(schemasDir)) return [];
    await mkdir(schemasDir, { recursive: true });
    const stub = join(schemasDir, 'health-response.json');
    await writeFileForce(stub, JSON.stringify({ type: 'object', properties: { status: { type: 'string' } } }, null, 2) + '\n', 'utf-8');
    return [{ ruleId: RULE_ID, filePath: schemasDir, applied: true }];
  },

  explain(): string {
    return [
      `${RULE_ID}: JSON schemas stored in src/schemas/.`,
      '',
      'All request and response schemas must be JSON files in src/schemas/.',
      'TypeScript schema source files (for example, *.schema.ts) in src/schemas/ are non-compliant.',
      'This directory is the single source of truth for payload shapes,',
      'enabling automatic validation, type generation, and OpenAPI export.',
      '',
      'Auto-fix: creates src/schemas/ with a health-response.json stub.',
    ].join('\n');
  },
};
