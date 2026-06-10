import { existsSync } from 'fs';
import { dirname, resolve } from 'path';
import { writeFileForce } from '@genesis/engine';
import type { Rule, RuleContext, ResolvedRuleConfig, Violation, FixResult } from '@genesis/engine';
import { violation } from '../architecture/helpers.js';
import { readRouteSources } from './helpers.js';

const RULE_ID = 'API-005';
const INLINE_SCHEMA_REF_PATTERN = /(requestSchema|responseSchema)\s*:\s*{\s*\$ref\s*:\s*['"`]([^'"`]+)['"`]\s*}/g;
const LEGACY_ROUTE_IMPORT_PATTERN = /import\s+type\s+(?:\{\s*Route\s*\}|Route)\s+from\s+['"]@its\/chassislibs\/router\.js['"];?/;
const LEGACY_ROUTE_TYPE_PATTERN = /\bRoute\s*\[\]/;

export const API005: Rule = {
  metadata: {
    id: RULE_ID,
    name: 'Routes declare requestSchema and responseSchema',
    category: 'api',
    severity: 'error',
    description: 'All routes must declare requestSchema and responseSchema on their ExtendedRoute definition.',
    rationale: 'Schema declarations enable automatic request validation, response serialisation, and OpenAPI generation.',
    autoFixAvailable: true,
    appliesTo: ['service', 'production-service'],
    tags: ['schemas', 'validation'],
    standardsSection: 'API Rule 17',
    sinceVersion: '1.0',
  },
  configSchema: { type: 'object', properties: {}, additionalProperties: false },
  defaultConfig: {},

  async validate(context: RuleContext, _config: ResolvedRuleConfig): Promise<Violation[]> {
    const routeSources = await readRouteSources(context.projectRoot);
    if (routeSources.length === 0) return [];
    const violations: Violation[] = [];
    for (const source of routeSources) {
      const usesLegacyRouteImport = LEGACY_ROUTE_IMPORT_PATTERN.test(source.content);
      const usesLegacyRouteType = LEGACY_ROUTE_TYPE_PATTERN.test(source.content);
      if (usesLegacyRouteImport || usesLegacyRouteType) {
        violations.push(
          violation(
            RULE_ID,
            'error',
            source.filePath,
            'Route file uses legacy Route typing from @its/chassislibs/router.js.',
            'Use ExtendedRoute[] imported from @its/chassislibs for route definitions.',
            { autoFixAvailable: true },
          ),
        );
      }
      for (const route of source.routes) {
        const hasRequestSchema = /requestSchema\s*:/.test(route.raw);
        const hasResponseSchema = /responseSchema\s*:/.test(route.raw);
        const usesBodySchemaAlias = /bodySchema\s*:/.test(route.raw);
        const usesResponseBodySchemaAlias = /responseBodySchema\s*:/.test(route.raw);

        if (usesBodySchemaAlias && !hasRequestSchema) {
          violations.push(
            violation(
              RULE_ID,
              'error',
              source.filePath,
              `Route ${route.method} ${route.path} uses bodySchema; standards require requestSchema.`,
              'Rename bodySchema to requestSchema and keep schema references in src/schemas/*.json.',
            ),
          );
        }
        if (usesResponseBodySchemaAlias && !hasResponseSchema) {
          violations.push(
            violation(
              RULE_ID,
              'error',
              source.filePath,
              `Route ${route.method} ${route.path} uses responseBodySchema; standards require responseSchema.`,
              'Rename responseBodySchema to responseSchema and keep schema references in src/schemas/*.json.',
            ),
          );
        }

        if (!hasResponseSchema && !usesResponseBodySchemaAlias) {
          violations.push(
            violation(
              RULE_ID, 'error', source.filePath,
              `Route ${route.method} ${route.path} is missing responseSchema.`,
              'Add a responseSchema referencing a JSON schema file in src/schemas/.',
            ),
          );
        }
        if (!['GET', 'DELETE', 'HEAD', 'OPTIONS'].includes(route.method) && !hasRequestSchema && !usesBodySchemaAlias) {
          violations.push(
            violation(
              RULE_ID, 'error', source.filePath,
              `Route ${route.method} ${route.path} is missing requestSchema.`,
              'Add a requestSchema referencing a JSON schema file in src/schemas/.',
            ),
          );
        }

        if (/(requestSchema|responseSchema|bodySchema|responseBodySchema)\s*:\s*{\s*[^}\s]/s.test(route.raw)) {
          const autoFixAvailable = canAutoFixInlineSchemaRef(route.raw);
          violations.push(
            violation(
              RULE_ID,
              'error',
              source.filePath,
              `Route ${route.method} ${route.path} declares inline schema objects.`,
              'Move schemas into src/schemas/*.json and reference them via requestSchema/responseSchema.',
              { autoFixAvailable },
            ),
          );
        }
      }
    }
    return violations;
  },

  async fix(context: RuleContext, _config: ResolvedRuleConfig): Promise<FixResult[]> {
    const routeSources = await readRouteSources(context.projectRoot);
    const fixes: FixResult[] = [];
    for (const source of routeSources) {
      const legacyRouteFix = autoFixLegacyRouteTyping(source.content);
      const transformed = autoFixInlineSchemaRefs(source.filePath, legacyRouteFix.content);
      if (!legacyRouteFix.changed && !transformed.changed) {
        continue;
      }
      await writeFileForce(source.filePath, transformed.content, 'utf-8');
      const diff = [legacyRouteFix.diff, transformed.diff].filter(Boolean).join(' ');
      fixes.push({
        ruleId: RULE_ID,
        filePath: source.filePath,
        applied: true,
        diff,
      });
    }
    return fixes;
  },

  explain(): string {
    return [
      `${RULE_ID}: All routes must declare requestSchema and responseSchema.`,
      '',
      'Every ExtendedRoute must include:',
      '  - responseSchema: (all methods)',
      '  - requestSchema: (POST, PUT, PATCH routes)',
      '  - route typing from @its/chassislibs (not @its/chassislibs/router.js)',
      '',
      'Both should reference JSON files in src/schemas/ for centralised schema management.',
      'Auto-fix rewrites inline { $ref: "..."} schema objects and legacy Route typing where possible.',
    ].join('\n');
  },
};

function canAutoFixInlineSchemaRef(routeRaw: string): boolean {
  return /(requestSchema|responseSchema)\s*:\s*{\s*\$ref\s*:\s*['"`][^'"`]+['"`]\s*}/.test(
    routeRaw,
  );
}

