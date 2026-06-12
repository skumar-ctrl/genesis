import type { OpenApiSchema } from '../loader/openapi-document.js';
import type { DynamoAttributeType } from './model.js';

export interface TypeMapResult {
  tsType: string;
  dynamoAttr: DynamoAttributeType;
  jsonSchema: OpenApiSchema;
}

export function mapSchemaType(schema: OpenApiSchema, jsonPointer: string): TypeMapResult {
  if (typeof schema.$ref === 'string') {
    return {
      tsType: refToTypeName(schema.$ref),
      dynamoAttr: 'M',
      jsonSchema: schema,
    };
  }

  if (schema.type === 'string' && schema.format === 'uuid') {
    throw new Error(`${jsonPointer}: format uuid is not supported. Use format: ulid instead.`);
  }

  const mapped = mapNonRefType(schema, jsonPointer);
  if (schema.nullable === true) {
    return {
      ...mapped,
      tsType: `${mapped.tsType} | null`,
    };
  }

  return mapped;
}

function mapNonRefType(schema: OpenApiSchema, jsonPointer: string): TypeMapResult {
  if (schema.type === 'string') {
    if (Array.isArray(schema.enum) && schema.enum.every((value) => typeof value === 'string')) {
      const literals = schema.enum.map((value) => `'${escapeLiteral(value)}'`).join(' | ');
      return {
        tsType: literals,
        dynamoAttr: 'S',
        jsonSchema: schema,
      };
    }
    return {
      tsType: 'string',
      dynamoAttr: 'S',
      jsonSchema: schema,
    };
  }

  if (schema.type === 'integer' || schema.type === 'number') {
    return {
      tsType: 'number',
      dynamoAttr: 'N',
      jsonSchema: schema,
    };
  }

  if (schema.type === 'boolean') {
    return {
      tsType: 'boolean',
      dynamoAttr: 'BOOL',
      jsonSchema: schema,
    };
  }

  if (schema.type === 'array') {
    const itemSchema = normalizeSchema(schema.items, `${jsonPointer}/items`);
    const mappedItem = mapSchemaType(itemSchema, `${jsonPointer}/items`);
    return {
      tsType: `${mappedItem.tsType}[]`,
      dynamoAttr: 'L',
      jsonSchema: schema,
    };
  }

  if (schema.type === 'object') {
    if (schema.additionalProperties && typeof schema.additionalProperties === 'object') {
      const valueSchema = normalizeSchema(
        schema.additionalProperties,
        `${jsonPointer}/additionalProperties`,
      );
      const mappedValue = mapSchemaType(valueSchema, `${jsonPointer}/additionalProperties`);
      return {
        tsType: `Record<string, ${mappedValue.tsType}>`,
        dynamoAttr: 'M',
        jsonSchema: schema,
      };
    }
    return {
      tsType: 'Record<string, unknown>',
      dynamoAttr: 'M',
      jsonSchema: schema,
    };
  }

  throw new Error(`${jsonPointer}: unsupported schema type.`);
}

function normalizeSchema(schema: unknown, jsonPointer: string): OpenApiSchema {
  if (!schema || typeof schema !== 'object' || Array.isArray(schema)) {
    throw new Error(`${jsonPointer}: schema must be an object.`);
  }
  return schema as OpenApiSchema;
}

function refToTypeName(reference: string): string {
  const parts = reference.split('/');
  const refName = parts[parts.length - 1];
  if (!refName) {
    return 'unknown';
  }
  return refName.replaceAll('~1', '/').replaceAll('~0', '~');
}

function escapeLiteral(value: string): string {
  return value.replaceAll("'", "\\'");
}
