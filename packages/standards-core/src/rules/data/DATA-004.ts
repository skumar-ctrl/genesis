import { join } from 'path';
import type { Rule, RuleContext, ResolvedRuleConfig, Violation } from '@genesis/engine';
import { readJson, violation } from '../architecture/helpers.js';

const RULE_ID = 'DATA-004';

const ORM_PACKAGES = [
  'typeorm',
  'sequelize',
  'prisma',
  '@prisma/client',
  'mikro-orm',
  '@mikro-orm/core',
  'mongoose',
  '@typegoose/typegoose',
  'objection',
  'knex',
  'bookshelf',
];

type PackageJson = {
  dependencies?: Record<string, string>;
  devDependencies?: Record<string, string>;
};

export const DATA004: Rule = {
  metadata: {
    id: RULE_ID,
    name: 'No ORM frameworks — repository pattern only',
    category: 'data',
    severity: 'error',
    description: 'ORM frameworks are prohibited. Use the repository pattern with direct DynamoDB SDK calls.',
    rationale: 'ORMs abstract away DynamoDB-specific access patterns, prevent efficient use of condition expressions, and encourage relational thinking in a document store.',
    autoFixAvailable: false,
    appliesTo: ['service', 'production-service'],
    tags: ['data', 'dynamo', 'orm', 'repository'],
    standardsSection: 'Rule 8',
    sinceVersion: '1.0',
  },
  configSchema: { type: 'object', properties: {}, additionalProperties: false },
  defaultConfig: {},

  async validate(context: RuleContext, _config: ResolvedRuleConfig): Promise<Violation[]> {
    const pkgPath = join(context.projectRoot, 'package.json');
    const pkg = await readJson<PackageJson>(pkgPath);
    if (!pkg) return [];

    const allDeps = new Set([
      ...Object.keys(pkg.dependencies ?? {}),
      ...Object.keys(pkg.devDependencies ?? {}),
    ]);

    const violations: Violation[] = [];
    for (const orm of ORM_PACKAGES) {
      if (allDeps.has(orm)) {
        violations.push(
          violation(
            RULE_ID, 'error', pkgPath,
            `ORM package "${orm}" is declared in package.json. ORMs are prohibited.`,
            'Remove the ORM dependency and implement the repository pattern using @aws-sdk/client-dynamodb directly.',
          ),
        );
      }
    }
    return violations;
  },

  explain(): string {
    return [
      `${RULE_ID}: No ORM frameworks — use the repository pattern.`,
      '',
      'Prohibited packages: ' + ORM_PACKAGES.join(', '),
      '',
      'Instead, create a repository class that wraps DynamoDB SDK calls directly:',
      '  import { DynamoDBDocumentClient, PutCommand } from "@aws-sdk/lib-dynamodb";',
      '  class UserRepository { async save(user: User) { ... } }',
    ].join('\n');
  },
};
