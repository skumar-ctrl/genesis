import { readFile } from 'fs/promises';
import { join } from 'path';
import type { Rule, RuleContext, ResolvedRuleConfig, Violation } from '@genesis/engine';
import { violation, findTsFiles } from '../architecture/helpers.js';

const RULE_ID = 'DATA-005';
const WRITE_COMMANDS = ['PutItemCommand', 'UpdateItemCommand', 'TransactWriteItemsCommand', 'PutCommand', 'UpdateCommand'];

export const DATA005: Rule = {
  metadata: {
    id: RULE_ID,
    name: 'DynamoDB writes use conditional expressions',
    category: 'data',
    severity: 'error',
    description: 'All DynamoDB write operations must include a ConditionExpression to prevent silent overwrites.',
    rationale: 'Unconditional writes are a common source of lost-update bugs in distributed systems. Conditions make the expected state explicit and fail-fast.',
    autoFixAvailable: false,
    appliesTo: ['service', 'production-service'],
    tags: ['data', 'dynamo', 'conditional-writes'],
    standardsSection: 'Rule 9',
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
      const hasDynamoWrite = WRITE_COMMANDS.some((cmd) => content.includes(cmd));
      if (!hasDynamoWrite) continue;

      if (!content.includes('ConditionExpression')) {
        violations.push(
          violation(
            RULE_ID, 'error', file,
            'DynamoDB write operations detected but no ConditionExpression found.',
            "Add a ConditionExpression to all PutItemCommand/UpdateItemCommand calls, e.g., `ConditionExpression: 'attribute_not_exists(pk)'` for creates.",
          ),
        );
      }
    }
    return violations;
  },

  explain(): string {
    return [
      `${RULE_ID}: All DynamoDB writes must use conditional expressions.`,
      '',
      'Every PutItemCommand, UpdateItemCommand, or TransactWriteItemsCommand must include',
      'a ConditionExpression. Examples:',
      "  Creates: ConditionExpression: 'attribute_not_exists(pk)'",
      "  Updates: ConditionExpression: 'attribute_exists(pk) AND version = :v'",
      '',
      'This prevents silent overwrites and enables optimistic concurrency control.',
    ].join('\n');
  },
};
