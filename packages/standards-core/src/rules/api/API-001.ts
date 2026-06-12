import { mkdir, readFile } from 'fs/promises';
import { writeFileForce } from '@genesis/engine';
import { existsSync } from 'fs';
import { dirname, extname, join, resolve } from 'path';
import yaml from 'js-yaml';
import type { FixResult, ResolvedRuleConfig, Rule, RuleContext, Violation } from '@genesis/engine';
import { violation } from '../architecture/helpers.js';
import type { RouteMatch, RouteSource } from './helpers.js';
import { normalizeRoutePath, readRouteSources } from './helpers.js';

const RULE_ID = 'API-001';
const OPENAPI_PATH = join('docs', 'openapi.yaml');
const ENVELOPE_FIELDS = ['data', 'success'] as const;

const STUB = `openapi: "3.0.3"
info:
  title: Service API
  version: "1.0.0"
paths:
  /health:
    get:
      summary: Health check
      responses:
        "200":
          description: OK
  /warmup:
    get:
      summary: Warmup
      responses:
        "200":
          description: OK
`;

export const API001: Rule = {
  metadata: {
    id: RULE_ID,
    name: 'OpenAPI specification at docs/openapi.yaml',
    category: 'api',
    severity: 'error',
    description: 'docs/openapi.yaml must exist (not openapi.yaml at repo root).',
    rationale: 'The standards require an OpenAPI spec under docs/ so documentation lives alongside source, not at the repo root.',
    autoFixAvailable: true,
    appliesTo: ['service', 'production-service'],
    tags: ['openapi', 'documentation'],
    standardsSection: 'API Rule 15',
    sinceVersion: '1.0',
  },
  configSchema: { type: 'object', properties: {}, additionalProperties: false },
  defaultConfig: {},

  async validate(context: RuleContext, _config: ResolvedRuleConfig): Promise<Violation[]> {
    const openapiPath = join(context.projectRoot, OPENAPI_PATH);
    if (!existsSync(openapiPath)) {
      return [
        violation(
          RULE_ID,
          'error',
          openapiPath,
          'docs/openapi.yaml is missing.',
          'Create docs/openapi.yaml with a valid OpenAPI 3.x specification.',
          { autoFixAvailable: true },
        ),
      ];
    }

    const violations: Violation[] = [];
    const routeSources = await readRouteSources(context.projectRoot);
    if (routeSources.length === 0) {
      return violations;
    }

    const openapiDocument = await readOpenApiDocument(openapiPath);
    if (!openapiDocument) {
      return [
        violation(
          RULE_ID,
          'error',
          openapiPath,
          'docs/openapi.yaml could not be parsed.',
          'Fix OpenAPI YAML syntax so path validation can run.',
          { autoFixAvailable: false },
        ),
      ];
    }

    const openapiPaths = openapiDocument.paths ?? {};
    const handlerEnvelopeCache = new Map<string, Promise<boolean>>();

    for (const source of routeSources) {
      for (const route of source.routes) {
        const normalizedPath = normalizeRoutePath(route.path);
        if (!normalizedPath) {
          continue;
        }

        const pathItem = openapiPaths[normalizedPath];
        if (!pathItem || typeof pathItem !== 'object') {
          violations.push(
            violation(
              RULE_ID,
              'error',
              source.filePath,
              `Route ${route.method} ${route.path} is missing from docs/openapi.yaml paths.`,
              `Add path ${normalizedPath} to docs/openapi.yaml or remove the undocumented route.`,
              { autoFixAvailable: false },
            ),
          );
          continue;
        }

        const operation = getOperation(pathItem, route.method);
        if (!operation) {
          violations.push(
            violation(
              RULE_ID,
              'error',
              source.filePath,
              `Route ${route.method} ${route.path} is missing method ${route.method.toLowerCase()} in docs/openapi.yaml.`,
              `Add ${route.method.toLowerCase()} operation to ${normalizedPath} in docs/openapi.yaml.`,
              { autoFixAvailable: false },
            ),
          );
          continue;
        }

        const missingPathParameters = findMissingPathParameters(normalizedPath, operation, pathItem);
        if (missingPathParameters.length > 0) {
          violations.push(
            violation(
              RULE_ID,
              'error',
              source.filePath,
              `Route ${route.method} ${route.path} path parameters [${missingPathParameters.join(', ')}] are not documented in docs/openapi.yaml.`,
              `Add missing path parameters to ${route.method.toLowerCase()} ${normalizedPath} in docs/openapi.yaml.`,
              { autoFixAvailable: false },
            ),
          );
        }


        const handlerReturnsEnvelope = await routeHandlerReturnsEnvelope(source, route, handlerEnvelopeCache);
        if (!handlerReturnsEnvelope) {
          continue;
        }

        if (!operationAllowsEnvelope(operation, openapiDocument.components?.schemas ?? {})) {
          violations.push(
            violation(
              RULE_ID,
              'error',
              source.filePath,
              `Route ${route.method} ${route.path} handler returns envelope fields (${ENVELOPE_FIELDS.join(', ')}) not declared by docs/openapi.yaml response schema.`,
              `Align handler response shape with docs/openapi.yaml or update the OpenAPI response schema for ${route.method.toLowerCase()} ${normalizedPath}.`,
              { autoFixAvailable: false },
            ),
          );
        }
      }
    }

    return violations;
  },

  async fix(context: RuleContext, _config: ResolvedRuleConfig): Promise<FixResult[]> {
    const openapiPath = join(context.projectRoot, OPENAPI_PATH);
    if (existsSync(openapiPath)) return [];
    await mkdir(dirname(openapiPath), { recursive: true });
    await writeFileForce(openapiPath, STUB, 'utf-8');
    return [{ ruleId: RULE_ID, filePath: openapiPath, applied: true }];
  },

  explain(): string {
    return [
      `${RULE_ID}: OpenAPI specification at docs/openapi.yaml.`,
      '',
      'Every service must maintain an OpenAPI 3.x specification at docs/openapi.yaml.',
      'The rule checks route-to-spec drift for path/method mismatches and key request/response contract gaps.',
      '',
      'Auto-fix: creates a minimal stub at docs/openapi.yaml with health/warmup paths.',
    ].join('\n');
  },
};

