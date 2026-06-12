import type { EndpointModel, EntityModel, FieldModel, IndexModel, ServiceModel } from '../ir/model.js';
import { deriveEntityNames, toPascalCase } from '../ir/names.js';
import type { GeneratedFile, Generator } from './generator.js';

/**
 * Emits the managed regions of template.yaml: API Gateway events for every
 * endpoint (always) plus DynamoDB table resources, IAM policies, and function
 * environment variables (only when the service declares entities). One
 * generator owns template.yaml so the planner/writer never drop a region.
 */
export const samTemplateGenerator: Generator = {
  kind: 'sam-template',
  generate(model: ServiceModel): GeneratedFile[] {
    const sections = [
      '# genesis:api-events:start',
      renderApiEventsRegion(model),
      '# genesis:api-events:end',
    ];

    if (model.entities.length > 0) {
      sections.push(
        '',
        '# genesis:dynamodb-resources:start',
        renderResourcesRegion(model),
        '# genesis:dynamodb-resources:end',
        '',
        '# genesis:dynamodb-function-policies:start',
        renderFunctionPoliciesRegion(model),
        '# genesis:dynamodb-function-policies:end',
        '',
        '# genesis:dynamodb-function-env:start',
        renderFunctionEnvRegion(model),
        '# genesis:dynamodb-function-env:end',
        '',
      );
    }

    return [
      {
        path: 'template.yaml',
        contents: sections.join('\n'),
        ownership: 'region',
        regionId: 'sam-template',
        sourcePointer: '#/paths',
      },
    ];
  },
};

/** Renders one API Gateway event per endpoint, deriving ApiKeyRequired from auth. */
function renderApiEventsRegion(model: ServiceModel): string {
  return model.endpoints.map((endpoint) => renderApiEvent(endpoint)).join('\n');
}

function renderApiEvent(endpoint: EndpointModel): string {
  // Public operations (x-its-auth: none) are reachable without an API key;
  // everything else is gated at the gateway.
  const apiKeyRequired = endpoint.auth !== 'none';
  return [
    `        ${toPascalCase(endpoint.operationId)}:`,
    '          Type: Api',
    '          Properties:',
    `            Path: ${endpoint.path}`,
    `            Method: ${endpoint.method}`,
    `            ApiKeyRequired: ${apiKeyRequired}`,
  ].join('\n');
}

function renderResourcesRegion(model: ServiceModel): string {
  return model.entities.map((entity) => renderTableResource(model.service.name, entity)).join('\n');
}

function renderTableResource(serviceName: string, entity: EntityModel): string {
  const names = deriveEntityNames(entity.name, serviceName || 'service');
  const fieldsByName = new Map(entity.fields.map((field) => [field.name, field] as const));
  const keyAttributes = collectKeyAttributes(entity);

  const lines = [
    `  ${names.tableLogicalId}:`,
    '    Type: AWS::DynamoDB::Table',
    '    Properties:',
    `      TableName: ${names.tablePhysicalName}`,
    '      BillingMode: PAY_PER_REQUEST',
    '      AttributeDefinitions:',
    ...keyAttributes.map((attribute) => {
      const field = fieldsByName.get(attribute.name);
      const attributeType = resolveAttributeType(field);
      return [`        - AttributeName: ${attribute.name}`, `          AttributeType: ${attributeType}`].join('\n');
    }),
    '      KeySchema:',
    `        - AttributeName: ${entity.keys.partition}`,
    '          KeyType: HASH',
  ];

  if (entity.keys.sort) {
    lines.push(`        - AttributeName: ${entity.keys.sort}`);
    lines.push('          KeyType: RANGE');
  }

  const globalSecondaryIndexes = entity.indexes.filter((index) => index.type === 'gsi');
  if (globalSecondaryIndexes.length > 0) {
    lines.push('      GlobalSecondaryIndexes:');
    lines.push(...globalSecondaryIndexes.map((index) => renderGlobalSecondaryIndex(index)));
  }

  const localSecondaryIndexes = entity.indexes.filter((index) => index.type === 'lsi');
  if (localSecondaryIndexes.length > 0) {
    lines.push('      LocalSecondaryIndexes:');
    lines.push(...localSecondaryIndexes.map((index) => renderLocalSecondaryIndex(entity, index)));
  }

  if (entity.ttlField) {
    lines.push('      TimeToLiveSpecification:');
    lines.push(`        AttributeName: ${entity.ttlField}`);
    lines.push('        Enabled: true');
  }

  return lines.join('\n');
}

function renderGlobalSecondaryIndex(index: IndexModel): string {
  const lines = [
    `        - IndexName: ${index.name}`,
    '          KeySchema:',
    `            - AttributeName: ${index.partition}`,
    '              KeyType: HASH',
  ];
  if (index.sort) {
    lines.push(`            - AttributeName: ${index.sort}`);
    lines.push('              KeyType: RANGE');
  }
  lines.push('          Projection:');
  lines.push(`            ProjectionType: ${renderProjectionType(index.projection)}`);
  if (index.projection === 'include' && index.attributes && index.attributes.length > 0) {
    lines.push('            NonKeyAttributes:');
    lines.push(...index.attributes.map((attribute) => `              - ${attribute}`));
  }
  return lines.join('\n');
}

function renderLocalSecondaryIndex(entity: EntityModel, index: IndexModel): string {
  const lines = [
    `        - IndexName: ${index.name}`,
    '          KeySchema:',
    `            - AttributeName: ${entity.keys.partition}`,
    '              KeyType: HASH',
  ];
  if (index.sort) {
    lines.push(`            - AttributeName: ${index.sort}`);
    lines.push('              KeyType: RANGE');
  }
  lines.push('          Projection:');
  lines.push(`            ProjectionType: ${renderProjectionType(index.projection)}`);
  if (index.projection === 'include' && index.attributes && index.attributes.length > 0) {
    lines.push('            NonKeyAttributes:');
    lines.push(...index.attributes.map((attribute) => `              - ${attribute}`));
  }
  return lines.join('\n');
}

function renderProjectionType(projection: IndexModel['projection']): string {
  if (projection === 'keys_only') {
    return 'KEYS_ONLY';
  }
  if (projection === 'include') {
    return 'INCLUDE';
  }
  return 'ALL';
}

function renderFunctionPoliciesRegion(model: ServiceModel): string {
  return model.entities
    .map((entity) => {
      const names = deriveEntityNames(entity.name, model.service.name || 'service');
      return [
        '        - DynamoDBCrudPolicy:',
        `            TableName: !Ref ${names.tableLogicalId}`,
      ].join('\n');
    })
    .join('\n');
}

function renderFunctionEnvRegion(model: ServiceModel): string {
  return model.entities
    .map((entity) => {
      const names = deriveEntityNames(entity.name, model.service.name || 'service');
      return `        ${names.tableNameEnvVar}: !Ref ${names.tableLogicalId}`;
    })
    .join('\n');
}

function collectKeyAttributes(entity: EntityModel): Array<{ name: string }> {
  const names = new Set<string>();
  names.add(entity.keys.partition);
  if (entity.keys.sort) {
    names.add(entity.keys.sort);
  }
  for (const index of entity.indexes) {
    names.add(index.partition);
    if (index.sort) {
      names.add(index.sort);
    }
  }
  return [...names].map((name) => ({ name }));
}

function resolveAttributeType(field: FieldModel | undefined): 'S' | 'N' | 'B' {
  if (!field) {
    return 'S';
  }
  if (field.dynamoAttr === 'N') {
    return 'N';
  }
  if (field.dynamoAttr === 'BOOL') {
    return 'B';
  }
  return 'S';
}
