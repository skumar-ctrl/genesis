import { join } from 'path';
import type { Rule, RuleContext, ResolvedRuleConfig, Violation, FixResult } from '@genesis/engine';
import { readSamTemplate, readYaml, violation } from '../architecture/helpers.js';

const RULE_ID = 'PROD-006';
const SQS_TYPES = ['AWS::SQS::Queue', 'AWS::Serverless::Queue'];

type SamQueue = {
  Type: string;
  Properties?: { RedrivePolicy?: unknown };
};

export const PROD006: Rule = {
  metadata: {
    id: RULE_ID,
    name: 'DLQ configured on all SQS queues',
    category: 'production',
    severity: 'error',
    description: 'Every SQS queue in template.yaml must have a RedrivePolicy (Dead Letter Queue) configured.',
    rationale: 'Without a DLQ, failed messages are lost after the visibility timeout expires. DLQs preserve failed messages for inspection, replay, and alerting. Loss of messages in a production service can cause data inconsistencies and missed business events.',
    autoFixAvailable: true,
    appliesTo: ['production-service'],
    tags: ['production', 'sqs', 'dlq', 'reliability'],
    standardsSection: 'Production: DLQ on all SQS + replay',
    sinceVersion: '1.0',
  },
  configSchema: { type: 'object', properties: {}, additionalProperties: false },
  defaultConfig: {},

  async validate(context: RuleContext, _config: ResolvedRuleConfig): Promise<Violation[]> {
    const sam = await readSamTemplate(context.projectRoot, context.samTemplatePath);
    if (!sam?.Resources) return [];

    const templatePath = context.samTemplatePath ?? join(context.projectRoot, 'template.yaml');
    const violations: Violation[] = [];

    // Collect names of queues that ARE DLQs (referenced by another queue's RedrivePolicy)
    const dlqTargets = new Set<string>();
    for (const [name] of Object.entries(sam.Resources)) {
      if (name.toUpperCase().endsWith('DLQ') || name.toUpperCase().endsWith('DEADLETTER')) {
        dlqTargets.add(name);
      }
    }

    for (const [name, resource] of Object.entries(sam.Resources)) {
      if (!SQS_TYPES.includes(resource.Type)) continue;
      if (dlqTargets.has(name)) continue; // skip DLQs themselves
      const queue = resource as unknown as SamQueue;
      if (!queue.Properties?.RedrivePolicy) {
        violations.push(violation(RULE_ID, 'error', templatePath,
          `SQS queue "${name}" does not have a RedrivePolicy (DLQ) configured.`,
          `Add RedrivePolicy with deadLetterTargetArn and maxReceiveCount to "${name}" in template.yaml.`,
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

    let content = await readFile(templatePath, 'utf-8');
    const sam = await readYaml(templatePath) as { Resources?: Record<string, { Type: string; Properties?: Record<string, unknown> }> } | null;
    if (!sam?.Resources) return [];

    const results: FixResult[] = [];
    for (const [name, resource] of Object.entries(sam.Resources)) {
      if (!SQS_TYPES.includes(resource.Type)) continue;
      if (resource.Properties?.['RedrivePolicy']) continue;

      const dlqName = `${name}DLQ`;
      if (!content.includes(dlqName)) {
        const dlqBlock = `\n  ${dlqName}:\n    Type: AWS::SQS::Queue\n    Properties:\n      MessageRetentionPeriod: 1209600\n`;
        content = content + dlqBlock;
      }

      const redriveBlock = `\n      RedrivePolicy:\n        deadLetterTargetArn: !GetAtt ${dlqName}.Arn\n        maxReceiveCount: 3`;
      if (!content.includes('RedrivePolicy')) {
        content = content.replace(new RegExp(`(  ${name}:[\\s\\S]*?Properties:)`, 'g'), `$1${redriveBlock}`);
      }
      results.push({ ruleId: RULE_ID, filePath: templatePath, applied: true, diff: `Added DLQ for ${name}` });
    }

    if (results.length > 0) await writeFile(templatePath, content, 'utf-8');
    return results;
  },

  explain(): string {
    return [
      `${RULE_ID}: All SQS queues must have a Dead Letter Queue (DLQ) configured.`,
      '',
      'Required template.yaml configuration:',
      '  MyQueue:',
      '    Type: AWS::SQS::Queue',
      '    Properties:',
      '      RedrivePolicy:',
      '        deadLetterTargetArn: !GetAtt MyQueueDLQ.Arn',
      '        maxReceiveCount: 3',
      '  MyQueueDLQ:',
      '    Type: AWS::SQS::Queue',
    ].join('\n');
  },
};
