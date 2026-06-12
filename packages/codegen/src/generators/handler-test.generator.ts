import type { Generator, GeneratedFile } from './generator.js';
import type { EndpointModel, ServiceModel } from '../ir/model.js';
import { buildManagedHeader } from '../write/markers.js';
import { toCamelCase, toKebabCase } from '../ir/names.js';

/**
 * Emits a unit test per entity-linked handler under `tests/unit`. The service
 * and repository modules are mocked so the test exercises the handler's request
 * parsing, success framing, and error mapping without touching AWS. This keeps
 * the generated CRUD handlers above the scaffold's coverage thresholds
 * (`collectCoverageFrom: src/handlers/**`).
 */
export const handlerTestGenerator: Generator = {
  kind: 'handler-test',
  generate(model: ServiceModel): GeneratedFile[] {
    return model.endpoints
      .filter((endpoint) => endpoint.entity !== undefined && !isHealthContract(endpoint))
      .map((endpoint) => buildHandlerTestFile(endpoint));
  },
};

function buildHandlerTestFile(endpoint: EndpointModel): GeneratedFile {
  const functionName = toCamelCase(endpoint.operationId);
  const entityKebab = toKebabCase(endpoint.entity ?? '');
  const successStatusCode = resolveSuccessStatusCode(endpoint);
  const body = [
    `import { ${functionName} } from '../../src/handlers/${functionName}.js';`,
    '',
    `// Mock the service + repository so the handler never reaches DynamoDB.`,
    `jest.mock('../../src/services/${entityKebab}.service.js', () => ({`,
    `  ${pascalFromKebab(entityKebab)}Service: class {`,
    `    async ${functionName}(): Promise<unknown> {`,
    '      return undefined;',
    '    }',
    '  },',
    '}));',
    `jest.mock('../../src/repositories/${entityKebab}.repository.js', () => ({`,
    `  ${pascalFromKebab(entityKebab)}Repository: class {},`,
    '}));',
    '',
    `describe('${functionName} handler', () => {`,
    `  it('returns ${successStatusCode} for a valid request body', async () => {`,
    `    const response = await ${functionName}({ body: JSON.stringify({}) });`,
    `    expect(response.statusCode).toBe(${successStatusCode});`,
    '  });',
    '',
    `  it('returns an error response when the body is invalid JSON', async () => {`,
    `    const response = await ${functionName}({ body: '{ invalid json' });`,
    '    expect(response.statusCode).toBeGreaterThanOrEqual(400);',
    '  });',
    '',
    `  it('returns ${successStatusCode} when no body is provided', async () => {`,
    `    const response = await ${functionName}({});`,
    `    expect(response.statusCode).toBe(${successStatusCode});`,
    '  });',
    '',
    `  it('handles a missing event', async () => {`,
    `    const response = await ${functionName}(undefined);`,
    `    expect(response.statusCode).toBe(${successStatusCode});`,
    '  });',
    '});',
  ].join('\n');

  const header = buildManagedHeader({
    sourcePointer: endpoint.jsonPointer,
    content: body,
  });

  return {
    path: `tests/unit/${functionName}.handler.test.ts`,
    contents: `${header}\n\n${body}\n`,
    ownership: 'full',
    sourcePointer: endpoint.jsonPointer,
  };
}

function pascalFromKebab(kebab: string): string {
  return kebab
    .split('-')
    .filter(Boolean)
    .map((segment) => segment[0]!.toUpperCase() + segment.slice(1))
    .join('');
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

function isHealthContract(endpoint: EndpointModel): boolean {
  const isHealth =
    endpoint.method === 'GET' && endpoint.path === '/health' && endpoint.operationId === 'getHealth';
  const isWarmup =
    endpoint.method === 'GET' && endpoint.path === '/warmup' && endpoint.operationId === 'getWarmup';
  return isHealth || isWarmup;
}
