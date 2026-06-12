import type { Generator, GeneratedFile } from './generator.js';
import type { EndpointModel, ServiceModel } from '../ir/model.js';
import { buildManagedHeader } from '../write/markers.js';
import { toCamelCase, toKebabCase, toPascalCase } from '../ir/names.js';

export const handlerGenerator: Generator = {
  kind: 'handler',
  generate(model: ServiceModel): GeneratedFile[] {
    return model.endpoints.map((endpoint) => buildHandlerFile(endpoint));
  },
};

function buildHandlerFile(endpoint: EndpointModel): GeneratedFile {
  if (isHealthHandler(endpoint)) {
    return buildStatusHandlerFile(endpoint, 'ok');
  }
  if (isWarmupHandler(endpoint)) {
    return buildStatusHandlerFile(endpoint, 'warm');
  }
  const functionName = toCamelCase(endpoint.operationId);
  const operationType = toPascalCase(endpoint.operationId);
  const requestType = `${operationType}Request`;
  const responseType = `${operationType}Response`;
  const successStatusCode = resolveSuccessStatusCode(endpoint);
  const entityServiceImport = endpoint.entity
    ? [
        `import { ${toPascalCase(endpoint.entity)}Service } from '../services/${toKebabCase(endpoint.entity)}.service.js';`,
        `import { ${toPascalCase(endpoint.entity)}Repository } from '../repositories/${toKebabCase(endpoint.entity)}.repository.js';`,
      ]
    : [];
  const entityServiceFactory = endpoint.entity
    ? `const service = new ${toPascalCase(endpoint.entity)}Service(new ${toPascalCase(endpoint.entity)}Repository());`
    : '';
  const body = [
    "import createHttpError from 'http-errors';",
    ...entityServiceImport,
    `import type { ${requestType}, ${responseType} } from '../dtos/${toKebabCase(endpoint.operationId)}.dto.js';`,
    '',
    entityServiceFactory,
    '',
    `/**`,
    ` * Handle ${endpoint.operationId} requests from the HTTP router.`,
    ` */`,
    `export async function ${functionName}(event: unknown): Promise<{ statusCode: number; body: string }> {`,
    '  try {',
    '    const request = extractRequest(event);',
    '    return {',
    `      statusCode: ${successStatusCode},`,
    `      body: JSON.stringify(await invokeService(request as ${requestType})),`,
    '    };',
    '  } catch (error) {',
    '    return mapHandlerError(error);',
    '  }',
    '}',
    '',
    `async function invokeService(request: ${requestType}): Promise<${responseType}> {`,
    endpoint.entity
      ? `  return await service.${functionName}(request) as ${responseType};`
      : `  throw new Error('NotImplemented: ${functionName}');`,
    '}',
    '',
    'function extractRequest(event: unknown): Record<string, unknown> {',
    "  if (!event || typeof event !== 'object') {",
    '    return {};',
    '  }',
    '  const normalizedEvent = event as {',
    '    body?: string;',
    '    pathParameters?: Record<string, string>;',
    '    queryStringParameters?: Record<string, string>;',
    '  };',
    '  const request: Record<string, unknown> = {',
    '    ...(normalizedEvent.pathParameters ?? {}),',
    '    ...(normalizedEvent.queryStringParameters ?? {}),',
    '  };',
    "  if (typeof normalizedEvent.body === 'string' && normalizedEvent.body.trim().length > 0) {",
    '    try {',
    '      const parsed = JSON.parse(normalizedEvent.body) as Record<string, unknown>;',
    '      return { ...request, ...parsed };',
    '    } catch {',
    "      const httpError = createHttpError(400, 'Invalid request body JSON');",
    '      throw httpError;',
    '    }',
    '  }',
    '  return request;',
    '}',
    '',
    'function mapHandlerError(error: unknown): { statusCode: number; body: string } {',
    "  const fallback = createHttpError(500, 'Internal server error');",
    "  const errorWithStatus = (error as { statusCode?: number; message?: string }) ?? {};",
    '  const statusCode = errorWithStatus.statusCode ?? fallback.statusCode;',
    '  const message = errorWithStatus.message ?? fallback.message;',
    '  return {',
    '    statusCode,',
    "    body: JSON.stringify({ code: 'INTERNAL_ERROR', message }),",
    '  };',
    '}',
  ].join('\n');
  const header = buildManagedHeader({
    sourcePointer: endpoint.jsonPointer,
    content: body,
  });

  return {
    path: `src/handlers/${functionName}.ts`,
    contents: `${header}\n\n${body}\n`,
    ownership: 'full',
    sourcePointer: endpoint.jsonPointer,
  };
}

function resolveSuccessStatusCode(endpoint: EndpointModel): number {
  if (endpoint.method === 'POST') {
    return 201;
  }
  if (endpoint.method === 'DELETE') {
    return 204;
  }
  return 200;
}

function buildStatusHandlerFile(
  endpoint: EndpointModel,
  status: 'ok' | 'warm',
): GeneratedFile {
  const functionName = toCamelCase(endpoint.operationId);
  const description =
    status === 'ok'
      ? 'Returns 200 OK when the service is healthy.'
      : 'Returns 200 OK to keep the Lambda warm.';
  const body = [
    "import createHttpError from 'http-errors';",
    '',
    `/** ${description} */`,
    `export async function ${functionName}(): Promise<{ statusCode: number; body: string }> {`,
    '  void createHttpError;',
    `  return { statusCode: 200, body: JSON.stringify({ status: '${status}' }) };`,
    '}',
  ].join('\n');
  const header = buildManagedHeader({
    sourcePointer: endpoint.jsonPointer,
    content: body,
  });

  return {
    path: `src/handlers/${functionName}.ts`,
    contents: `${header}\n\n${body}\n`,
    ownership: 'full',
    sourcePointer: endpoint.jsonPointer,
  };
}

function isHealthHandler(endpoint: EndpointModel): boolean {
  return endpoint.method === 'GET' && endpoint.path === '/health' && endpoint.operationId === 'getHealth';
}

function isWarmupHandler(endpoint: EndpointModel): boolean {
  return endpoint.method === 'GET' && endpoint.path === '/warmup' && endpoint.operationId === 'getWarmup';
}
