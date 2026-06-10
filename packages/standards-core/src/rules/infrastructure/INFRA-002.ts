import { readFile } from 'fs/promises';
import { join } from 'path';
import type { Rule, RuleContext, ResolvedRuleConfig, Violation, FixResult } from '@genesis/engine';
import { transform } from '@genesis/engine';
import { violation, findTsFiles } from '../architecture/helpers.js';

const RULE_ID = 'INFRA-002';
const V2_RE = /from ['"]aws-sdk['"]/;
const V2_REQUIRE_RE = /require\s*\(\s*['"]aws-sdk['"]\s*\)/;

export const INFRA002: Rule = {
  metadata: {
    id: RULE_ID,
    name: 'No aws-sdk v2 — use @aws-sdk/* v3',
    category: 'infrastructure',
    severity: 'error',
    description: 'The aws-sdk v2 package is prohibited. All AWS SDK calls must use @aws-sdk/* v3 packages.',
    rationale: 'aws-sdk v2 is in maintenance mode and will reach EOL. v3 has modular clients, better tree-shaking, and native ESM support required by the TypeScript ESM standard.',
    autoFixAvailable: true,
    appliesTo: ['service', 'production-service'],
    tags: ['infrastructure', 'aws-sdk', 'esm'],
    standardsSection: 'Rule 35',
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
      if (V2_RE.test(content) || V2_REQUIRE_RE.test(content)) {
        violations.push(
          violation(
            RULE_ID, 'error', file,
            "aws-sdk v2 import detected. Use @aws-sdk/* v3 packages instead.",
            "Replace `import AWS from 'aws-sdk'` with specific v3 clients, e.g., `import { DynamoDBClient } from '@aws-sdk/client-dynamodb'`.",
            { autoFixAvailable: true },
          ),
        );
      }
    }
    return violations;
  },

  async fix(context: RuleContext, _config: ResolvedRuleConfig): Promise<FixResult[]> {
    const srcDir = join(context.projectRoot, 'src');
    const files = await findTsFiles(srcDir);
    const results: FixResult[] = [];

    for (const file of files) {
      const content = await readFile(file, 'utf-8');
      if (!V2_RE.test(content) && !V2_REQUIRE_RE.test(content)) continue;

      const result = await transform(
        file,
        (sf) => {
          let text = sf.getFullText();
          text = text.replace(
            /^import\s+\w+\s+from\s+['"]aws-sdk['"];?\n?/m,
            `// TODO: replace with specific @aws-sdk/client-* v3 import\n`,
          );
          text = text.replace(
            /const\s+\w+\s*=\s*require\s*\(\s*['"]aws-sdk['"]\s*\);?\n?/m,
            `// TODO: replace with specific @aws-sdk/client-* v3 import\n`,
          );
          sf.replaceWithText(text);
        },
        { projectRoot: context.projectRoot },
      );
      results.push({ ruleId: RULE_ID, filePath: file, applied: true, diff: result.diff });
    }
    return results;
  },

  explain(): string {
    return [
      `${RULE_ID}: Use @aws-sdk/* v3 — aws-sdk v2 is prohibited.`,
      '',
      'v2 (prohibited):',
      "  import AWS from 'aws-sdk';",
      "  const dynamo = new AWS.DynamoDB();",
      '',
      'v3 (required):',
      "  import { DynamoDBClient } from '@aws-sdk/client-dynamodb';",
      '  const dynamo = new DynamoDBClient({ region: process.env.AWS_REGION });',
    ].join('\n');
  },
};
