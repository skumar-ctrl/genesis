import type { Rule, RuleContext, ResolvedRuleConfig, Violation } from '@genesis/engine';
import { violation } from '../architecture/helpers.js';
import { normalizeRoutePath, readRouteSources } from './helpers.js';

const RULE_ID = 'API-009';
const EXEMPT_PATHS = new Set(['/health', '/warmup', '/metrics']);

/** Heuristic: a segment ending in 's' that is not a known exception is likely plural. */
function isPluralSegment(segment: string): boolean {
  if (!segment || segment.startsWith(':') || segment.startsWith('{')) return false;
  // Common exceptions: "status", "address", "process", "access", "class"
  const exceptions = new Set(['status', 'address', 'process', 'access', 'class', 'metrics', 'gdpr']);
  if (exceptions.has(segment.toLowerCase())) return false;
  return segment.endsWith('s') && segment.length > 2;
}

export const API009: Rule = {
  metadata: {
    id: RULE_ID,
    name: 'Resource names are singular nouns',
    category: 'api',
    severity: 'error',
    description: 'URL path segments must use singular nouns (/v1/user not /v1/users).',
    rationale: 'The standards require singular resource names for consistency across all ITS services.',
    autoFixAvailable: false,
    appliesTo: ['service', 'production-service'],
    tags: ['rest', 'naming'],
    standardsSection: 'API Rule 19',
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
        if (EXEMPT_PATHS.has(normalizedPath)) continue;
        const segments = normalizedPath.split('/').filter(Boolean);
        for (const seg of segments) {
          if (isPluralSegment(seg)) {
            violations.push(
              violation(
                RULE_ID, 'error', source.filePath,
                `Route ${route.method} ${route.path}: path segment "${seg}" appears to be plural. Use singular nouns.`,
                `Rename "${seg}" to its singular form (e.g. "users" → "user").`,
              ),
            );
            break; // one violation per route
          }
        }
      }
    }
    return violations;
  },

  explain(): string {
    return [
      `${RULE_ID}: Resource names must be singular nouns.`,
      '',
      'URL path segments must use singular nouns:',
      '  ✓ GET /v1/user',
      '  ✗ GET /v1/users',
      '',
      'This rule uses a heuristic (trailing "s") and has known exceptions.',
      'Heuristic — severity: error to catch the most common case.',
    ].join('\n');
  },
};
