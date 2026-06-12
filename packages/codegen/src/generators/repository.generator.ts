import type { EndpointModel, EntityModel, FieldModel, IndexModel, ServiceModel } from '../ir/model.js';
import { deriveEntityNames, safeVariableName, toCamelCase, toPascalCase } from '../ir/names.js';
import { buildManagedHeader } from '../write/markers.js';
import type { GeneratedFile, Generator } from './generator.js';

interface GeneratedFieldLookup {
  idField: string;
  createdAtField?: string;
  updatedAtField?: string;
  versionField?: string;
}

export const repositoryGenerator: Generator = {
  kind: 'repository',
  generate(model: ServiceModel): GeneratedFile[] {
    // Repository unit tests are intentionally not generated: the generated
    // repository imports `@its/chassislibs` (ESM) and the AWS SDK, which the
    // scaffold's jest/ts-jest ESM setup cannot load in isolation. Coverage is
    // collected from src/handlers/** (see jest.config.cjs), which the generated
    // handler tests already satisfy, so a repository smoke test adds no coverage
    // while breaking the test run.
    return model.entities.map((entity) => buildRepositoryFile(model, entity));
  },
};

function buildRepositoryFile(model: ServiceModel, entity: EntityModel): GeneratedFile {
  const serviceName = model.service.name || 'service';
  const names = deriveEntityNames(entity.name, serviceName);
  const repositoryClassName = `${toPascalCase(entity.name)}Repository`;
  const repositoryPortName = `${toPascalCase(entity.name)}RepositoryPort`;
  const mutableFields = entity.fields.filter((field) => isMutableField(field));
  const generatedFields = findGeneratedFields(entity);
  const endpointMethods = collectEntityEndpointMethods(model.endpoints, entity.name);

  const body = [
    "import { DynamoDBClient } from '@aws-sdk/client-dynamodb';",
    "import { DynamoDBDocumentClient, DeleteCommand, GetCommand, PutCommand, QueryCommand, UpdateCommand } from '@aws-sdk/lib-dynamodb';",
    "import { ulid } from 'ulid';",
    "import { ssmService as SSMService } from '@its/chassislibs';",
    `import type { ${entity.name} } from '../models/${entity.name ? names.modelFile.split('/').pop()!.replace('.ts', '.js') : 'model.js'}';`,
    '',
    `export interface ${repositoryPortName} {`,
    `  create(input: ${buildCreateInputType(entity, generatedFields)}): Promise<${entity.name}>;`,
    `  getById(id: string): Promise<${entity.name} | null>;`,
    `  update(id: string, patch: ${buildUpdateInputType(entity, mutableFields, generatedFields)}): Promise<${entity.name}>;`,
    '  delete(id: string): Promise<void>;',
    ...entity.indexes.map((index) => renderPortIndexMethod(entity, index)),
    '}',
    '',
    `/** Persists ${entity.name} records to DynamoDB using generated access patterns. */`,
    `export class ${repositoryClassName} implements ${repositoryPortName} {`,
    "  private readonly client: DynamoDBDocumentClient;",
    '  private readonly tableNameParameterPath: string;',
    '  private tableName?: string;',
    '',
    '  public constructor(options?: {',
    '    tableName?: string;',
    '    tableNameParameterPath?: string;',
    '    client?: DynamoDBDocumentClient;',
    '  }) {',
    '    this.tableName = options?.tableName;',
    `    this.tableNameParameterPath = options?.tableNameParameterPath ?? '/{Environment}/{ServiceName}/${entity.table.physicalNameEnvVar}';`,
    '    this.client = options?.client ?? DynamoDBDocumentClient.from(new DynamoDBClient({}));',
    '  }',
    '',
    '  private async resolveTableName(): Promise<string> {',
    '    if (this.tableName) {',
    '      return this.tableName;',
    '    }',
    '    const resolvedTableName = await SSMService.getParameter(this.tableNameParameterPath, true);',
    `    this.tableName = resolvedTableName || '${names.tablePhysicalName}';`,
    '    return this.tableName;',
    '  }',
    '',
    ...renderCreateMethod(entity, generatedFields),
    '',
    ...renderGetByIdMethod(entity),
    '',
    ...renderUpdateMethod(entity, mutableFields, generatedFields),
    '',
    ...renderDeleteMethod(entity),
    ...entity.indexes.flatMap((index) => ['', ...renderIndexQueryMethod(entity, index)]),
    '',
    ...renderGeneratedOperationNotes(endpointMethods),
    '}',
  ].join('\n');

  const header = buildManagedHeader({
    sourcePointer: entity.jsonPointer,
    content: body,
  });

  return {
    path: names.repositoryFile,
    contents: `${header}\n\n${body}\n`,
    ownership: 'full',
    sourcePointer: entity.jsonPointer,
  };
}

