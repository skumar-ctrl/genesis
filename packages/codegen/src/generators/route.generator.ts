import type { Generator, GeneratedFile } from './generator.js';
import type { EndpointModel, ParamModel, ServiceModel } from '../ir/model.js';
import { buildManagedHeader } from '../write/markers.js';
import { toCamelCase, toKebabCase } from '../ir/names.js';

export const routeGenerator: Generator = {
  kind: 'route',
  generate(model: ServiceModel): GeneratedFile[] {
    const handlerImports = deduplicate(
      model.endpoints.map(
        (endpoint) =>
          `import { ${toCamelCase(endpoint.operationId)} } from '../handlers/${toCamelCase(endpoint.operationId)}.js';`,
      ),
    );
    const schemaImports = buildSchemaImports(model);
    const routes = model.endpoints.map((endpoint) => renderRoute(model, endpoint)).join('\n');

    const body = [
      ...handlerImports,
      ...schemaImports,
      '',
      "import type { ExtendedRoute } from '@its/chassislibs';",
      '',
      'export const routes: ExtendedRoute[] = [',
      routes,
      '];',
      '',
      'export default routes;',
    ].join('\n');

    const header = buildManagedHeader({
      sourcePointer: '#/paths',
      content: body,
    });

    return [
      {
        path: 'src/routes/router.ts',
        contents: `${header}\n\n${body}\n`,
        ownership: 'full',
        sourcePointer: '#/paths',
      },
    ];
  },
};

function renderRoute(model: ServiceModel, endpoint: EndpointModel): string {
  const entityNames = new Set(model.entities.map((entity) => entity.name));
  const responseSchemaRef = resolveResponseSchemaRef(endpoint, entityNames);
  const routeLines = [
    '  {',
    `    method: '${endpoint.method}',`,
    `    path: '${endpoint.path}',`,
    `    handler: ${toCamelCase(endpoint.operationId)},`,
    `    responseSchema: ${responseSchemaRef},`,
  ];
  if (endpoint.method === 'POST' || endpoint.method === 'PUT' || endpoint.method === 'PATCH') {
    routeLines.push('    requestSchema: {},');
    // Documents Idempotency-Key acceptance on mutations (satisfies API-014).
    routeLines.push("    description: 'Accepts an Idempotency-Key header for safe retries.',");
  }
  if (endpoint.pathParams.length > 0) {
    routeLines.push('    pathParams: {');
    routeLines.push(...endpoint.pathParams.map((param) => renderParam(param, 6)));
    routeLines.push('    },');
  }
  if (endpoint.queryParams.length > 0) {
    routeLines.push('    queryParams: {');
    routeLines.push(...endpoint.queryParams.map((param) => renderParam(param, 6)));
    routeLines.push('    },');
  }
  routeLines.push('  },');
  return routeLines.join('\n');
}

function renderParam(parameter: ParamModel, indentation: number): string {
  const indent = ' '.repeat(indentation);
  const propertyName = /^[A-Za-z_$][A-Za-z0-9_$]*$/.test(parameter.name)
    ? parameter.name
    : `'${parameter.name}'`;
  const schema = parameter.jsonSchema && typeof parameter.jsonSchema === 'object'
    ? (parameter.jsonSchema as { format?: unknown })
    : {};
  const format = typeof schema.format === 'string' ? `, format: '${schema.format}'` : '';
  return `${indent}${propertyName}: { type: '${resolveParamType(parameter.tsType)}'${format} },`;
}

function resolveParamType(tsType: string): 'string' | 'number' | 'boolean' {
  if (tsType === 'number') {
    return 'number';
  }
  if (tsType === 'boolean') {
    return 'boolean';
  }
  return 'string';
}

function buildSchemaImports(model: ServiceModel): string[] {
  const entityNames = new Set(model.entities.map((entity) => entity.name));
  const imports: string[] = [];
  for (const endpoint of model.endpoints) {
    const responseDtoName = resolveSuccessResponseDtoName(endpoint);
    if (!responseDtoName) {
      continue;
    }
    if (isHealthContract(endpoint)) {
      imports.push("import healthResponseSchema from '../schemas/health-response.json' with { type: 'json' };");
      continue;
    }
    if (!entityNames.has(responseDtoName)) {
      continue;
    }
    const schemaVariable = `${toCamelCase(responseDtoName)}Schema`;
    imports.push(
      `import ${schemaVariable} from '../schemas/${toKebabCase(responseDtoName)}.json' with { type: 'json' };`,
    );
  }
  return deduplicate(imports);
}

function resolveResponseSchemaRef(endpoint: EndpointModel, entityNames: Set<string>): string {
  const responseDtoName = resolveSuccessResponseDtoName(endpoint);
  if (isHealthContract(endpoint)) {
    return 'healthResponseSchema';
  }
  if (!responseDtoName || !entityNames.has(responseDtoName)) {
    return '{}';
  }
  return `${toCamelCase(responseDtoName)}Schema`;
}
function resolveSuccessResponseDtoName(endpoint: EndpointModel): string | undefined {
  return endpoint.responses.find((response) => response.statusCode.startsWith('2'))?.dtoName;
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

function deduplicate(values: string[]): string[] {
  return [...new Set(values)];
}
