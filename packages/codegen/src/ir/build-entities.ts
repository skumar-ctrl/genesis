import type { OpenApiDocument, OpenApiSchema } from '../loader/openapi-document.js';
import type { DtoModel, EntityModel, FieldModel } from './model.js';
import { readEntityExtensions, readFieldExtensions, readServiceExtensions } from './extensions.js';
import { deriveEntityNames, toScreamingSnakeCase } from './names.js';
import { mapSchemaType } from './type-map.js';

export interface BuildEntitiesResult {
  entities: EntityModel[];
  dtos: DtoModel[];
}

export function buildEntities(document: OpenApiDocument): BuildEntitiesResult {
  const schemas = document.components?.schemas ?? {};
  const service = readServiceExtensions(document);
  const serviceName = service.name ?? 'service';

  const entities: EntityModel[] = [];
  const dtos: DtoModel[] = [];

  for (const [schemaName, schemaValue] of Object.entries(schemas)) {
    const schema = normalizeSchema(schemaValue);
    const extensions = readEntityExtensions(schema);
    const jsonPointer = `#/components/schemas/${schemaName}`;

    if (!extensions.isEntity) {
      dtos.push({ name: schemaName, jsonPointer });
      continue;
    }

    const requiredFields = new Set(Array.isArray(schema.required) ? schema.required : []);
    const fields = buildFields(schema, jsonPointer, requiredFields);
    const names = deriveEntityNames(schemaName, serviceName);

    entities.push({
      name: schemaName,
      table: {
        logicalName: extensions.table ?? schemaName,
        physicalNameEnvVar: names.tableNameEnvVar,
        keyPrefix: `${toScreamingSnakeCase(schemaName)}#`,
      },
      keys: {
        partition: extensions.keys?.partition ?? 'id',
        sort: extensions.keys?.sort,
      },
      indexes: extensions.indexes,
      ttlField: extensions.ttlField,
      fields,
      jsonPointer,
    });
  }

  return { entities, dtos };
}

function buildFields(
  schema: OpenApiSchema,
  basePointer: string,
  requiredFields: Set<string>,
): FieldModel[] {
  const properties = schema.properties ?? {};
  const fields: FieldModel[] = [];

  for (const [fieldName, fieldSchemaValue] of Object.entries(properties)) {
    const fieldSchema = normalizeSchema(fieldSchemaValue);
    const fieldPointer = `${basePointer}/properties/${fieldName}`;
    const mappedType = mapSchemaType(fieldSchema, fieldPointer);
    const fieldExtensions = readFieldExtensions(fieldSchema);

    fields.push({
      name: fieldName,
      tsType: mappedType.tsType,
      jsonSchema: mappedType.jsonSchema,
      dynamoAttr: mappedType.dynamoAttr,
      required: requiredFields.has(fieldName),
      nullable: fieldSchema.nullable === true,
      description: typeof fieldSchema.description === 'string' ? fieldSchema.description : undefined,
      immutable: fieldExtensions.immutable,
      generated: fieldExtensions.generated,
    });
  }

  return fields;
}

function normalizeSchema(value: unknown): OpenApiSchema {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return {};
  }
  return value as OpenApiSchema;
}
