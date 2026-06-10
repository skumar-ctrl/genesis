import { readFile } from 'fs/promises';
import { join } from 'path';
import type { Rule, RuleContext, ResolvedRuleConfig, Violation } from '@genesis/engine';
import { violation, findTsFiles } from '../architecture/helpers.js';

const RULE_ID = 'DATA-002';
const DYNAMO_WRITE_PATTERNS = ['PutItemCommand', 'UpdateItemCommand', 'TransactWriteItemsCommand'];

export const DATA002: Rule = {
  metadata: {
    id: RULE_ID,
    name: 'DynamoDB schemas include createdAt and updatedAt',
    category: 'data',
    severity: 'error',
    description: 'Every DynamoDB write operation must include createdAt and updatedAt timestamp fields.',
    rationale: 'Timestamps enable event-sourcing, audit trails, and TTL management without a separate audit log.',
    autoFixAvailable: false,
    appliesTo: ['service', 'production-service'],
    tags: ['data', 'dynamo', 'timestamps'],
    standardsSection: 'Rule 7',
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
      const hasDynamoWrite = DYNAMO_WRITE_PATTERNS.some((p) => content.includes(p));
      if (!hasDynamoWrite) continue;

      const hasCreatedAt = content.includes('createdAt');
      const hasUpdatedAt = content.includes('updatedAt');

      if (!hasCreatedAt || !hasUpdatedAt) {
        const missing = [!hasCreatedAt && 'createdAt', !hasUpdatedAt && 'updatedAt'].filter(Boolean).join(', ');
        violations.push(
          violation(
            RULE_ID, 'error', file,
            `DynamoDB write operations present but timestamp field(s) missing: ${missing}.`,
            'Add createdAt and updatedAt ISO-8601 timestamp fields to all DynamoDB item schemas.',
          ),
        );
      }
    }
    return violations;
  },

  explain(): string {
    return [
      `${RULE_ID}: DynamoDB items must include createdAt and updatedAt.`,
      '',
      'Every entity stored in DynamoDB must carry:',
      '  createdAt: string  // ISO-8601 UTC timestamp, set on creation, never updated',
      '  updatedAt: string  // ISO-8601 UTC timestamp, updated on every write',
      '',
      'These fields are required for audit trails, TTL calculation, and event-sourcing replay.',
    ].join('\n');
  },
};
