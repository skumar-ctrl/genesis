import { existsSync } from 'fs';
import { readFile } from 'fs/promises';
import { join } from 'path';
import type { ResolvedRuleConfig, Rule, RuleContext, Violation } from '@genesis/engine';
import { violation } from '../architecture/helpers.js';
import { isSyncEnabled, loadServiceModel, toKebabCase, toPluralPascal } from './helpers.js';

const RULE_ID = 'SYNC-003';

export const SYNC003: Rule = {
  metadata: {
    id: RULE_ID,
    name: 'Entity artifacts must match OpenAPI entity definitions',
    category: 'sync',
    severity: 'error',
    description:
      'Every x-its-entity schema must have corresponding generated model, repository, and table artifacts.',
    rationale: 'Ensures persisted entity declarations stay synchronized with generated code artifacts.',
    autoFixAvailable: false,
    appliesTo: ['service', 'production-service'],
    tags: ['sync', 'entity', 'artifacts'],
    standardsSection: 'SYNC Rule 3',
    sinceVersion: '1.0',
  },
  configSchema: { type: 'object', properties: {}, additionalProperties: false },
  defaultConfig: {},

  async validate(context: RuleContext, _config: ResolvedRuleConfig): Promise<Violation[]> {
    if (!isSyncEnabled(context)) {
      return [];
    }

    const model = await loadServiceModel(context);
    if (!model) {
      return [];
    }

    const templatePath = join(context.projectRoot, 'template.yaml');
    const templateContents = existsSync(templatePath) ? await readFile(templatePath, 'utf-8') : null;

    const violations: Violation[] = [];
    for (const entity of model.entities) {
      const entityKebab = toKebabCase(entity.name);
      const modelPath = join(context.projectRoot, 'src', 'models', `${entityKebab}.model.ts`);
      const repositoryPath = join(context.projectRoot, 'src', 'repositories', `${entityKebab}.repository.ts`);
      const tableLogicalId = `${toPluralPascal(entity.name)}Table`;

      if (!existsSync(modelPath)) {
        violations.push(
          violation(
            RULE_ID,
            'error',
            modelPath,
            `Entity ${entity.name} is missing generated model artifact.`,
            'Run `genesis sync` to regenerate model artifacts.',
            { autoFixAvailable: false },
          ),
        );
      } else {
        const modelContents = await readFile(modelPath, 'utf-8');
        for (const field of entity.fields) {
          const expectedFieldSignature = renderModelFieldSignature(field.name, field.tsType, field.required);
          if (modelContents.includes(expectedFieldSignature)) {
            continue;
          }
          violations.push(
            violation(
              RULE_ID,
              'error',
              modelPath,
              `Entity ${entity.name} field ${field.name} does not match expected generated model signature.`,
              'Run `genesis sync` to regenerate entity model field definitions.',
              { autoFixAvailable: false },
            ),
          );
        }
      }

      if (!existsSync(repositoryPath)) {
        violations.push(
          violation(
            RULE_ID,
            'error',
            repositoryPath,
            `Entity ${entity.name} is missing generated repository artifact.`,
            'Run `genesis sync` to regenerate repository artifacts.',
            { autoFixAvailable: false },
          ),
        );
      }
      if (!templateContents || !templateContents.includes(`${tableLogicalId}:`)) {
        violations.push(
          violation(
            RULE_ID,
            'error',
            templatePath,
            `Entity ${entity.name} is missing DynamoDB table resource ${tableLogicalId}.`,
            'Run `genesis sync` to regenerate table resources in template.yaml.',
            { autoFixAvailable: false },
          ),
        );
      }
    }

    return violations;
  },

  explain(): string {
    return [
      'SYNC-003 checks that entity declarations have matching generated artifacts.',
      'Missing model/repository/table artifacts or mismatched model field signatures produce violations.',
    ].join('\n');
  },
};

function renderModelFieldSignature(fieldName: string, tsType: string, required: boolean): string {
  const optionalMarker = required ? '' : '?';
  const escapedName = /^[a-zA-Z_$][a-zA-Z0-9_$]*$/.test(fieldName) ? fieldName : `'${fieldName}'`;
  return `  ${escapedName}${optionalMarker}: ${tsType};`;
}
