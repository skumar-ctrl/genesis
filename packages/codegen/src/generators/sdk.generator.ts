import type { EndpointModel, ParamModel, ServiceModel } from '../ir/model.js';
import { toCamelCase, toKebabCase, toPascalCase } from '../ir/names.js';
import { buildManagedHeader } from '../write/markers.js';
import type { GeneratedFile, Generator } from './generator.js';

const TYPESCRIPT_VERSION = '5.5.4';

export const sdkGenerator: Generator = {
  kind: 'sdk',
  generate(model: ServiceModel): GeneratedFile[] {
    if (model.endpoints.length === 0) {
      return [];
    }

    const generatedTypesBody = renderGeneratedTypes(model.endpoints);
    const clientBody = renderClient(model.endpoints);
    const packageJsonBody = renderPackageJson(model.service.name);
    const tsconfigBody = renderTsconfig();

    return [
      {
        path: 'sdk/package.json',
        contents: `${packageJsonBody}\n`,
        ownership: 'full',
        sourcePointer: '#/x-its-service',
      },
      {
        path: 'sdk/tsconfig.json',
        contents: `${tsconfigBody}\n`,
        ownership: 'full',
        sourcePointer: '#/x-its-service',
      },
      {
        path: 'sdk/src/generated.d.ts',
        contents: `${buildManagedHeader({ sourcePointer: '#/paths', content: generatedTypesBody })}\n\n${generatedTypesBody}\n`,
        ownership: 'full',
        sourcePointer: '#/paths',
      },
      {
        path: 'sdk/src/client.ts',
        contents: `${buildManagedHeader({ sourcePointer: '#/paths', content: clientBody })}\n\n${clientBody}\n`,
        ownership: 'full',
        sourcePointer: '#/paths',
      },
    ];
  },
};

function renderGeneratedTypes(endpoints: EndpointModel[]): string {
  const schemaNames = collectSchemaNames(endpoints);
  const lines: string[] = [];
  lines.push('export type AuthTokenResolver = string | (() => string | Promise<string>);');
  lines.push('');

  for (const schemaName of schemaNames) {
    lines.push(`export type ${schemaAliasName(schemaName)} = Record<string, unknown>;`);
  }
  if (schemaNames.length > 0) {
    lines.push('');
  }
  for (const endpoint of endpoints) {
    const operationBase = toPascalCase(endpoint.operationId);
    lines.push(`export type ${operationBase}Request = ${resolveOperationRequestType(endpoint)};`);
    lines.push(`export type ${operationBase}Response = ${resolveOperationResponseType(endpoint)};`);
    lines.push('');
  }
  return lines.join('\n').trimEnd();
}