function autoFixLegacyRouteTyping(content: string): { changed: boolean; content: string; diff: string } {
  let changed = false;
  let nextContent = content;

  if (LEGACY_ROUTE_IMPORT_PATTERN.test(nextContent)) {
    nextContent = nextContent.replace(
      /import\s+type\s+(?:\{\s*Route\s*\}|Route)\s+from\s+['"]@its\/chassislibs\/router\.js['"];?/g,
      "import type { ExtendedRoute } from '@its/chassislibs';",
    );
    changed = true;
  }

  if (LEGACY_ROUTE_TYPE_PATTERN.test(nextContent)) {
    nextContent = nextContent.replace(/\bRoute\s*\[\]/g, 'ExtendedRoute[]');
    changed = true;
  }

  if (changed && !/import\s+type\s+\{\s*ExtendedRoute\s*\}\s+from\s+['"]@its\/chassislibs['"]/.test(nextContent)) {
    nextContent = addImportsAfterLastImport(nextContent, ["import type { ExtendedRoute } from '@its/chassislibs';"]);
  }

  return {
    changed,
    content: nextContent,
    diff: changed
      ? "Normalized legacy Route typing to ExtendedRoute from '@its/chassislibs'."
      : '',
  };
}

function autoFixInlineSchemaRefs(
  filePath: string,
  content: string,
): { changed: boolean; content: string; diff: string } {
  const pathToImportName = new Map<string, string>();
  const usedImportNames = collectUsedDefaultImportNames(content);
  let changed = false;

  const replacedContent = content.replace(
    INLINE_SCHEMA_REF_PATTERN,
    (_match: string, schemaKey: string, schemaRefPath: string) => {
      const normalizedSchemaRefPath = normalizeSchemaRefPath(filePath, schemaRefPath);
      let importName = pathToImportName.get(normalizedSchemaRefPath);
      if (!importName) {
        importName = createUniqueImportName(normalizedSchemaRefPath, usedImportNames);
        pathToImportName.set(normalizedSchemaRefPath, importName);
        usedImportNames.add(importName);
      }
      changed = true;
      return `${schemaKey}: ${importName}`;
    },
  );

  if (!changed) {
    return { changed: false, content, diff: '' };
  }

  const importsToAdd = [...pathToImportName.entries()]
    .filter(([schemaRefPath]) => !hasImportForPath(replacedContent, schemaRefPath))
    .map(
      ([schemaRefPath, importName]) =>
        `import ${importName} from '${schemaRefPath}' with { type: 'json' };`,
    );
  const contentWithImports = addImportsAfterLastImport(replacedContent, importsToAdd);

  return {
    changed: true,
    content: contentWithImports,
    diff: 'Replaced inline schema $ref objects with imported schema references.',
  };
}

function addImportsAfterLastImport(content: string, importsToAdd: string[]): string {
  if (importsToAdd.length === 0) {
    return content;
  }

  const lines = content.split('\n');
  let lastImportLine = -1;
  for (let index = 0; index < lines.length; index += 1) {
    if (lines[index]!.startsWith('import ')) {
      lastImportLine = index;
    }
  }

  if (lastImportLine === -1) {
    return `${importsToAdd.join('\n')}\n${content}`;
  }

  lines.splice(lastImportLine + 1, 0, ...importsToAdd);
  return lines.join('\n');
}

function hasImportForPath(content: string, schemaRefPath: string): boolean {
  const escapedSchemaRefPath = escapeRegex(schemaRefPath);
  return new RegExp(`from\\s+['"\`]${escapedSchemaRefPath}['"\`]`).test(content);
}

function normalizeSchemaRefPath(filePath: string, schemaRefPath: string): string {
  const resolvedPath = resolve(dirname(filePath), schemaRefPath);
  if (existsSync(resolvedPath)) {
    return schemaRefPath;
  }
  if (schemaRefPath.startsWith('../schemas/')) {
    const fallbackPath = `./schemas/${schemaRefPath.slice('../schemas/'.length)}`;
    if (existsSync(resolve(dirname(filePath), fallbackPath))) {
      return fallbackPath;
    }
  }
  return schemaRefPath;
}

function createUniqueImportName(schemaRefPath: string, usedImportNames: Set<string>): string {
  const fileName = schemaRefPath.split('/').pop()?.replace(/\.json$/i, '') ?? 'schema';
  const words = fileName.split(/[^A-Za-z0-9]+/).filter(Boolean);
  const baseName = words
    .map((word, index) =>
      index === 0
        ? word.charAt(0).toLowerCase() + word.slice(1)
        : word.charAt(0).toUpperCase() + word.slice(1),
    )
    .join('');
  const normalizedBaseName = baseName.length === 0 ? 'schema' : baseName;
  const withSchemaSuffix = normalizedBaseName.endsWith('Schema')
    ? normalizedBaseName
    : `${normalizedBaseName}Schema`;
  const importBaseName = /^[A-Za-z_$]/.test(withSchemaSuffix)
    ? withSchemaSuffix
    : `schema${withSchemaSuffix.charAt(0).toUpperCase()}${withSchemaSuffix.slice(1)}`;

  let candidate = importBaseName;
  let suffix = 2;
  while (usedImportNames.has(candidate)) {
    candidate = `${importBaseName}${suffix}`;
    suffix += 1;
  }
  return candidate;
}

function collectUsedDefaultImportNames(content: string): Set<string> {
  const used = new Set<string>();
  const defaultImportPattern = /^import\s+([A-Za-z_$][\w$]*)\s+from\s+['"`]/gm;
  let match: RegExpExecArray | null;
  while ((match = defaultImportPattern.exec(content)) !== null) {
    used.add(match[1]!);
  }
  return used;
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