interface OpenApiDocument {
  paths?: Record<string, unknown>;
  components?: {
    schemas?: Record<string, unknown>;
  };
}

interface OpenApiOperation {
  requestBody?: unknown;
  parameters?: unknown;
  responses?: unknown;
}

interface OpenApiParameter {
  in?: unknown;
  name?: unknown;
}

interface OpenApiResponse {
  content?: unknown;
}

interface OpenApiMediaType {
  schema?: unknown;
}

async function readOpenApiDocument(openapiPath: string): Promise<OpenApiDocument | null> {
  try {
    const content = await readFile(openapiPath, 'utf-8');
    const parsed = yaml.load(content) as OpenApiDocument | null;
    if (!parsed || typeof parsed !== 'object') {
      return { paths: {} };
    }
    return parsed;
  } catch {
    return null;
  }
}

function getOperation(pathItem: unknown, method: string): OpenApiOperation | null {
  if (!pathItem || typeof pathItem !== 'object') {
    return null;
  }
  const operation = (pathItem as Record<string, unknown>)[method.toLowerCase()];
  if (!operation || typeof operation !== 'object') {
    return null;
  }
  return operation as OpenApiOperation;
}

function findMissingPathParameters(
  routePath: string,
  operation: OpenApiOperation,
  pathItem: unknown,
): string[] {
  const routePathParameters = extractPathParameterNames(routePath);
  if (routePathParameters.length === 0) {
    return [];
  }
  const documentedPathParameters = extractOperationPathParameterNames(operation);
  // OpenAPI allows path parameters to be declared once at the path-item level and
  // shared by every operation under that path. Merge those in so a shared `{id}`
  // parameter is not falsely reported as undocumented.
  for (const name of extractPathItemPathParameterNames(pathItem)) {
    documentedPathParameters.add(name);
  }
  return routePathParameters.filter((parameterName) => !documentedPathParameters.has(parameterName));
}

