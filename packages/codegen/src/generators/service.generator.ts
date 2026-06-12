import type { Generator, GeneratedFile } from './generator.js';
import type { EndpointModel, EntityModel, ServiceModel } from '../ir/model.js';
import { deriveEntityNames, toCamelCase, toKebabCase, toPascalCase } from '../ir/names.js';
import { buildManagedHeader } from '../write/markers.js';

export const serviceGenerator: Generator = {
  kind: 'service',
  generate(model: ServiceModel): GeneratedFile[] {
    return model.entities.map((entity) => buildServiceFile(model, entity));
  },
};

function buildServiceFile(model: ServiceModel, entity: EntityModel): GeneratedFile {
  const names = deriveEntityNames(entity.name, model.service.name || 'service');
  const className = `${toPascalCase(entity.name)}Service`;
  const portName = `${toPascalCase(entity.name)}ServicePort`;
  const repositoryPortName = `${toPascalCase(entity.name)}RepositoryPort`;
  const endpoints = model.endpoints
    .filter((endpoint) => endpoint.entity === entity.name)
    .sort((left, right) => left.operationId.localeCompare(right.operationId));
  const methods = endpoints.map((endpoint) => renderMethod(endpoint, entity)).join('\n\n');
  const body = [
    `import type { ${repositoryPortName} } from '../repositories/${toKebabCase(entity.name)}.repository.js';`,
    ...renderDtoImports(endpoints),
    '',
    `export interface ${portName} {`,
    ...renderPortMethods(endpoints),
    '}',
    '',
    `/** Orchestrates ${entity.name} use-cases using the generated repository port. */`,
    `export class ${className} implements ${portName} {`,
    `  public constructor(private readonly repository: ${repositoryPortName}) {}`,
    '',
    methods || '  // No operations linked to this entity yet.',
    '}',
  ].join('\n');
  const header = buildManagedHeader({
    sourcePointer: entity.jsonPointer,
    content: body,
  });

  return {
    path: names.repositoryFile.replace('/repositories/', '/services/').replace('.repository.', '.service.'),
    contents: `${header}\n\n${body}\n`,
    ownership: 'full',
    sourcePointer: entity.jsonPointer,
  };
}

function renderMethod(endpoint: EndpointModel, entity: EntityModel): string {
  const methodName = toCamelCase(endpoint.operationId);
  const operationType = toPascalCase(endpoint.operationId);
  const requestType = `${operationType}Request`;
  const responseType = `${operationType}Response`;

  if (endpoint.operation === 'custom') {
    return [
      `  public async ${methodName}(input: ${requestType}): Promise<${responseType}> {`,
      '    void input;',
      `    throw new Error('NotImplemented: ${methodName}');`,
      '  }',
    ].join('\n');
  }

  const repositoryCall = resolveRepositoryCall(endpoint, entity);
  return [
    `  public async ${methodName}(input: ${requestType}): Promise<${responseType}> {`,
    ...repositoryCall,
    '  }',
  ].join('\n');
}

function renderDtoImports(endpoints: EndpointModel[]): string[] {
  const imports = endpoints.map((endpoint) => {
    const operationType = toPascalCase(endpoint.operationId);
    const requestType = `${operationType}Request`;
    const responseType = `${operationType}Response`;
    return `import type { ${requestType}, ${responseType} } from '../dtos/${toKebabCase(endpoint.operationId)}.dto.js';`;
  });
  return deduplicate(imports);
}

function renderPortMethods(endpoints: EndpointModel[]): string[] {
  return endpoints.map((endpoint) => {
    const operationType = toPascalCase(endpoint.operationId);
    const requestType = `${operationType}Request`;
    const responseType = `${operationType}Response`;
    return `  ${toCamelCase(endpoint.operationId)}(input: ${requestType}): Promise<${responseType}>;`;
  });
}

function resolveRepositoryCall(endpoint: EndpointModel, entity: EntityModel): string[] {
  if (endpoint.operation === 'create') {
    return ['    return (await this.repository.create(input as never)) as never;'];
  }

  if (endpoint.operation === 'get') {
    const idParam = endpoint.pathParams[0]?.name ?? entity.keys.partition;
    return [`    return (await this.repository.getById((input as unknown as { ${idParam}: string }).${idParam})) as never;`];
  }

  if (endpoint.operation === 'update') {
    const idParam = endpoint.pathParams[0]?.name ?? entity.keys.partition;
    return [
      `    return (await this.repository.update((input as unknown as { ${idParam}: string }).${idParam}, input as never)) as never;`,
    ];
  }

  if (endpoint.operation === 'delete') {
    const idParam = endpoint.pathParams[0]?.name ?? entity.keys.partition;
    return [
      `    await this.repository.delete((input as unknown as { ${idParam}: string }).${idParam});`,
      '    return undefined as never;',
    ];
  }

  if (endpoint.operation === 'list' && entity.indexes.length > 0) {
    const firstIndex = entity.indexes[0]!;
    const methodName = `queryBy${toPascalCase(firstIndex.name.replace(/^by/, '')) || toPascalCase(firstIndex.name)}`;
    const argumentName = firstIndex.partition;
    return [
      `    return (await this.repository.${methodName}((input as unknown as { ${argumentName}: string }).${argumentName})) as never;`,
    ];
  }

  return ['    return undefined as never;'];
}

function deduplicate(values: string[]): string[] {
  return [...new Set(values)];
}
