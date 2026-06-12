import { existsSync } from 'fs';
import { readFile } from 'fs/promises';
import { join } from 'path';
import type { ResolvedRuleConfig, Rule, RuleContext, Violation } from '@genesis/engine';
import { violation } from '../architecture/helpers.js';
import type { EndpointModel, EntityModel, FieldModel } from '@genesis/codegen';
import { isSyncEnabled, loadServiceModel, toKebabCase, toPascalCase } from './helpers.js';

const RULE_ID = 'SYNC-005';

export const SYNC005: Rule = {
  metadata: {
    id: RULE_ID,
    name: 'Generated operation DTO artifacts must match OpenAPI contracts',
    category: 'sync',
    severity: 'error',
    description: 'Checks that generated operation DTO files retain OpenAPI-derived request/response type exports.',
    rationale: 'Prevents silent drift between contract types and generated source artifacts.',
    autoFixAvailable: false,
    appliesTo: ['service', 'production-service'],
    tags: ['sync', 'types', 'contracts'],
    standardsSection: 'SYNC Rule 5',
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

    const violations: Violation[] = [];
    for (const endpoint of model.endpoints) {
      const operationName = toPascalCase(endpoint.operationId);
      const dtoPath = join(context.projectRoot, 'src', 'dtos', `${toKebabCase(endpoint.operationId)}.dto.ts`);

      if (!existsSync(dtoPath)) {
        violations.push(
          violation(
            RULE_ID,
            'error',
            dtoPath,
            `Operation DTO for ${endpoint.operationId} is missing.`,
            'Run `genesis sync` to regenerate operation DTO artifacts.',
            { autoFixAvailable: false },
          ),
        );
        continue;
      }

      const dtoContents = await readFile(dtoPath, 'utf-8');
      const entity = endpoint.entity
        ? model.entities.find((candidate) => candidate.name === endpoint.entity)
        : undefined;
      const expectedRequestType = resolveRequestType(endpoint, entity);
      const expectedResponseType = resolveResponseType(endpoint, entity);
      const expectedRequestExport = `export type ${operationName}Request = ${expectedRequestType};`;
      const expectedResponseExport = `export type ${operationName}Response = ${expectedResponseType};`;

      if (!dtoContents.includes(expectedRequestExport)) {
        violations.push(
          violation(
            RULE_ID,
            'error',
            dtoPath,
            `Type drift detected for ${operationName}Request in operation ${endpoint.operationId}.`,
            'Run `genesis sync` to regenerate DTO type exports from docs/openapi.yaml.',
            { autoFixAvailable: false },
          ),
        );
      }

      if (!dtoContents.includes(expectedResponseExport)) {
        violations.push(
          violation(
            RULE_ID,
            'error',
            dtoPath,
            `Type drift detected for ${operationName}Response in operation ${endpoint.operationId}.`,
            'Run `genesis sync` to regenerate DTO type exports from docs/openapi.yaml.',
            { autoFixAvailable: false },
          ),
        );
      }
    }

    return violations;
  },

  explain(): string {
    return [
      'SYNC-005 validates generated operation DTO exports against OpenAPI-derived contracts.',
      'Missing operation DTO files or mismatched request/response type exports are reported as errors.',
    ].join('\n');
  },
};

function resolveRequestType(endpoint: EndpointModel, entity: EntityModel | undefined): string {
  const hasBody = endpoint.method === 'POST' || endpoint.method === 'PUT' || endpoint.method === 'PATCH';
  if (hasBody && entity) {
    if (endpoint.operation === 'create') {
      return buildEntityCreateInput(entity);
    }
    if (endpoint.operation === 'update') {
      return buildEntityUpdateInput(entity);
    }
    return `Partial<${entity.name}>`;
  }
  if (hasBody && endpoint.requestDto) {
    return endpoint.requestDto;
  }
  if (endpoint.pathParams.length === 0 && endpoint.queryParams.length === 0) {
    return 'void';
  }
  const parameterMembers = [...endpoint.pathParams, ...endpoint.queryParams].map((parameter) => {
    const optional = parameter.required ? '' : '?';
    return `${parameter.name}${optional}: ${parameter.tsType}`;
  });
  return `{ ${parameterMembers.join('; ')} }`;
}

function resolveResponseType(endpoint: EndpointModel, entity: EntityModel | undefined): string {
  const successResponse = endpoint.responses.find((response) => response.statusCode.startsWith('2'));
  if (!successResponse?.dtoName) {
    return 'Record<string, unknown>';
  }
  if (entity && successResponse.dtoName === entity.name) {
    return entity.name;
  }
  return successResponse.dtoName;
}

function buildEntityCreateInput(entity: EntityModel): string {
  const omittedFields = entity.fields
    .filter((field) => field.generated !== undefined)
    .map((field) => `'${field.name}'`);
  if (omittedFields.length === 0) {
    return entity.name;
  }
  return `Omit<${entity.name}, ${omittedFields.join(' | ')}>`;
}

function buildEntityUpdateInput(entity: EntityModel): string {
  const mutableFields = entity.fields.filter((field) => isMutableField(field));
  if (mutableFields.length === 0) {
    return '{}';
  }
  const mutableFieldNames = mutableFields.map((field) => `'${field.name}'`);
  return `Partial<Pick<${entity.name}, ${mutableFieldNames.join(' | ')}>>`;
}

function isMutableField(field: FieldModel): boolean {
  if (field.immutable) {
    return false;
  }
  if (field.generated !== undefined) {
    return false;
  }
  return true;
}