function renderClient(endpoints: EndpointModel[]): string {
  const operationTypes = endpoints.flatMap((endpoint) => {
    const operationBase = toPascalCase(endpoint.operationId);
    return [`${operationBase}Request`, `${operationBase}Response`];
  });
  const allTypes = ['AuthTokenResolver', ...operationTypes];

  const typeImport = `import type { ${allTypes.join(', ')} } from './generated.js';`;
  const methods = endpoints.map((endpoint) => renderClientMethod(endpoint)).join('\n\n');

  return [
    typeImport,
    '',
    'interface SdkClientOptions {',
    '  baseUrl: string;',
    '  fetchImpl?: typeof fetch;',
    '  headers?: Record<string, string>;',
    '  authToken?: AuthTokenResolver;',
    "  authHeaderName?: string;",
    '}',
    '',
    'export class ServiceSdkClient {',
    '  private readonly baseUrl: string;',
    '  private readonly fetchImpl: typeof fetch;',
    '  private readonly headers: Record<string, string>;',
    '  private readonly authToken?: AuthTokenResolver;',
    '  private readonly authHeaderName: string;',
    '',
    '  public constructor(options: SdkClientOptions) {',
    "    this.baseUrl = options.baseUrl.replace(/\\/$/, '');",
    '    this.fetchImpl = options.fetchImpl ?? fetch;',
    '    this.headers = options.headers ?? {};',
    '    this.authToken = options.authToken;',
    "    this.authHeaderName = options.authHeaderName ?? 'authorization';",
    '  }',
    '',
    methods,
    '',
    '  private buildUrl(pathname: string, query?: Record<string, string | number | boolean | undefined>): string {',
    '    if (!query) {',
    '      return `${this.baseUrl}${pathname}`;',
    '    }',
    '    const searchParams = new URLSearchParams();',
    '    for (const [key, value] of Object.entries(query)) {',
    '      if (value === undefined) {',
    '        continue;',
    '      }',
    '      searchParams.set(key, String(value));',
    '    }',
    '    const suffix = searchParams.toString();',
    '    return suffix.length > 0 ? `${this.baseUrl}${pathname}?${suffix}` : `${this.baseUrl}${pathname}`;',
    '  }',
    '',
    '  private interpolatePath(',
    '    pathTemplate: string,',
    '    pathParams?: Record<string, string | number | boolean | undefined>,',
    '  ): string {',
    '    return pathTemplate.replace(/\\{([^}]+)\\}/g, (_match, parameterName: string) => {',
    '      const value = pathParams?.[parameterName];',
    '      if (value === undefined) {',
    '        throw new Error(`Missing required path parameter: ${parameterName}`);',
    '      }',
    '      return encodeURIComponent(String(value));',
    '    });',
    '  }',
    '',
    '  private async buildHeaders(requiresAuth: boolean, includeJsonBody: boolean): Promise<Record<string, string>> {',
    '    const headers: Record<string, string> = { ...this.headers };',
    '    if (includeJsonBody) {',
    "      headers['content-type'] = 'application/json';",
    '    }',
    '    if (!requiresAuth) {',
    '      return headers;',
    '    }',
    '    const token = await this.resolveAuthToken();',
    '    if (!token) {',
    '      return headers;',
    '    }',
    '    headers[this.authHeaderName] = this.authHeaderName.toLowerCase() === \'authorization\'',
    "      ? token.startsWith('Bearer ') ? token : `Bearer ${token}`",
    '      : token;',
    '    return headers;',
    '  }',
    '',
    '  private async resolveAuthToken(): Promise<string | undefined> {',
    '    if (!this.authToken) {',
    '      return undefined;',
    '    }',
    '    if (typeof this.authToken === \'string\') {',
    '      return this.authToken;',
    '    }',
    '    return await this.authToken();',
    '  }',
    '}',
  ].join('\n');
}

function renderClientMethod(endpoint: EndpointModel): string {
  const operationBase = toPascalCase(endpoint.operationId);
  const methodName = toCamelCase(endpoint.operationId);
  const requestType = `${operationBase}Request`;
  const responseType = `${operationBase}Response`;
  const hasPathParameters = endpoint.pathParams.length > 0;
  const hasQueryParameters = endpoint.queryParams.length > 0;
  const hasRequestBody = endpoint.requestDto !== undefined && endpoint.method !== 'GET' && endpoint.method !== 'DELETE';
  const hasRequestInput = hasPathParameters || hasQueryParameters || hasRequestBody;
  const requiresAuth = endpoint.auth !== 'none';
  const hasTypedResponseBody = resolveOperationResponseType(endpoint) !== 'void';

  const signature = hasRequestInput
    ? `  public async ${methodName}(input: ${requestType}): Promise<${responseType}> {`
    : `  public async ${methodName}(): Promise<${responseType}> {`;
  const pathInput = hasPathParameters ? 'input.path' : 'undefined';
  const queryInput = hasQueryParameters ? ', input.query' : '';
  const bodyLine = hasRequestBody ? '      body: JSON.stringify(input.body),' : '';
  const requestLines = [`      method: '${endpoint.method}',`, '      headers,'];
  if (hasRequestBody) {
    requestLines.push(bodyLine);
  }

  return [
    signature,
    `    const resolvedPath = this.interpolatePath('${endpoint.path}', ${pathInput});`,
    `    const url = this.buildUrl(resolvedPath${queryInput});`,
    `    const headers = await this.buildHeaders(${requiresAuth}, ${hasRequestBody});`,
    '    const response = await this.fetchImpl(url, {',
    ...requestLines,
    '    });',
    '    if (!response.ok) {',
    `      throw new Error(\`SDK request failed for ${endpoint.operationId} with status \${response.status}\`);`,
    '    }',
    ...(hasTypedResponseBody
      ? [`    return (await response.json()) as ${responseType};`]
      : [`    return undefined as ${responseType};`]),
    '  }',
  ].join('\n');
}

