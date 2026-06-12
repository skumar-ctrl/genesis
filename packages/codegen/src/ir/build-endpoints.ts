import type {
  OpenApiDocument,
  OpenApiOperation,
  OpenApiParameter,
  OpenApiResponse,
  OpenApiSchema,
} from '../loader/openapi-document.js';
import type { EndpointModel, ParamModel, ResponseModel } from './model.js';
import { readOperationExtensions } from './extensions.js';
import { mapSchemaType } from './type-map.js';

const HTTP_METHODS = ['get', 'post', 'put', 'patch', 'delete'] as const;
const ORIGINAL_REF_EXTENSION = 'x-genesis-original-ref';

export function buildEndpoints(document: OpenApiDocument): EndpointModel[] {
  const endpoints: EndpointModel[] = [];

  for (const [path, pathItemValue] of Object.entries(document.paths)) {
    const pathItem = normalizeRecord(pathItemValue);
    const pathParameters = parseParameters(pathItem.parameters);

    for (const method of HTTP_METHODS) {
      const operationValue = pathItem[method];
      const operation = normalizeOperation(operationValue);
      if (!operation) {
        continue;
      }

      const extensions = readOperationExtensions(operation);
      const operationParameters = parseParameters(operation.parameters);
      const allParameters = mergePathAndOperationParameters(pathParameters, operationParameters);

      const pathParams = allParameters.filter((parameter) => parameter.location === 'path');
      const queryParams = allParameters.filter((parameter) => parameter.location === 'query');

      endpoints.push({
        operationId:
          typeof operation.operationId === 'string'
            ? operation.operationId
            : fallbackOperationId(method.toUpperCase(), path),
        method: method.toUpperCase() as EndpointModel['method'],
        path,
        summary: typeof operation.summary === 'string' ? operation.summary : '',
        description: typeof operation.description === 'string' ? operation.description : undefined,
        tags: parseTags(operation.tags),
        auth: extensions.auth,
        entity: extensions.entity,
        operation: extensions.operation,
        idempotent: extensions.idempotent,
        pathParams,
        queryParams,
        requestDto: resolveRequestDto(operation.requestBody),
        responses: parseResponses(operation.responses),
        jsonPointer: `#/paths/${encodePath(path)}/${method}`,
      });
    }
  }

  return endpoints;
}

function parseTags(tags: unknown): string[] {
  if (!Array.isArray(tags)) {
    return [];
  }
  return tags.filter((value): value is string => typeof value === 'string');
}

function parseParameters(parameters: unknown): ParamModel[] {
  if (!Array.isArray(parameters)) {
    return [];
  }

  const parsed: ParamModel[] = [];
  for (const parameterValue of parameters) {
    const parameter = normalizeParameter(parameterValue);
    if (!parameter || typeof parameter.name !== 'string') {
      continue;
    }
    const location = parameter.in === 'path' ? 'path' : parameter.in === 'query' ? 'query' : null;
    if (!location) {
      continue;
    }

    const schema = normalizeSchema(parameter.schema);
    const mappedSchema = mapSchemaType(
      schema,
      `#/components/parameters/${parameter.name}`,
    );
    parsed.push({
      name: parameter.name,
      required: parameter.required === true || location === 'path',
      tsType: mappedSchema.tsType,
      jsonSchema: mappedSchema.jsonSchema,
      location,
    });
  }
  return parsed;
}

function mergePathAndOperationParameters(
  pathParameters: ParamModel[],
  operationParameters: ParamModel[],
): ParamModel[] {
  const merged = new Map<string, ParamModel>();

  for (const parameter of pathParameters) {
    merged.set(`${parameter.location}:${parameter.name}`, parameter);
  }
  for (const parameter of operationParameters) {
    merged.set(`${parameter.location}:${parameter.name}`, parameter);
  }

  return [...merged.values()];
}

function parseResponses(responses: unknown): ResponseModel[] {
  if (!responses || typeof responses !== 'object' || Array.isArray(responses)) {
    return [];
  }

  const parsed: ResponseModel[] = [];
  for (const [statusCode, responseValue] of Object.entries(responses)) {
    const response = normalizeResponse(responseValue);
    const schema = extractFirstResponseSchema(response);
    const schemaRef = resolveSchemaRef(schema);
    parsed.push({
      statusCode,
      dtoName: schemaRef ? refToTypeName(schemaRef) : undefined,
    });
  }

  return parsed;
}

function resolveRequestDto(requestBody: unknown): string | undefined {
  if (!requestBody || typeof requestBody !== 'object' || Array.isArray(requestBody)) {
    return undefined;
  }
  const content = (requestBody as { content?: unknown }).content;
  if (!content || typeof content !== 'object' || Array.isArray(content)) {
    return undefined;
  }
  for (const mediaType of Object.values(content)) {
    if (!mediaType || typeof mediaType !== 'object' || Array.isArray(mediaType)) {
      continue;
    }
    const schema = (mediaType as { schema?: unknown }).schema;
    if (!schema || typeof schema !== 'object' || Array.isArray(schema)) {
      continue;
    }
    const ref = resolveSchemaRef(schema as OpenApiSchema);
    if (typeof ref === 'string') {
      return refToTypeName(ref);
    }
  }
  return undefined;
}

function extractFirstResponseSchema(response: OpenApiResponse | null): OpenApiSchema | undefined {
  if (!response?.content) {
    return undefined;
  }
  for (const mediaType of Object.values(response.content)) {
    if (!mediaType || typeof mediaType !== 'object' || Array.isArray(mediaType)) {
      continue;
    }
    const schema = (mediaType as { schema?: unknown }).schema;
    if (schema && typeof schema === 'object' && !Array.isArray(schema)) {
      return schema as OpenApiSchema;
    }
  }
  return undefined;
}

function normalizeRecord(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return {};
  }
  return value as Record<string, unknown>;
}

function normalizeOperation(value: unknown): OpenApiOperation | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return null;
  }
  return value as OpenApiOperation;
}

function normalizeParameter(value: unknown): OpenApiParameter | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return null;
  }
  return value as OpenApiParameter;
}

function normalizeResponse(value: unknown): OpenApiResponse | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return null;
  }
  return value as OpenApiResponse;
}

function normalizeSchema(value: unknown): OpenApiSchema {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return {};
  }
  return value as OpenApiSchema;
}

function resolveSchemaRef(schema: OpenApiSchema | undefined): string | undefined {
  if (!schema) {
    return undefined;
  }
  if (typeof schema.$ref === 'string') {
    return schema.$ref;
  }
  const originalRef = schema[ORIGINAL_REF_EXTENSION];
  return typeof originalRef === 'string' ? originalRef : undefined;
}

function refToTypeName(reference: string): string {
  const parts = reference.split('/');
  const name = parts[parts.length - 1];
  if (!name) {
    return 'UnknownSchema';
  }
  return name.replaceAll('~1', '/').replaceAll('~0', '~');
}

function fallbackOperationId(method: string, path: string): string {
  const normalizedPath = path.replaceAll('{', '').replaceAll('}', '').replaceAll('/', ' ');
  const words = normalizedPath
    .split(/\s+/)
    .filter(Boolean)
    .map((part) => part[0]!.toUpperCase() + part.slice(1));
  return `${method.toLowerCase()}${words.join('')}`;
}

function encodePath(path: string): string {
  return path.replaceAll('~', '~0').replaceAll('/', '~1');
}
