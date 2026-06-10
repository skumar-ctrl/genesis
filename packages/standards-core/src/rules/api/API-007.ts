import { join } from 'path';
import type { Rule, RuleContext, ResolvedRuleConfig, Violation, FixResult } from '@genesis/engine';
import { violation } from '../architecture/helpers.js';
import { readRouteSources, findRouterPath, normalizeRoutePath } from './helpers.js';
import { transform } from '@genesis/engine';

const RULE_ID = 'API-007';

export const API007: Rule = {
  metadata: {
    id: RULE_ID,
    name: 'GET /warmup endpoint present (not POST)',
    category: 'api',
    severity: 'error',
    description: 'A GET /warmup endpoint must be present. Must be GET, not POST.',
    rationale: 'Lambda warmup pings are triggered by the scheduler via HTTP GET. A POST /warmup silently fails to warm up the function.',
    autoFixAvailable: true,
    appliesTo: ['service', 'production-service'],
    tags: ['warmup', 'performance'],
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
          'Create src/routes/router.ts with a GET /warmup route.',
          { autoFixAvailable: false },
        ),
      ];
    }
    const warmup = routeSources
      .flatMap((source) => source.routes)
      .find((route) => normalizeRoutePath(route.path) === '/warmup');
    if (!warmup) {
      return [
        violation(
          RULE_ID,
          'error',
          routeSources[0]!.filePath,
          'GET /warmup endpoint is missing.',
          'Add a GET /warmup route.',
          { autoFixAvailable: false },
        ),
      ];
    }
    const canAutoFixMethod = routerPath !== null && warmup.filePath === routerPath;
    if (warmup.method !== 'GET') {
      return [
        violation(
          RULE_ID, 'error', warmup.filePath ?? routeSources[0]!.filePath,
          `Warmup endpoint uses ${warmup.method} /warmup — must be GET.`,
          'Change the warmup route method from POST to GET.',
          { autoFixAvailable: canAutoFixMethod },
        ),
      ];
    }
    return [];
  },

  async fix(context: RuleContext, _config: ResolvedRuleConfig): Promise<FixResult[]> {
    const routerPath = findRouterPath(context.projectRoot);
    if (!routerPath) return [{ ruleId: RULE_ID, filePath: join(context.projectRoot, 'src', 'routes', 'router.ts'), applied: false, error: 'router.ts not found' }];

    const result = await transform(
      routerPath,
      (sf) => {
        const text = sf.getFullText();
        // Replace POST /warmup with GET /warmup
        const fixed = text.replace(
          /(method\s*:\s*['"])POST(['"]\s*,\s*\n?\s*path\s*:\s*['"]\/warmup['"])/,
          '$1GET$2',
        );
        if (fixed !== text) sf.replaceWithText(fixed);
      },
      { projectRoot: context.projectRoot },
    );
    return [{ ruleId: RULE_ID, filePath: routerPath, applied: true, diff: result.diff }];
  },

  explain(): string {
    return [
      `${RULE_ID}: GET /warmup endpoint required (not POST).`,
      '',
      'Every service must expose GET /warmup to allow Lambda pre-warming.',
      'The standard explicitly forbids POST /warmup — the scheduler uses GET.',
      '',
      'Auto-fix: changes POST /warmup to GET /warmup in router.ts.',
    ].join('\n');
  },
};
