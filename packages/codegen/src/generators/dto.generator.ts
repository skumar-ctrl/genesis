import type { EndpointModel, EntityModel, FieldModel, ServiceModel } from '../ir/model.js';
import { buildManagedHeader } from '../write/markers.js';
import { deriveEntityNames, toKebabCase, toPascalCase } from '../ir/names.js';
import type { GeneratedFile, Generator } from './generator.js';

export const dtoGenerator: Generator = {
  kind: 'dto',
  generate(model: ServiceModel): GeneratedFile[] {
    return model.endpoints.map((endpoint) => buildOperationDtoFile(model, endpoint));
  },
};

function buildOperationDtoFile(model: ServiceModel, endpoint: EndpointModel): GeneratedFile {
  const operationName = toPascalCase(endpoint.operationId);
  const requestName = `${operationName}Request`;
  const responseName = `${operationName}Response`;
  const entity = endpoint.entity ? model.entities.find((candidate) => candidate.name === endpoint.entity) : undefined;
  const body = isHealthContract(endpoint)
    ? [
        'export type HealthResponse = Record<string, unknown>;',
        `export type ${requestName} = void;`,
        `export type ${responseName} = HealthResponse;`,
      ].join('\n')
    : buildOperationDtoBody(model, endpoint, requestName, responseName, entity);
  const header = buildManagedHeader({
    sourcePointer: endpoint.jsonPointer,
    content: body,
  });

  return {
    path: `src/dtos/${toKebabCase(endpoint.operationId)}.dto.ts`,
    contents: `${header}\n\n${body}\n`,
    ownership: 'full',
    sourcePointer: endpoint.jsonPointer,
  };
}

function buildOperationDtoBody(
  model: ServiceModel,
  endpoint: EndpointModel,
  requestName: string,
  responseName: string,
  entity: EntityModel | undefined,
): string {
  const requestType = resolveRequestType(endpoint, entity);
  const responseType = resolveResponseType(endpoint, entity);
  const imports = renderImports(model, entity, requestType, responseType);
  const body = [
    ...imports,
    ...(imports.length > 0 ? [''] : []),
    `export type ${requestName} = ${requestType};`,
    `export type ${responseName} = ${responseType};`,
    ...renderHelperAliases(model, endpoint, requestName, responseName),
  ]
    .filter((line, index, all) => !(line === '' && all[index - 1] === ''))
    .join('\n');

  return body;
}

function renderImports(
  model: ServiceModel,
  entity: EntityModel | undefined,
  requestType: string,
  responseType: string,
): string[] {
  if (!entity) {
    return [];
  }
  // Only import the entity model when a generated type actually references it.
  // Operations like delete (request `{ id: string }`, response `Record`) or list
  // (response `EntityPage`) never name the entity, so importing it would trip
  // `no-unused-vars` / TS6133 under the scaffold's strict tsconfig.
  if (
    !typeReferencesEntity(entity.name, requestType) &&
    !typeReferencesEntity(entity.name, responseType)
  ) {
    return [];
  }
  const names = deriveEntityNames(entity.name, model.service.name || 'service');
  const modelFile = names.modelFile.split('/').pop()?.replace('.ts', '.js') ?? 'entity.js';
  return [`import type { ${entity.name} } from '../models/${modelFile}';`];
}

function typeReferencesEntity(entityName: string, typeExpression: string): boolean {
  return new RegExp(`\\b${entityName}\\b`).test(typeExpression);
}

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

function renderHelperAliases(
  model: ServiceModel,
  endpoint: EndpointModel,
  requestName: string,
  responseName: string,
): string[] {
  const referencedDtos = new Set<string>();
  if (endpoint.requestDto) {
    referencedDtos.add(endpoint.requestDto);
  }
  for (const response of endpoint.responses) {
    if (response.dtoName) {
      referencedDtos.add(response.dtoName);
    }
  }

  const entityNames = new Set(model.entities.map((entity) => entity.name));
  const knownDtos = new Set(model.dtos.map((dto) => dto.name));
  const lines: string[] = [];
  for (const dtoName of [...referencedDtos].sort()) {
    if (dtoName === requestName || dtoName === responseName) {
      continue;
    }
    if (entityNames.has(dtoName)) {
      continue;
    }
    if (!knownDtos.has(dtoName)) {
      continue;
    }
    lines.push('');
    lines.push(`export type ${dtoName} = Record<string, unknown>;`);
  }
  return lines;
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

function isHealthContract(endpoint: EndpointModel): boolean {
  const isHealth =
    endpoint.method === 'GET' &&
    endpoint.path === '/health' &&
    endpoint.operationId === 'getHealth';
  const isWarmup =
    endpoint.method === 'GET' &&
    endpoint.path === '/warmup' &&
    endpoint.operationId === 'getWarmup';
  return isHealth || isWarmup;
}