function extractPathParameterNames(routePath: string): string[] {
  const names = new Set<string>();
  const colonPattern = /\/:([A-Za-z0-9_]+)/g;
  let colonMatch: RegExpExecArray | null;
  while ((colonMatch = colonPattern.exec(routePath)) !== null) {
    names.add(colonMatch[1]!);
  }
  const bracePattern = /{([A-Za-z0-9_]+)}/g;
  let braceMatch: RegExpExecArray | null;
  while ((braceMatch = bracePattern.exec(routePath)) !== null) {
    names.add(braceMatch[1]!);
  }
  return [...names];
}

function extractOperationPathParameterNames(operation: OpenApiOperation): Set<string> {
  return extractPathParameterNamesFromList(operation.parameters);
}

function extractPathItemPathParameterNames(pathItem: unknown): Set<string> {
  if (!pathItem || typeof pathItem !== 'object') {
    return new Set<string>();
  }
  return extractPathParameterNamesFromList((pathItem as { parameters?: unknown }).parameters);
}

function extractPathParameterNamesFromList(parameters: unknown): Set<string> {
  const names = new Set<string>();
  if (!Array.isArray(parameters)) {
    return names;
  }
  for (const parameter of parameters) {
    if (!parameter || typeof parameter !== 'object') {
      continue;
    }
    const openApiParameter = parameter as OpenApiParameter;
    if (openApiParameter.in !== 'path' || typeof openApiParameter.name !== 'string') {
      continue;
    }
    names.add(openApiParameter.name);
  }
  return names;
}


async function routeHandlerReturnsEnvelope(
  source: RouteSource,
  route: RouteMatch,
  cache: Map<string, Promise<boolean>>,
): Promise<boolean> {
  const handlerName = extractHandlerName(route.raw);
  if (!handlerName) {
    return false;
  }

  const handlerPath = resolveHandlerPath(source, handlerName);
  if (!handlerPath) {
    return false;
  }

  const existing = cache.get(handlerPath);
  if (existing) {
    return existing;
  }

  const pending = readFile(handlerPath, 'utf-8')
    .then((handlerContent) => handlerContainsEnvelopePayload(handlerContent))
    .catch(() => false);
  cache.set(handlerPath, pending);
  return pending;
}

function extractHandlerName(routeRaw: string): string | null {
  const match = /handler\s*:\s*([A-Za-z_$][A-Za-z0-9_$]*)/.exec(routeRaw);
  return match?.[1] ?? null;
}

function resolveHandlerPath(source: RouteSource, handlerName: string): string | null {
  const importPath = findImportPathForSymbol(source.content, handlerName);
  if (!importPath || !importPath.startsWith('.')) {
    return null;
  }

  const candidateBasePath = resolve(dirname(source.filePath), importPath);
  for (const candidatePath of buildFileCandidates(candidateBasePath)) {
    if (existsSync(candidatePath)) {
      return candidatePath;
    }
  }

  return null;
}

function findImportPathForSymbol(sourceText: string, symbolName: string): string | null {
  const namedImportPattern = /import\s*{([^}]+)}\s*from\s*['"]([^'"]+)['"]/g;
  let namedImportMatch: RegExpExecArray | null;
  while ((namedImportMatch = namedImportPattern.exec(sourceText)) !== null) {
    const importedNames = namedImportMatch[1]!
      .split(',')
      .map((part) => part.trim())
      .filter(Boolean);
    for (const importedName of importedNames) {
      const aliasMatch = /([A-Za-z_$][A-Za-z0-9_$]*)(?:\s+as\s+([A-Za-z_$][A-Za-z0-9_$]*))?/.exec(importedName);
      if (!aliasMatch) {
        continue;
      }
      const localName = aliasMatch[2] ?? aliasMatch[1];
      if (localName === symbolName) {
        return namedImportMatch[2] ?? null;
      }
    }
  }

  const defaultImportPattern = /import\s+([A-Za-z_$][A-Za-z0-9_$]*)\s+from\s*['"]([^'"]+)['"]/g;
  let defaultImportMatch: RegExpExecArray | null;
  while ((defaultImportMatch = defaultImportPattern.exec(sourceText)) !== null) {
    if (defaultImportMatch[1] === symbolName) {
      return defaultImportMatch[2] ?? null;
    }
  }

  return null;
}

