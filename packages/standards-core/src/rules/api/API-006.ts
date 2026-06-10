import { join } from 'path';
import type { Rule, RuleContext, ResolvedRuleConfig, Violation, FixResult } from '@genesis/engine';
import { violation } from '../architecture/helpers.js';
import { readRouteSources, findRouterPath, normalizeRoutePath } from './helpers.js';
import { transform } from '@genesis/engine';

const RULE_ID = 'API-006';

const HEALTH_ROUTE = `\n  {\n    method: 'GET',\n    path: '/health',\n    handler: getHealth,\n    responseSchema: {},\n  },`;

export const API006: Rule = {
  metadata: {
    id: RULE_ID,
    name: 'GET /health endpoint present',
    category: 'api',
    severity: 'error',
    description: 'A GET /health endpoint must be present that returns { status: "ok" } with no database calls.',
    rationale: 'Load balancers and service meshes use /health to determine whether to route traffic to the instance.',
    autoFixAvailable: true,
    appliesTo: ['service', 'production-service'],
    tags: ['health', 'observability'],
    standardsSection: 'API Rule 18',
    sinceVersion: '1.0',
  },
  configSchema: { type: 'object', properties: {}, additionalProperties: false },
  defaultConfig: {},

  async validate(context: RuleContext, _config: ResolvedRuleConfig): Promise<Violation[]> {
    const routeSources = await readRouteSources(context.projectRoot);
    const routerPath = findRouterPath(context.projectRoot);
    if (routeSources.length === 0) {
      return [
        violation(
          RULE_ID,
          'error',
          join(context.projectRoot, 'src', 'routes', 'router.ts'),
          'router.ts not found.',
          'Create src/routes/router.ts with a GET /health route.',
          { autoFixAvailable: false },
        ),
      ];
    }
    const hasHealth = routeSources.some((source) =>
      source.routes.some((route) => route.method === 'GET' && normalizeRoutePath(route.path) === '/health'),
    );
    if (hasHealth) return [];
    return [
      violation(
        RULE_ID, 'error', routeSources[0]!.filePath,
        'GET /health endpoint is missing from router.',
        'Add a GET /health route that returns { status: "ok" } without database calls.',
        { autoFixAvailable: routerPath !== null },
      ),
    ];
  },

  async fix(context: RuleContext, _config: ResolvedRuleConfig): Promise<FixResult[]> {
    const routerPath = findRouterPath(context.projectRoot);
    if (!routerPath) return [{ ruleId: RULE_ID, filePath: join(context.projectRoot, 'src', 'routes', 'router.ts'), applied: false, error: 'router.ts not found' }];

    const result = await transform(
      routerPath,
      (sf) => {
        const text = sf.getFullText();
        // Insert health route before the first route in the array
        const arrayMatch = /\[\s*\n/.exec(text);
        if (arrayMatch) {
          sf.replaceText([arrayMatch.index + arrayMatch[0].length - 1, arrayMatch.index + arrayMatch[0].length - 1], HEALTH_ROUTE);
        } else {
          // Fallback: append comment
          sf.replaceWithText(text + '\n// TODO: add GET /health route\n');
        }
      },
      { projectRoot: context.projectRoot },
    );
    return [{ ruleId: RULE_ID, filePath: routerPath, applied: true, diff: result.diff }];
  },

  explain(): string {
    return [
      `${RULE_ID}: GET /health endpoint required.`,
      '',
      'Every service must expose GET /health returning { status: "ok" }.',
      'The handler must not make any database or downstream service calls —',
      'it exists purely to signal that the Lambda is running.',
      '',
      'Auto-fix: inserts a minimal GET /health route into router.ts.',
    ].join('\n');
  },
};
