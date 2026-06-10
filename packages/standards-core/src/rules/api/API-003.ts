import type { Rule, RuleContext, ResolvedRuleConfig, Violation } from '@genesis/engine';
import { violation } from '../architecture/helpers.js';
import { normalizeRoutePath, readRouteSources } from './helpers.js';

const RULE_ID = 'API-003';

export const API003: Rule = {
  metadata: {
    id: RULE_ID,
    name: 'Path and query parameter validation on all routes',
    category: 'api',
    severity: 'error',
    description: 'All ExtendedRoute entries with path params must declare pathParams; routes with query filters must declare queryParams.',
    rationale: 'Explicit parameter declarations enable automatic validation and improve API documentation generation.',
    autoFixAvailable: false,
    appliesTo: ['service', 'production-service'],
    tags: ['validation', 'params'],
    standardsSection: 'API Rule 16',
    sinceVersion: '1.0',
  },
  configSchema: { type: 'object', properties: {}, additionalProperties: false },
  defaultConfig: {},

  async validate(context: RuleContext, _config: ResolvedRuleConfig): Promise<Violation[]> {
    const routeSources = await readRouteSources(context.projectRoot);
    if (routeSources.length === 0) return [];
    const violations: Violation[] = [];
    for (const source of routeSources) {
      for (const route of source.routes) {
        const normalizedPath = normalizeRoutePath(route.path);
        const hasPathSegments = /{[\w]+}/.test(normalizedPath);

        if (hasPathSegments && !/pathParams\s*:/.test(route.raw)) {
          violations.push(
            violation(
              RULE_ID, 'error', source.filePath,
              `Route ${route.method} ${route.path} has path params but no pathParams declaration.`,
              'Add a pathParams schema to the ExtendedRoute definition.',
            ),
          );
          continue;
        }

        if (hasPathSegments) {
          const pathParamNames = extractPathParamNames(normalizedPath);
          const pathParamsBlock = resolveObjectBlock(route.raw, source.content, 'pathParams');
          for (const paramName of pathParamNames) {
            const config = readNamedObjectConfig(pathParamsBlock ?? '', paramName);
            if (!config || !/type\s*:\s*['"`]string['"`]/.test(config)) {
              continue;
            }
            if (/format\s*:/.test(config)) {
              continue;
            }
            violations.push(
              violation(
                RULE_ID, 'error', source.filePath,
                `Route ${route.method} ${route.path} path param "${paramName}" is missing an explicit format constraint.`,
                `Add a format (for example "ulid" or "uuid") to pathParams.${paramName}.`,
              ),
            );
          }
        }

        const queryParamsBlock = resolveObjectBlock(route.raw, source.content, 'queryParams');
        if (!queryParamsBlock) {
          continue;
        }
        const queryIdParamNames = extractQueryIdParamNames(queryParamsBlock);
        for (const paramName of queryIdParamNames) {
          const config = readNamedObjectConfig(queryParamsBlock, paramName);
          if (!config || !/type\s*:\s*['"`]string['"`]/.test(config)) {
            continue;
          }
          if (/format\s*:/.test(config)) {
            continue;
          }
          violations.push(
            violation(
              RULE_ID,
              'error',
              source.filePath,
              `Route ${route.method} ${route.path} query param "${paramName}" is missing an explicit format constraint.`,
              `Add a format (for example "ulid" or "uuid") to queryParams.${paramName}.`,
            ),
          );
        }
      }
    }
    return violations;
  },

  explain(): string {
    return [
      `${RULE_ID}: Path and query parameter validation required on all routes.`,
      '',
      'Every ExtendedRoute that uses path parameters (e.g. /v1/user/:id) must',
      'include a pathParams schema. Routes that accept query-string filters must',
      'include a queryParams schema.',
      '',
      'This enables automatic input validation and accurate OpenAPI generation.',
    ].join('\n');
  },
};

function extractPathParamNames(path: string): string[] {
  const names = new Set<string>();
  const matchPattern = /{([A-Za-z0-9_]+)}/g;
  let match: RegExpExecArray | null;
  while ((match = matchPattern.exec(path)) !== null) {
    names.add(match[1]!);
  }
  return [...names];
}

function resolveObjectBlock(routeRaw: string, fileContent: string, objectKey: string): string | null {
  const inlineBlock = readObjectBlock(routeRaw, objectKey);
  if (inlineBlock) {
    return inlineBlock;
  }

  const referenceMatch = new RegExp(`\\b${objectKey}\\s*:\\s*([A-Za-z_][A-Za-z0-9_]*)`).exec(routeRaw);
  const referenceName = referenceMatch?.[1];
  if (!referenceName) {
    return null;
  }

  const declarationMatch = new RegExp(`\\b(?:const|let|var)\\s+${referenceName}\\s*=\\s*\\{`).exec(fileContent);
  if (!declarationMatch) {
    return null;
  }

  const objectStart = declarationMatch.index + declarationMatch[0].lastIndexOf('{');
  const objectEnd = findObjectEnd(fileContent, objectStart);
  if (objectEnd <= objectStart) {
    return null;
  }
  return fileContent.slice(objectStart, objectEnd + 1);
}

function extractQueryIdParamNames(queryParamsBlock: string): string[] {
  const names = new Set<string>();
  const matchPattern = /([A-Za-z_][A-Za-z0-9_]*Id)\s*:\s*{/g;
  let match: RegExpExecArray | null;
  while ((match = matchPattern.exec(queryParamsBlock)) !== null) {
    names.add(match[1]!);
  }
  return [...names];
}


function readObjectBlock(source: string, objectKey: string): string | null {
  const keyIndex = source.search(new RegExp(`\\b${objectKey}\\s*:\\s*\\{`));
  if (keyIndex < 0) {
    return null;
  }
  const objectStart = source.indexOf('{', keyIndex);
  if (objectStart < 0) {
    return null;
  }
  const objectEnd = findObjectEnd(source, objectStart);
  if (objectEnd <= objectStart) {
    return null;
  }
  return source.slice(objectStart, objectEnd + 1);
}

function readNamedObjectConfig(source: string, objectName: string): string | null {
  const nameIndex = source.search(new RegExp(`\\b${objectName}\\s*:\\s*\\{`));
  if (nameIndex < 0) {
    return null;
  }
  const objectStart = source.indexOf('{', nameIndex);
  if (objectStart < 0) {
    return null;
  }
  const objectEnd = findObjectEnd(source, objectStart);
  if (objectEnd <= objectStart) {
    return null;
  }
  return source.slice(objectStart, objectEnd + 1);
}

function findObjectEnd(source: string, startIndex: number): number {
  let depth = 0;
  for (let i = startIndex; i < source.length; i += 1) {
    if (source[i] === '{') {
      depth += 1;
    } else if (source[i] === '}') {
      depth -= 1;
      if (depth === 0) {
        return i;
      }
    }
  }
  return -1;
}
