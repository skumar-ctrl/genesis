import { join } from 'path';
import type { Rule, RuleContext, ResolvedRuleConfig, Violation, FixResult } from '@genesis/engine';
import { readSamTemplate, readYaml, violation } from '../architecture/helpers.js';

const RULE_ID = 'PROD-008';
const DYNAMO_TYPE = 'AWS::DynamoDB::Table';

type SamTable = {
  Type: string;
  Properties?: {
    PointInTimeRecoverySpecification?: { PointInTimeRecoveryEnabled?: boolean };
  };
};

export const PROD008: Rule = {
  metadata: {
    id: RULE_ID,
    name: 'DynamoDB tables have PITR enabled',
    category: 'production',
    severity: 'error',
    description: 'All DynamoDB tables in template.yaml must have PointInTimeRecovery enabled.',
    rationale: 'PITR is the last line of defence against accidental data deletion and corruption. Without it, recovery requires a full restore from a manual backup — if one exists. PITR enables recovery to any point in the last 35 days.',
    autoFixAvailable: true,
    appliesTo: ['production-service'],
    tags: ['production', 'dynamodb', 'pitr', 'backup', 'reliability'],
    standardsSection: 'Production: DynamoDB PITR',
    sinceVersion: '1.0',
  },
  configSchema: { type: 'object', properties: {}, additionalProperties: false },
  defaultConfig: {},

  async validate(context: RuleContext, _config: ResolvedRuleConfig): Promise<Violation[]> {
    const sam = await readSamTemplate(context.projectRoot, context.samTemplatePath);
    if (!sam?.Resources) return [];

    const templatePath = context.samTemplatePath ?? join(context.projectRoot, 'template.yaml');
    const violations: Violation[] = [];

    for (const [name, resource] of Object.entries(sam.Resources)) {
      if (resource.Type !== DYNAMO_TYPE) continue;
      const table = resource as unknown as SamTable;
      const pitr = table.Properties?.PointInTimeRecoverySpecification;
      if (!pitr?.PointInTimeRecoveryEnabled) {
        violations.push(violation(RULE_ID, 'error', templatePath,
          `DynamoDB table "${name}" does not have PITR (Point-In-Time Recovery) enabled.`,
          `Add PointInTimeRecoverySpecification: { PointInTimeRecoveryEnabled: true } to "${name}" in template.yaml.`,
          { autoFixAvailable: true }));
      }
    }
    return violations;
  },

  async fix(context: RuleContext, _config: ResolvedRuleConfig): Promise<FixResult[]> {
    const templatePath = context.samTemplatePath ?? join(context.projectRoot, 'template.yaml');
    const { readFile, writeFile } = await import('fs/promises');
    const { existsSync } = await import('fs');
    if (!existsSync(templatePath)) return [];

    const sam = await readYaml(templatePath) as { Resources?: Record<string, { Type: string; Properties?: Record<string, unknown> }> } | null;
    if (!sam?.Resources) return [];

    let content = await readFile(templatePath, 'utf-8');
    const results: FixResult[] = [];

    for (const [name, resource] of Object.entries(sam.Resources)) {
      if (resource.Type !== DYNAMO_TYPE) continue;
      const props = resource.Properties ?? {};
      if (props['PointInTimeRecoverySpecification']) continue;

      const pitrBlock = `\n      PointInTimeRecoverySpecification:\n        PointInTimeRecoveryEnabled: true`;
      content = content.replace(
        new RegExp(`(  ${name}:[\\s\\S]*?Properties:)`),
        `$1${pitrBlock}`,
      );
      results.push({ ruleId: RULE_ID, filePath: templatePath, applied: true, diff: `Enabled PITR for ${name}` });
    }

    if (results.length > 0) await writeFile(templatePath, content, 'utf-8');
    return results;
  },

  explain(): string {
    return [
      `${RULE_ID}: All DynamoDB tables must have Point-In-Time Recovery (PITR) enabled.`,
      '',
      'Required template.yaml configuration per table:',
      '  Properties:',
      '    PointInTimeRecoverySpecification:',
      '      PointInTimeRecoveryEnabled: true',
    ].join('\n');
  },
};