function renderPackageJson(serviceName: string): string {
  const normalizedService = toKebabCase(serviceName || 'service');
  return JSON.stringify(
    {
      name: `@its/${normalizedService}-sdk`,
      version: '0.0.0',
      private: true,
      type: 'module',
      scripts: {
        build: 'tsc --project tsconfig.json --noEmit',
        typecheck: 'tsc --project tsconfig.json --noEmit',
      },
      devDependencies: {
        typescript: TYPESCRIPT_VERSION,
      },
    },
    null,
    2,
  );
}

function renderTsconfig(): string {
  return JSON.stringify(
    {
      compilerOptions: {
        target: 'ES2022',
        module: 'NodeNext',
        moduleResolution: 'NodeNext',
        lib: ['ES2022', 'DOM'],
        strict: true,
        noEmit: true,
      },
      include: ['src/**/*.ts'],
    },
    null,
    2,
  );
}

function collectSchemaNames(endpoints: EndpointModel[]): string[] {
  const names = new Set<string>();
  for (const endpoint of endpoints) {
    if (endpoint.requestDto) {
      names.add(endpoint.requestDto);
    }
    for (const response of endpoint.responses) {
      if (response.dtoName) {
        names.add(response.dtoName);
      }
    }
  }
  return [...names].sort((left, right) => left.localeCompare(right));
}

function resolveOperationRequestType(endpoint: EndpointModel): string {
  const fields: string[] = [];
  if (endpoint.pathParams.length > 0) {
    fields.push(`path: { ${renderParameterMembers(endpoint.pathParams)} }`);
  }
  if (endpoint.queryParams.length > 0) {
    const hasRequiredQuery = endpoint.queryParams.some((parameter) => parameter.required);
    const optionalMarker = hasRequiredQuery ? '' : '?';
    fields.push(`query${optionalMarker}: { ${renderParameterMembers(endpoint.queryParams)} }`);
  }
  if (endpoint.requestDto && endpoint.method !== 'GET' && endpoint.method !== 'DELETE') {
    fields.push(`body: ${schemaAliasName(endpoint.requestDto)}`);
  }
  if (fields.length === 0) {
    return 'Record<string, never>';
  }
  return `{ ${fields.join('; ')} }`;
}

function resolveOperationResponseType(endpoint: EndpointModel): string {
  const successResponse = endpoint.responses.find((response) => response.statusCode.startsWith('2'));
  if (!successResponse?.dtoName) {
    return 'void';
  }
  return schemaAliasName(successResponse.dtoName);
}

function renderParameterMembers(parameters: ParamModel[]): string {
  return parameters
    .map((parameter) => {
      const optionalMarker = parameter.required ? '' : '?';
      return `${escapeTypePropertyName(parameter.name)}${optionalMarker}: ${parameter.tsType}`;
    })
    .join('; ');
}

function escapeTypePropertyName(name: string): string {
  if (/^[a-zA-Z_$][a-zA-Z0-9_$]*$/.test(name)) {
    return name;
  }
  return `'${name}'`;
}

function schemaAliasName(name: string): string {
  return `Sdk${toPascalCase(name)}`;
}
