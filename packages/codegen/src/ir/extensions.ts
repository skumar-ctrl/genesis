import type { OpenApiDocument, OpenApiOperation, OpenApiSchema } from '../loader/openapi-document.js';

const ENTITY_EXTENSION_KEYS = [
  'x-its-entity',
  'x-its-persistence',
  'x-its-table',
  'x-its-keys',
  'x-its-indexes',
  'x-its-ttl',
] as const;

const OPERATION_EXTENSION_KEYS = [
  'x-its-auth',
  'x-its-entity',
  'x-its-operation',
  'x-its-idempotent',
] as const;

export interface ServiceExtensions {
  name?: string;
  persistence: 'dynamodb';
  generateSdk: boolean;
}

export interface EntityKeyExtensions {
  partition: string;
  sort?: string;
}

export interface EntityIndexExtensions {
  name: string;
  type: 'gsi' | 'lsi';
  partition: string;
  sort?: string;
  projection: 'all' | 'keys_only' | 'include';
  attributes?: string[];
}

export interface EntityExtensions {
  isEntity: boolean;
  persistence: 'dynamodb';
  table?: string;
  keys?: EntityKeyExtensions;
  indexes: EntityIndexExtensions[];
  ttlField?: string;
  unknownExtensions: string[];
}

export interface FieldExtensions {
  immutable: boolean;
  generated?: 'ulid' | 'timestamp:create' | 'timestamp:update' | 'version';
  index?: string;
  unknownExtensions: string[];
}

export interface OperationExtensions {
  auth: 'none' | 'jwt' | 'apiKey' | 'iam';
  entity?: string;
  operation: 'create' | 'get' | 'list' | 'update' | 'delete' | 'custom';
  idempotent: boolean;
  unknownExtensions: string[];
}

export function readServiceExtensions(document: OpenApiDocument): ServiceExtensions {
  const raw = document['x-its-service'];
  if (!isRecord(raw)) {
    return {
      persistence: 'dynamodb',
      generateSdk: false,
    };
  }

  const persistence = readPersistence(raw.persistence, '#/x-its-service/persistence');
  return {
    name: typeof raw.name === 'string' ? raw.name : undefined,
    persistence,
    generateSdk: raw.generateSdk === true,
  };
}

export function readEntityExtensions(schema: OpenApiSchema): EntityExtensions {
  const persistence = readPersistence(schema['x-its-persistence'], '#/components/schemas/*/x-its-persistence');
  return {
    isEntity: schema['x-its-entity'] === true,
    persistence,
    table: typeof schema['x-its-table'] === 'string' ? schema['x-its-table'] : undefined,
    keys: readEntityKeys(schema['x-its-keys']),
    indexes: readEntityIndexes(schema['x-its-indexes']),
    ttlField: typeof schema['x-its-ttl'] === 'string' ? schema['x-its-ttl'] : undefined,
    unknownExtensions: collectUnknownItsExtensions(schema, ENTITY_EXTENSION_KEYS),
  };
}

export function readFieldExtensions(schema: OpenApiSchema): FieldExtensions {
  const generated = readGeneratedFieldValue(schema['x-its-generated']);
  return {
    immutable: schema['x-its-immutable'] === true,
    generated,
    index: typeof schema['x-its-index'] === 'string' ? schema['x-its-index'] : undefined,
    unknownExtensions: collectUnknownItsExtensions(schema, [
      'x-its-immutable',
      'x-its-generated',
      'x-its-index',
    ]),
  };
}

export function readOperationExtensions(operation: OpenApiOperation): OperationExtensions {
  const auth = readOperationAuth(operation['x-its-auth']);
  const operationType = readOperationType(operation['x-its-operation']);

  return {
    auth,
    entity: typeof operation['x-its-entity'] === 'string' ? operation['x-its-entity'] : undefined,
    operation: operationType,
    idempotent: operation['x-its-idempotent'] === true,
    unknownExtensions: collectUnknownItsExtensions(operation, OPERATION_EXTENSION_KEYS),
  };
}

export function collectUnknownItsExtensions(
  node: Record<string, unknown>,
  allowedExtensions: readonly string[],
): string[] {
  const unknown: string[] = [];
  for (const key of Object.keys(node)) {
    if (!key.startsWith('x-its-')) {
      continue;
    }
    if (!allowedExtensions.includes(key)) {
      unknown.push(key);
    }
  }
  unknown.sort();
  return unknown;
}

function readPersistence(rawValue: unknown, pointer: string): 'dynamodb' {
  if (rawValue === undefined || rawValue === 'dynamodb') {
    return 'dynamodb';
  }
  throw new Error(`Unsupported persistence at ${pointer}. Only "dynamodb" is supported.`);
}

function readEntityKeys(rawValue: unknown): EntityKeyExtensions | undefined {
  if (!isRecord(rawValue)) {
    return undefined;
  }
  if (typeof rawValue.partition !== 'string') {
    return undefined;
  }
  return {
    partition: rawValue.partition,
    sort: typeof rawValue.sort === 'string' ? rawValue.sort : undefined,
  };
}

function readEntityIndexes(rawValue: unknown): EntityIndexExtensions[] {
  if (!Array.isArray(rawValue)) {
    return [];
  }

  const indexes: EntityIndexExtensions[] = [];
  for (const index of rawValue) {
    if (!isRecord(index)) {
      continue;
    }
    if (typeof index.name !== 'string' || typeof index.partition !== 'string') {
      continue;
    }
    indexes.push({
      name: index.name,
      type: index.type === 'lsi' ? 'lsi' : 'gsi',
      partition: index.partition,
      sort: typeof index.sort === 'string' ? index.sort : undefined,
      projection: parseProjection(index.projection),
      attributes: Array.isArray(index.attributes)
        ? index.attributes.filter((value): value is string => typeof value === 'string')
        : undefined,
    });
  }
  return indexes;
}

function parseProjection(value: unknown): 'all' | 'keys_only' | 'include' {
  if (value === 'keys_only' || value === 'include') {
    return value;
  }
  return 'all';
}

function readGeneratedFieldValue(
  value: unknown,
): 'ulid' | 'timestamp:create' | 'timestamp:update' | 'version' | undefined {
  if (
    value === 'ulid' ||
    value === 'timestamp:create' ||
    value === 'timestamp:update' ||
    value === 'version'
  ) {
    return value;
  }
  return undefined;
}

function readOperationAuth(value: unknown): 'none' | 'jwt' | 'apiKey' | 'iam' {
  if (value === 'none' || value === 'apiKey' || value === 'iam') {
    return value;
  }
  return 'jwt';
}

function readOperationType(
  value: unknown,
): 'create' | 'get' | 'list' | 'update' | 'delete' | 'custom' {
  if (
    value === 'create' ||
    value === 'get' ||
    value === 'list' ||
    value === 'update' ||
    value === 'delete'
  ) {
    return value;
  }
  return 'custom';
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
