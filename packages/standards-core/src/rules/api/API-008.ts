import type { Rule, RuleContext, ResolvedRuleConfig, Violation } from '@genesis/engine';
import { violation } from '../architecture/helpers.js';
import { normalizeRoutePath, readRouteSources } from './helpers.js';

const RULE_ID = 'API-008';
const EXEMPT_PATHS = new Set(['/health', '/warmup', '/metrics']);

export const API008: Rule = {
  metadata: {
    id: RULE_ID,
    name: 'URL paths use /v1/ version prefix',
    category: 'api',
    severity: 'error',
    description: 'All resource URL paths must start with the configured version prefix (default: /v1/).',
    rationale: 'Version prefixes enable smooth API evolution without breaking existing clients.',
    autoFixAvailable: false,
    appliesTo: ['service', 'production-service'],
    tags: ['versioning', 'rest'],
    standardsSection: 'API Rule 19',
    sinceVersion: '1.0',
  },
  configSchema: {
    type: 'object',
    properties: {
      versionPrefix: { type: 'string', description: 'Required path prefix for all resource routes.', default: '/v1/' },
    },
    additionalProperties: false,
  },
  defaultConfig: { versionPrefix: '/v1/' },

  async validate(context: RuleContext, resolvedConfig: ResolvedRuleConfig): Promise<Violation[]> {
    const prefix = (resolvedConfig.config['versionPrefix'] as string | undefined) ?? '/v1/';
    const routeSources = await readRouteSources(context.projectRoot);
    if (routeSources.length === 0) return [];
    const violations: Violation[] = [];
    for (const source of routeSources) {
      for (const route of source.routes) {
        const normalizedPath = normalizeRoutePath(route.path);
        if (EXEMPT_PATHS.has(normalizedPath)) continue;
        if (normalizedPath.startsWith(prefix)) continue;
        violations.push(
          violation(
            RULE_ID, 'error', source.filePath,
            `Route ${route.method} ${route.path} does not start with version prefix "${prefix}".`,
            `Change the path to start with "${prefix}".`,
          ),
        );
      }
    }
    return violations;
  },

  explain(): string {
    return [
      `${RULE_ID}: URL paths must use the /v1/ version prefix.`,
      '',
      'All resource routes must begin with /v1/ (or the configured versionPrefix).',
      'Exempt: /health, /warmup, /metrics (these are infrastructure endpoints).',
      '',
      'Config: versionPrefix (default: "/v1/")',
      'Override per project: rules: { API-008: { config: { versionPrefix: "/api/v2/" } } }',
    ].join('\n');
  },
};
