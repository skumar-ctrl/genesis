import type { Rule, RuleContext, ResolvedRuleConfig, Violation } from '@genesis/engine';
import { violation } from '../architecture/helpers.js';
import { normalizeRoutePath, readRouteSources } from './helpers.js';

const RULE_ID = 'API-014';
const MUTATION_METHODS = new Set(['POST', 'PUT', 'PATCH']);
const EXEMPT_PATHS = ['/health', '/warmup', '/metrics', '/admin/gdpr'];

export const API014: Rule = {
  metadata: {
    id: RULE_ID,
    name: 'POST/PUT/PATCH routes accept Idempotency-Key header',
    category: 'api',
    severity: 'warning',
    description: 'Mutation routes (POST, PUT, PATCH) should declare acceptance of an Idempotency-Key header.',
    rationale: 'Idempotency keys allow clients to safely retry mutations without side effects on duplicate delivery.',
    autoFixAvailable: false,
    appliesTo: ['service', 'production-service'],
    tags: ['idempotency', 'rest'],
    standardsSection: 'API Rule 20',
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
        if (!MUTATION_METHODS.has(route.method)) continue;
        if (EXEMPT_PATHS.some((ep) => normalizedPath.startsWith(ep))) continue;
        if (route.raw.includes('Idempotency-Key')) continue;
        violations.push(
          violation(
            RULE_ID, 'warning', source.filePath,
            `Route ${route.method} ${route.path} does not declare Idempotency-Key header.`,
            'Add headers: [\'Idempotency-Key\'] to the ExtendedRoute definition.',
          ),
        );
      }
    }
    return violations;
  },

  explain(): string {
    return [
      `${RULE_ID}: Mutation routes should accept Idempotency-Key.`,
      '',
      'POST, PUT, and PATCH routes should declare:',
      "  headers: ['Idempotency-Key']",
      '',
      'This allows clients to safely retry on network failure without duplicate side effects.',
      'Exempt: /health, /warmup, /metrics, /admin/gdpr routes.',
    ].join('\n');
  },
};
