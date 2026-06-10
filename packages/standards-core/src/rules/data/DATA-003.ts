import { readFile } from 'fs/promises';
import { join } from 'path';
import type { Rule, RuleContext, ResolvedRuleConfig, Violation } from '@genesis/engine';
import { violation, findTsFiles } from '../architecture/helpers.js';

const RULE_ID = 'DATA-003';

export const DATA003: Rule = {
  metadata: {
    id: RULE_ID,
    name: 'One DynamoDB table per entity type',
    category: 'data',
    severity: 'error',
    description: 'No shared DynamoDB tables. Each entity type must have its own table.',
    rationale: 'Shared tables (single-table design) create partition hot-spots, complicate IAM policies, and make PITR restoration ambiguous.',
    autoFixAvailable: false,
    appliesTo: ['service', 'production-service'],
    tags: ['data', 'dynamo', 'multi-table'],
    standardsSection: 'Rule 8',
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
      // Detect entity prefix constants like "USER#", "ORDER#", "PRODUCT#"
      const prefixMatches = content.match(/['"][A-Z]{2,}#['"]/g) ?? [];
      const uniquePrefixes = new Set(prefixMatches.map((m) => m.replace(/['"]/g, '')));

      if (uniquePrefixes.size > 1) {
        violations.push(
          violation(
            RULE_ID, 'error', file,
            `Multiple entity type prefixes detected in a single file (${[...uniquePrefixes].join(', ')}), indicating a shared-table design.`,
            'Move each entity type to its own DynamoDB table and its own repository file.',
          ),
        );
      }
    }
    return violations;
  },

  explain(): string {
    return [
      `${RULE_ID}: One DynamoDB table per entity type — no shared tables.`,
      '',
      'The single-table design pattern is prohibited. Each bounded entity type',
      '(User, Order, Product, etc.) must have its own dedicated DynamoDB table.',
      '',
      'Reasons:',
      '  - Isolation: PITR restores the whole table, not just one entity type',
      '  - IAM: fine-grained permissions per table, not per PK prefix',
      '  - Scalability: separate tables can use different billing modes and capacity settings',
    ].join('\n');
  },
};
