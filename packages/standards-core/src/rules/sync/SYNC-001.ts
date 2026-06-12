import type { ResolvedRuleConfig, Rule, RuleContext, Violation } from '@genesis/engine';
import { violation } from '../architecture/helpers.js';
import { normalizeRoutePath, readRouteSources } from '../api/helpers.js';
import { isSyncEnabled, loadServiceModel } from './helpers.js';

const RULE_ID = 'SYNC-001';

export const SYNC001: Rule = {
  metadata: {
    id: RULE_ID,
    name: 'Routes must be documented in OpenAPI',
    category: 'sync',
    severity: 'error',
    description: 'Every route in source must correspond to an operation in docs/openapi.yaml.',
    rationale: 'Prevents undocumented routes from drifting away from the source-of-truth OpenAPI contract.',
    autoFixAvailable: false,
    appliesTo: ['service', 'production-service'],
    tags: ['sync', 'openapi', 'routes'],
    standardsSection: 'SYNC Rule 1',
    sinceVersion: '1.0',
  },
  configSchema: { type: 'object', properties: {}, additionalProperties: false },
  defaultConfig: {},

  async validate(context: RuleContext, _config: ResolvedRuleConfig): Promise<Violation[]> {
    if (!isSyncEnabled(context)) {
      return [];
    }

    const model = await loadServiceModel(context);
    if (!model) {
      return [];
    }

    const routeSources = await readRouteSources(context.projectRoot);
    if (routeSources.length === 0) {
      return [];
    }

    const documentedRoutes = new Set(
      model.endpoints.map((endpoint) => `${endpoint.method}:${normalizeRoutePath(endpoint.path)}`),
    );
    const violations: Violation[] = [];

    for (const source of routeSources) {
      for (const route of source.routes) {
        const key = `${route.method}:${normalizeRoutePath(route.path)}`;
        if (documentedRoutes.has(key)) {
          continue;
        }
        violations.push(
          violation(
            RULE_ID,
            'error',
            source.filePath,
            `Route ${route.method} ${route.path} is not defined in docs/openapi.yaml.`,
            'Add the missing operation to docs/openapi.yaml or remove the route from source.',
            { autoFixAvailable: false },
          ),
        );
      }
    }

    return violations;
  },

  explain(): string {
    return [
      'SYNC-001 ensures every source route is declared in docs/openapi.yaml.',
      'If a route exists in code but not in the OpenAPI document, validation fails.',
    ].join('\n');
  },
};
