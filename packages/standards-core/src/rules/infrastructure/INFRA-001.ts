import { readFile } from 'fs/promises';
import { join } from 'path';
import type { Rule, RuleContext, ResolvedRuleConfig, Violation } from '@genesis/engine';
import { violation, findTsFiles } from '../architecture/helpers.js';

const RULE_ID = 'INFRA-001';
const CDK_PACKAGES = ['aws-cdk-lib', 'constructs', '@aws-cdk/core', '@aws-cdk/aws-lambda'];

export const INFRA001: Rule = {
  metadata: {
    id: RULE_ID,
    name: 'No CDK — SAM/CloudFormation only',
    category: 'infrastructure',
    severity: 'error',
    description: 'AWS CDK imports are prohibited. Infrastructure must be defined in SAM/CloudFormation (template.yaml).',
    rationale: 'CDK introduces a transpilation layer that obscures the actual CloudFormation resources being deployed. SAM templates are auditable, reviewable, and stable across CDK version upgrades.',
    autoFixAvailable: false,
    appliesTo: ['service', 'production-service'],
    tags: ['infrastructure', 'iac', 'cdk', 'cloudformation'],
    standardsSection: 'Rule 25',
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
      for (const pkg of CDK_PACKAGES) {
        if (content.includes(`from '${pkg}'`) || content.includes(`from "${pkg}"`)) {
          violations.push(
            violation(
              RULE_ID, 'error', file,
              `CDK package "${pkg}" imported. CDK is prohibited — use SAM/CloudFormation only.`,
              'Remove CDK import and define infrastructure in template.yaml using SAM syntax.',
            ),
          );
          break;
        }
      }
    }
    return violations;
  },

  explain(): string {
    return [
      `${RULE_ID}: No CDK — infrastructure must be in SAM/CloudFormation template.yaml.`,
      '',
      `Prohibited imports: ${CDK_PACKAGES.join(', ')}`,
      '',
      'Use SAM resources instead:',
      '  AWS::Serverless::Function, AWS::DynamoDB::Table, AWS::ApiGateway::RestApi',
    ].join('\n');
  },
};