function buildFileCandidates(basePath: string): string[] {
  const extension = extname(basePath);
  if (!extension) {
    return [`${basePath}.ts`, `${basePath}.tsx`, `${basePath}.js`];
  }
  if (extension === '.js') {
    return [basePath, basePath.replace(/\.js$/, '.ts')];
  }
  return [basePath];
}

function handlerContainsEnvelopePayload(handlerText: string): boolean {
  return [
    /JSON\.stringify\(\s*{[\s\S]*?\bdata\s*:/m,
    /JSON\.stringify\(\s*{[\s\S]*?\bsuccess\s*:/m,
    /return\s*{[\s\S]*?\bdata\s*:/m,
  ].some((pattern) => pattern.test(handlerText));
}

function operationAllowsEnvelope(operation: OpenApiOperation, schemas: Record<string, unknown>): boolean {
  const successSchemas = extractSuccessResponseSchemas(operation);
  if (successSchemas.length === 0) {
    return true;
  }
  return successSchemas.some((schema) => schemaAllowsEnvelope(schema, schemas, new Set<string>()));
}

function extractSuccessResponseSchemas(operation: OpenApiOperation): unknown[] {
  const schemas: unknown[] = [];
  if (!operation.responses || typeof operation.responses !== 'object') {
    return schemas;
  }

  for (const [statusCode, response] of Object.entries(operation.responses as Record<string, unknown>)) {
    if (!statusCode.startsWith('2')) {
      continue;
    }
    if (!response || typeof response !== 'object') {
      continue;
    }

    const content = (response as OpenApiResponse).content;
    if (!content || typeof content !== 'object') {
      continue;
    }

    for (const mediaType of Object.values(content as Record<string, unknown>)) {
      if (!mediaType || typeof mediaType !== 'object') {
        continue;
      }
      const schema = (mediaType as OpenApiMediaType).schema;
      if (schema) {
        schemas.push(schema);
      }
    }
  }

  return schemas;
}

function schemaAllowsEnvelope(schema: unknown, components: Record<string, unknown>, visitedRefs: Set<string>): boolean {
  if (!schema || typeof schema !== 'object') {
    return false;
  }

  const schemaObject = schema as Record<string, unknown>;
  if (schemaHasEnvelopeFields(schemaObject)) {
    return true;
  }

  const schemaRef = typeof schemaObject.$ref === 'string' ? schemaObject.$ref : null;
  if (schemaRef) {
    const targetSchema = resolveSchemaReference(schemaRef, components);
    if (!targetSchema || visitedRefs.has(schemaRef)) {
      return false;
    }
    visitedRefs.add(schemaRef);
    return schemaAllowsEnvelope(targetSchema, components, visitedRefs);
  }

  for (const unionKey of ['oneOf', 'anyOf', 'allOf']) {
    const variants = schemaObject[unionKey];
    if (!Array.isArray(variants)) {
      continue;
    }
    if (variants.some((variant) => schemaAllowsEnvelope(variant, components, visitedRefs))) {
      return true;
    }
  }

  return false;
}

function schemaHasEnvelopeFields(schemaObject: Record<string, unknown>): boolean {
  const properties = schemaObject.properties;
  if (properties && typeof properties === 'object') {
    const propertyRecord = properties as Record<string, unknown>;
    if (ENVELOPE_FIELDS.some((field) => Object.prototype.hasOwnProperty.call(propertyRecord, field))) {
      return true;
    }
  }

  const required = schemaObject.required;
  if (Array.isArray(required)) {
    return required.some(
      (entry) => typeof entry === 'string' && ENVELOPE_FIELDS.includes(entry as (typeof ENVELOPE_FIELDS)[number]),
    );
  }

  return false;
}

function resolveSchemaReference(reference: string, components: Record<string, unknown>): unknown {
  const prefix = '#/components/schemas/';
  if (!reference.startsWith(prefix)) {
    return null;
  }
  const schemaName = reference.slice(prefix.length);
  return components[schemaName];
}
