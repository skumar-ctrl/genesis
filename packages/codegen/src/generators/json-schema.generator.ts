import type { EntityModel, FieldModel, ServiceModel } from '../ir/model.js';
import { toKebabCase } from '../ir/names.js';
import type { GeneratedFile, Generator } from './generator.js';

const ULID_PATTERN = '^[0-9A-HJKMNP-TV-Z]{26}$';

export const jsonSchemaGenerator: Generator = {
  kind: 'json-schema',
  generate(model: ServiceModel): GeneratedFile[] {
    return model.entities.map((entity) => buildEntitySchemaFile(entity));
  },
};

function buildEntitySchemaFile(entity: EntityModel): GeneratedFile {
  const schema = {
    $schema: 'http://json-schema.org/draft-07/schema#',
    title: entity.name,
    type: 'object',
    properties: buildSchemaProperties(entity.fields),
    required: entity.fields.filter((field) => field.required).map((field) => field.name),
    additionalProperties: false,
  };

  return {
    path: `src/schemas/${toKebabCase(entity.name)}.json`,
    contents: `${JSON.stringify(schema, null, 2)}\n`,
    ownership: 'full',
    sourcePointer: entity.jsonPointer,
  };
}

function buildSchemaProperties(fields: FieldModel[]): Record<string, unknown> {
  const properties: Record<string, unknown> = {};
  for (const field of fields) {
    properties[field.name] = normalizeFieldSchema(field.jsonSchema);
  }
  return properties;
}

function normalizeFieldSchema(schema: unknown): unknown {
  if (Array.isArray(schema)) {
    return schema.map((entry) => normalizeFieldSchema(entry));
  }
  if (!schema || typeof schema !== 'object') {
    return schema;
  }

  const record = schema as Record<string, unknown>;
  const normalized: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(record)) {
    if (key.startsWith('x-its-') || key === 'x-genesis-original-ref') {
      continue;
    }
    normalized[key] = normalizeFieldSchema(value);
  }

  if (normalized.format === 'ulid') {
    normalized.pattern = ULID_PATTERN;
    delete normalized.format;
  }

  if (normalized.nullable === true) {
    applyNullableType(normalized);
    delete normalized.nullable;
  }

  return normalized;
}

function applyNullableType(schema: Record<string, unknown>): void {
  const schemaType = schema.type;
  if (typeof schemaType === 'string') {
    schema.type = [schemaType, 'null'];
    return;
  }
  if (
    Array.isArray(schemaType) &&
    schemaType.every((entry): entry is string => typeof entry === 'string') &&
    !schemaType.includes('null')
  ) {
    schema.type = [...schemaType, 'null'];
  }
}