function buildCreateInputType(entity: EntityModel, generatedFields: GeneratedFieldLookup): string {
  const omitted = [generatedFields.idField, generatedFields.createdAtField, generatedFields.updatedAtField, generatedFields.versionField]
    .filter((value): value is string => Boolean(value))
    .map((value) => `'${value}'`);
  if (omitted.length === 0) {
    return entity.name;
  }
  return `Omit<${entity.name}, ${omitted.join(' | ')}>`;
}

function buildUpdateInputType(
  entity: EntityModel,
  mutableFields: FieldModel[],
  generatedFields: GeneratedFieldLookup,
): string {
  const mutableFieldNames = mutableFields.map((field) => `'${field.name}'`);
  if (mutableFieldNames.length === 0) {
    return `{ ${generatedFields.versionField ? `${generatedFields.versionField}: number` : 'version: number'} }`;
  }
  const versionField = generatedFields.versionField ?? 'version';
  return `Partial<Pick<${entity.name}, ${mutableFieldNames.join(' | ')}>> & { ${versionField}: number }`;
}

function findGeneratedFields(entity: EntityModel): GeneratedFieldLookup {
  const idField = entity.keys.partition;
  const createdAtField = entity.fields.find((field) => field.generated === 'timestamp:create')?.name;
  const updatedAtField = entity.fields.find((field) => field.generated === 'timestamp:update')?.name;
  const versionField = entity.fields.find((field) => field.generated === 'version')?.name;

  return {
    idField,
    createdAtField,
    updatedAtField,
    versionField,
  };
}

function renderCreateMethod(entity: EntityModel, generatedFields: GeneratedFieldLookup): string[] {
  const lines = [
    `  public async create(input: ${buildCreateInputType(entity, generatedFields)}): Promise<${entity.name}> {`,
    '    const id = ulid();',
    '    const now = new Date().toISOString();',
    `    const item: ${entity.name} = {`,
    '      ...(input as Record<string, unknown>),',
    `      ${generatedFields.idField}: id,`,
  ];

  if (generatedFields.createdAtField) {
    lines.push(`      ${generatedFields.createdAtField}: now,`);
  }
  if (generatedFields.updatedAtField) {
    lines.push(`      ${generatedFields.updatedAtField}: now,`);
  }
  if (generatedFields.versionField) {
    lines.push(`      ${generatedFields.versionField}: 1,`);
  }

  lines.push('    } as ' + entity.name + ';');
  lines.push('');
  lines.push('    const tableName = await this.resolveTableName();');
  lines.push('');
  lines.push('    await this.client.send(');
  lines.push('      new PutCommand({');
  lines.push('        TableName: tableName,');
  lines.push('        Item: item,');
  lines.push(`        ConditionExpression: 'attribute_not_exists(#${generatedFields.idField})',`);
  lines.push('        ExpressionAttributeNames: {');
  lines.push(`          '#${generatedFields.idField}': '${generatedFields.idField}',`);
  lines.push('        },');
  lines.push('      }),');
  lines.push('    );');
  lines.push('');
  lines.push('    return item;');
  lines.push('  }');
  return lines;
}

function renderGetByIdMethod(entity: EntityModel): string[] {
  return [
    `  public async getById(id: string): Promise<${entity.name} | null> {`,
    '    const tableName = await this.resolveTableName();',
    '',
    '    const response = await this.client.send(',
    '      new GetCommand({',
    '        TableName: tableName,',
    '        Key: {',
    `          ${entity.keys.partition}: id,`,
    '        },',
    '      }),',
    '    );',
    '',
    `    return (response.Item as ${entity.name} | undefined) ?? null;`,
    '  }',
  ];
}

