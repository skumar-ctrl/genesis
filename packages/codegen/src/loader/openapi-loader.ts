import { readFile } from 'fs/promises';
import yaml from 'js-yaml';
import type { OpenApiDocument } from './openapi-document.js';

interface RecordValue {
  [key: string]: unknown;
}
const ORIGINAL_REF_EXTENSION = 'x-genesis-original-ref';

export class CodegenError extends Error {
  public readonly jsonPointer?: string;

  public constructor(message: string, jsonPointer?: string) {
    super(message);
    this.name = 'CodegenError';
    this.jsonPointer = jsonPointer;
  }
}

export async function loadOpenApi(openApiPath: string): Promise<OpenApiDocument> {
  const yamlContents = await readFile(openApiPath, 'utf-8');
  const parsed = yaml.load(yamlContents);

  if (!isRecord(parsed)) {
    throw new CodegenError('OpenAPI file must contain a top-level object.', '#');
  }

  validateOpenApiShape(parsed);

  const resolved = resolveRefs(parsed, parsed, '#', new Set<string>());
  if (!isRecord(resolved)) {
    throw new CodegenError('Resolved OpenAPI document is not an object.', '#');
  }

  return resolved as OpenApiDocument;
}

function validateOpenApiShape(document: RecordValue): void {
  if (typeof document.openapi !== 'string') {
    throw new CodegenError('OpenAPI document must include an openapi version.', '#/openapi');
  }
  if (!document.openapi.startsWith('3.')) {
    throw new CodegenError('Only OpenAPI 3.x documents are supported.', '#/openapi');
  }
  if (!isRecord(document.info)) {
    throw new CodegenError('OpenAPI document must include info.', '#/info');
  }
  if (!isRecord(document.paths)) {
    throw new CodegenError('OpenAPI document must include paths.', '#/paths');
  }
}

function resolveRefs(
  node: unknown,
  root: RecordValue,
  pointer: string,
  refStack: Set<string>,
): unknown {
  if (Array.isArray(node)) {
    return node.map((entry, index) => resolveRefs(entry, root, `${pointer}/${index}`, refStack));
  }

  if (!isRecord(node)) {
    return node;
  }

  const schemaRef = typeof node.$ref === 'string' ? node.$ref : undefined;
  if (schemaRef) {
    if (!schemaRef.startsWith('#/')) {
      throw new CodegenError(`External $ref is not supported: ${schemaRef}`, pointer);
    }
    if (refStack.has(schemaRef)) {
      throw new CodegenError(`Circular $ref detected: ${schemaRef}`, pointer);
    }

    const resolvedRef = resolveJsonPointer(root, schemaRef);
    if (resolvedRef === undefined) {
      throw new CodegenError(`Unable to resolve $ref: ${schemaRef}`, pointer);
    }

    refStack.add(schemaRef);
    const merged = mergeResolvedRef(resolvedRef, node, schemaRef);
    const resolved = resolveRefs(merged, root, schemaRef, refStack);
    refStack.delete(schemaRef);
    return resolved;
  }

  const resolvedObject: RecordValue = {};
  for (const [key, value] of Object.entries(node)) {
    resolvedObject[key] = resolveRefs(value, root, `${pointer}/${escapeJsonPointerToken(key)}`, refStack);
  }
  return resolvedObject;
}

function mergeResolvedRef(resolvedRef: unknown, refNode: RecordValue, schemaRef: string): unknown {
  const additionalProperties = Object.fromEntries(
    Object.entries(refNode).filter(([key]) => key !== '$ref'),
  );
  if (!isRecord(resolvedRef)) {
    return resolvedRef;
  }
  return {
    ...resolvedRef,
    [ORIGINAL_REF_EXTENSION]: schemaRef,
    ...additionalProperties,
  };
}

function resolveJsonPointer(root: RecordValue, pointer: string): unknown {
  const tokens = pointer
    .slice(2)
    .split('/')
    .map((token) => token.replaceAll('~1', '/').replaceAll('~0', '~'));

  let current: unknown = root;
  for (const token of tokens) {
    if (!isRecord(current) || !(token in current)) {
      return undefined;
    }
    current = current[token];
  }
  return current;
}

function escapeJsonPointerToken(value: string): string {
  return value.replaceAll('~', '~0').replaceAll('/', '~1');
}

function isRecord(value: unknown): value is RecordValue {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
