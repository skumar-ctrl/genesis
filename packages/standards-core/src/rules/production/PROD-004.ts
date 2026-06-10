import { join } from 'path';
import type { Rule, RuleContext, ResolvedRuleConfig, Violation } from '@genesis/engine';
import { readSamTemplate, violation } from '../architecture/helpers.js';

const RULE_ID = 'PROD-004';

type SamTable = {
  Type: string;
  Properties?: {
    SSESpecification?: { SSEEnabled?: boolean; SSEType?: string; KMSMasterKeyId?: string };
  };
};

export const PROD004: Rule = {
  metadata: {
    id: RULE_ID,
    name: 'PII data encrypted at rest using KMS customer-managed keys',
    category: 'production',
    severity: 'error',
    description: 'DynamoDB tables must have KMS customer-managed key encryption enabled via SSESpecification.',
    rationale: 'AWS default encryption uses AWS-managed keys that cannot be rotated or revoked on demand. Customer-managed KMS keys provide audit trails via CloudTrail, enable key rotation policy, and allow immediate revocation in a breach.',
    autoFixAvailable: false,
    appliesTo: ['production-service'],
    tags: ['production', 'security', 'kms', 'encryption', 'pii'],
    standardsSection: 'Production: PII encryption at rest (KMS)',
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
      if (resource.Type !== 'AWS::DynamoDB::Table') continue;
      const table = resource as unknown as SamTable;
      const sse = table.Properties?.SSESpecification;
      if (!sse?.SSEEnabled || !sse?.KMSMasterKeyId) {
        violations.push(violation(RULE_ID, 'error', templatePath,
          `DynamoDB table "${name}" does not have KMS customer-managed key encryption enabled.`,
          `Add SSESpecification: { SSEEnabled: true, SSEType: KMS, KMSMasterKeyId: !Ref MyKmsKey } to the table resource.`));
      }
    }
    return violations;
  },

  explain(): string {
    return [
      `${RULE_ID}: DynamoDB tables must use KMS customer-managed key encryption.`,
      '',
      'Required SAM configuration per table:',
      '  Properties:',
      '    SSESpecification:',
      '      SSEEnabled: true',
      '      SSEType: KMS',
      '      KMSMasterKeyId: !Ref DataEncryptionKey',
    ].join('\n');
  },
};
