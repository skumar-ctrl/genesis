import { existsSync } from 'fs';
import { join } from 'path';
import type { Rule, RuleContext, ResolvedRuleConfig, Violation, FixResult } from '@genesis/engine';
import { transform } from '@genesis/engine';
import { openSourceFile, violation } from './helpers.js';

const RULE_ID = 'ARCH-002';
function buildCanonicalEntry(routesImportPath: string): string {
  return `import { composeRoutes, buildRouter } from '@its/chassislibs';
import { routes } from '${routesImportPath}';
const router = buildRouter(composeRoutes([routes]));
export const handler = router;
`;
}

export const ARCH002: Rule = {
  metadata: {
    id: RULE_ID,
    name: 'Entry point uses composeRoutes and buildRouter',
    category: 'architecture',
    severity: 'error',
    description:
      'src/index.ts must import and call both composeRoutes and buildRouter from @its/chassislibs.',
    rationale:
      'The canonical entry point pattern ensures routing, middleware, and tracing are correctly wired.',
    autoFixAvailable: true,
    appliesTo: ['service', 'production-service'],
    tags: ['chassis', 'entrypoint'],
    standardsSection: 'ARCH Rule 0',
    sinceVersion: '1.0',
  },
  configSchema: { type: 'object', properties: {}, additionalProperties: false },
  defaultConfig: {},

  async validate(context: RuleContext, _config: ResolvedRuleConfig): Promise<Violation[]> {
    const indexPath = join(context.projectRoot, 'src', 'index.ts');
    const sf = openSourceFile(indexPath);
    if (!sf) {
      return [violation(RULE_ID, 'error', indexPath, 'src/index.ts not found.', 'Create src/index.ts using the canonical chassislibs entry point pattern.')];
    }

    const violations: Violation[] = [];
    const text = sf.getFullText();

    const importsComposeRoutes = sf
      .getImportDeclarations()
      .some(
        (d) =>
          d.getModuleSpecifierValue() === '@its/chassislibs' &&
          d.getNamedImports().some((n) => n.getName() === 'composeRoutes'),
      );

    const importsBuildRouter = sf
      .getImportDeclarations()
      .some(
        (d) =>
          d.getModuleSpecifierValue() === '@its/chassislibs' &&
          d.getNamedImports().some((n) => n.getName() === 'buildRouter'),
      );

    if (!importsComposeRoutes) {
      violations.push(
        violation(RULE_ID, 'error', indexPath, 'src/index.ts does not import composeRoutes from @its/chassislibs.', 'Import composeRoutes from @its/chassislibs.', { autoFixAvailable: true }),
      );
    }

    if (!importsBuildRouter) {
      violations.push(
        violation(RULE_ID, 'error', indexPath, 'src/index.ts does not import buildRouter from @its/chassislibs.', 'Import buildRouter from @its/chassislibs.', { autoFixAvailable: true }),
      );
    }

    if (importsComposeRoutes && !text.includes('composeRoutes(')) {
      violations.push(
        violation(RULE_ID, 'error', indexPath, 'composeRoutes is imported but never called.', 'Call composeRoutes([routes]) inside buildRouter(...).', { autoFixAvailable: true }),
      );
    }

    if (importsBuildRouter && !text.includes('buildRouter(')) {
      violations.push(
        violation(RULE_ID, 'error', indexPath, 'buildRouter is imported but never called.', 'Call buildRouter(composeRoutes([routes])) to create the handler.', { autoFixAvailable: true }),
      );
    }
    if (/composeRoutes\(\s*routes\s*\)/.test(text)) {
      violations.push(
        violation(
          RULE_ID,
          'error',
          indexPath,
          'composeRoutes is called with a flat routes array. Pass grouped routes instead.',
          'Call composeRoutes([routes]) before buildRouter(...) to match the ChassisLibs route-group contract.',
          { autoFixAvailable: true },
        ),
      );
    }

    return violations;
  },

  async fix(context: RuleContext, _config: ResolvedRuleConfig): Promise<FixResult[]> {
    const indexPath = join(context.projectRoot, 'src', 'index.ts');
    const routesRouterPath = join(context.projectRoot, 'src', 'routes', 'router.ts');
    const rootRouterPath = join(context.projectRoot, 'src', 'router.ts');
    const routesImportPath = existsSync(routesRouterPath)
      ? './routes/router.js'
      : existsSync(rootRouterPath)
        ? './router.js'
        : './routes/router.js';
    const canonicalEntry = buildCanonicalEntry(routesImportPath);
    const result = await transform(
      indexPath,
      (sf) => {
        sf.replaceWithText(canonicalEntry);
      },
      { projectRoot: context.projectRoot },
    );
    return [{ ruleId: RULE_ID, filePath: indexPath, applied: true, diff: result.diff }];
  },

  explain(): string {
    return [
      `${RULE_ID}: Entry point must use composeRoutes and buildRouter.`,
      '',
      'src/index.ts must follow the canonical chassislibs entry point pattern:',
      '',
      buildCanonicalEntry('./routes/router.js'),
      'This ensures middleware, tracing, and routing are correctly initialised.',
    ].join('\n');
  },
};
