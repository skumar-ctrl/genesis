import { join } from 'path';
import { existsSync } from 'fs';
import { SyntaxKind } from 'ts-morph';
import type { Rule, RuleContext, ResolvedRuleConfig, Violation } from '@genesis/engine';
import { findTsFiles, openSourceFile, violation } from './helpers.js';

const RULE_ID = 'ARCH-005';

const ROUTER_CANDIDATES = [
  join('src', 'routes', 'router.ts'),
  join('src', 'router.ts'),
];

const ROUTES_DIR_CANDIDATES = [
  join('src', 'routes'),
  join('src', 'api', 'routes'),
];

async function resolveRouteFiles(projectRoot: string): Promise<string[]> {
  const routeFiles = new Set<string>();
  for (const candidate of ROUTER_CANDIDATES) {
    const candidatePath = join(projectRoot, candidate);
    if (existsSync(candidatePath)) {
      routeFiles.add(candidatePath);
    }
  }

  for (const routesDir of ROUTES_DIR_CANDIDATES) {
    const routeDirPath = join(projectRoot, routesDir);
    const files = await findTsFiles(routeDirPath);
    for (const filePath of files) {
      const normalizedPath = filePath.replace(/\\/g, '/');
      if (normalizedPath.endsWith('.routes.ts') || normalizedPath.endsWith('/router.ts')) {
        routeFiles.add(filePath);
      }
    }
  }

  return [...routeFiles];
}

export const ARCH005: Rule = {
  metadata: {
    id: RULE_ID,
    name: 'Route files contain only route definitions (no business logic)',
    category: 'architecture',
    severity: 'error',
    description:
      'Route files must contain only route array definitions — no handler implementations or business logic.',
    rationale:
      'Mixing business logic into route files makes routes impossible to test in isolation and violates single-responsibility.',
    autoFixAvailable: false,
    appliesTo: ['service', 'production-service'],
    tags: ['architecture', 'router'],
    standardsSection: 'ARCH Rule 3',
    sinceVersion: '1.0',
  },
  configSchema: { type: 'object', properties: {}, additionalProperties: false },
  defaultConfig: {},

  async validate(context: RuleContext, _config: ResolvedRuleConfig): Promise<Violation[]> {
    const routeFiles = await resolveRouteFiles(context.projectRoot);
    if (routeFiles.length === 0) return [];

    const violations: Violation[] = [];
    for (const routeFilePath of routeFiles) {
      const sf = openSourceFile(routeFilePath);
      if (!sf) continue;
      const handlerIdentifiers = new Set<string>();

      for (const property of sf.getDescendantsOfKind(SyntaxKind.PropertyAssignment)) {
        if (property.getName() !== 'handler') continue;
        const initializer = property.getInitializer();
        if (!initializer) continue;

        if (initializer.getKind() === SyntaxKind.Identifier) {
          handlerIdentifiers.add(initializer.getText());
          continue;
        }

        if (
          initializer.getKind() === SyntaxKind.ArrowFunction
          || initializer.getKind() === SyntaxKind.FunctionExpression
        ) {
          violations.push(
            violation(
              RULE_ID,
              'error',
              routeFilePath,
              'Route declaration contains an inline handler implementation. Move handler logic to a dedicated handler file.',
              'Replace the inline function with an imported handler reference.',
              { line: property.getStartLineNumber() },
            ),
          );
        }
      }

      // Function declarations referenced as route handlers
      for (const fn of sf.getFunctions()) {
        const functionName = fn.getName();
        if (!functionName || !handlerIdentifiers.has(functionName)) continue;
        violations.push(
          violation(
            RULE_ID,
            'error',
            routeFilePath,
            `Route file declares handler function "${functionName}". Move handler logic to a dedicated handler file.`,
            'Import the handler from a handler module and keep only route declarations in route files.',
            { line: fn.getStartLineNumber() },
          ),
        );
      }

      // Variable declarations referenced as route handlers
      for (const varDecl of sf.getVariableDeclarations()) {
        if (!handlerIdentifiers.has(varDecl.getName())) continue;
        const init = varDecl.getInitializer();
        if (!init) continue;
        if (init.getKind() === SyntaxKind.ArrowFunction) {
          const arrowFn = init.asKindOrThrow(SyntaxKind.ArrowFunction);
          if (arrowFn.getBody().getKind() === SyntaxKind.Block) {
            violations.push(
              violation(
                RULE_ID,
                'error',
                routeFilePath,
                `Route file declares handler function "${varDecl.getName()}". Move handler logic to a dedicated handler file.`,
                'Import the handler from a handler module and keep only route declarations in route files.',
                { line: varDecl.getStartLineNumber() },
              ),
            );
          }
        }
      }

      // Class declarations
      for (const cls of sf.getClasses()) {
        violations.push(
          violation(
            RULE_ID,
            'error',
            routeFilePath,
            `Route file contains a class declaration "${cls.getName() ?? '<anonymous>'}".`,
            'Move the class to a dedicated module.',
            { line: cls.getStartLineNumber() },
          ),
        );
      }
    }

    return violations;
  },

  explain(): string {
    return [
      `${RULE_ID}: Route files must contain only route declarations.`,
      '',
      'Files under src/routes/ and src/api/routes/ should export only route arrays, for example:',
      '  export const routes = [',
      "    { method: 'GET', path: '/v1/user/{id}', handler: getUser },",
      '  ];',
      'No function declarations, arrow functions with logic, or class declarations are allowed.',
    ].join('\n');
  },
};