function renderUpdateMethod(
  entity: EntityModel,
  mutableFields: FieldModel[],
  generatedFields: GeneratedFieldLookup,
): string[] {
  const versionField = generatedFields.versionField ?? 'version';
  const lines = [
    `  public async update(id: string, patch: ${buildUpdateInputType(entity, mutableFields, generatedFields)}): Promise<${entity.name}> {`,
    '    const now = new Date().toISOString();',
    "    const updateExpressions: string[] = ['#updatedAt = :updatedAt', '#version = :nextVersion'];",
    '    const expressionAttributeNames: Record<string, string> = {',
    "      '#updatedAt': 'updatedAt',",
    "      '#version': 'version',",
    '    };',
    '    const expressionAttributeValues: Record<string, unknown> = {',
    "      ':updatedAt': now,",
    `      ':expectedVersion': patch.${versionField},`,
    `      ':nextVersion': patch.${versionField} + 1,`,
    '    };',
  ];

  for (const field of mutableFields) {
    const fieldAlias = safeVariableName(field.name);
    lines.push(`    if (patch.${fieldAlias} !== undefined) {`);
    lines.push(`      updateExpressions.push('#${fieldAlias} = :${fieldAlias}');`);
    lines.push(`      expressionAttributeNames['#${fieldAlias}'] = '${field.name}';`);
    lines.push(`      expressionAttributeValues[':${fieldAlias}'] = patch.${fieldAlias};`);
    lines.push('    }');
  }

  lines.push('');
  lines.push('    const tableName = await this.resolveTableName();');
  lines.push('');
  lines.push('    const response = await this.client.send(');
  lines.push('      new UpdateCommand({');
  lines.push('        TableName: tableName,');
  lines.push('        Key: {');
  lines.push(`          ${entity.keys.partition}: id,`);
  lines.push('        },');
  lines.push("        UpdateExpression: `SET ${updateExpressions.join(', ')}`,");
  lines.push("        ConditionExpression: '#version = :expectedVersion',");
  lines.push('        ExpressionAttributeNames: expressionAttributeNames,');
  lines.push('        ExpressionAttributeValues: expressionAttributeValues,');
  lines.push("        ReturnValues: 'ALL_NEW',");
  lines.push('      }),');
  lines.push('    );');
  lines.push('');
  lines.push(`    return (response.Attributes ?? {}) as ${entity.name};`);
  lines.push('  }');

  return lines;
}

function renderDeleteMethod(entity: EntityModel): string[] {
  return [
    '  public async delete(id: string): Promise<void> {',
    '    const tableName = await this.resolveTableName();',
    '',
    '    await this.client.send(',
    '      new DeleteCommand({',
    '        TableName: tableName,',
    '        Key: {',
    `          ${entity.keys.partition}: id,`,
    '        },',
    `        ConditionExpression: 'attribute_exists(#${entity.keys.partition})',`,
    '        ExpressionAttributeNames: {',
    `          '#${entity.keys.partition}': '${entity.keys.partition}',`,
    '        },',
    '      }),',
    '    );',
    '  }',
  ];
}

function renderPortIndexMethod(entity: EntityModel, index: IndexModel): string {
  const methodName = `queryBy${toPascalCase(index.name.replace(/^by/, '')) || toPascalCase(index.name)}`;
  return `  ${methodName}(${index.partition}: string): Promise<${entity.name}[]>;`;
}

function renderIndexQueryMethod(entity: EntityModel, index: IndexModel): string[] {
  const methodName = `queryBy${toPascalCase(index.name.replace(/^by/, '')) || toPascalCase(index.name)}`;
  const partitionVariable = toCamelCase(index.partition);

  return [
    `  public async ${methodName}(${partitionVariable}: string): Promise<${entity.name}[]> {`,
    '    const tableName = await this.resolveTableName();',
    '',
    '    const response = await this.client.send(',
    '      new QueryCommand({',
    '        TableName: tableName,',
    `        IndexName: '${index.name}',`,
    "        KeyConditionExpression: '#partition = :partition',",
    '        ExpressionAttributeNames: {',
    `          '#partition': '${index.partition}',`,
    '        },',
    '        ExpressionAttributeValues: {',
    `          ':partition': ${partitionVariable},`,
    '        },',
    '      }),',
    '    );',
    '',
    `    return (response.Items ?? []) as ${entity.name}[];`,
    '  }',
  ];
}

function collectEntityEndpointMethods(endpoints: EndpointModel[], entityName: string): string[] {
  return endpoints
    .filter((endpoint) => endpoint.entity === entityName)
    .map((endpoint) => endpoint.operationId)
    .sort();
}

function renderGeneratedOperationNotes(methodNames: string[]): string[] {
  if (methodNames.length === 0) {
    return [];
  }
  return [
    '  // Generated from linked operations:',
    `  // ${methodNames.join(', ')}`,
  ];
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
