import type { Rule, RuleContext, ResolvedRuleConfig, Violation } from '@genesis/engine';
import { violation } from '../architecture/helpers.js';
import { readRouteSources } from './helpers.js';

const RULE_ID = 'API-010';
const OFFSET_PARAMS = ['page', 'limit', 'offset', 'pageSize', 'page_size'];

export const API010: Rule = {
  metadata: {
    id: RULE_ID,
    name: 'No offset-based pagination',
    category: 'api',
    severity: 'error',
    description: 'Routes must not use page/limit/offset query params. Use cursor-based pagination.',
    rationale: 'Offset pagination is inconsistent under concurrent writes and scales poorly. Cursor-based pagination is safe and performant.',
    autoFixAvailable: false,
    appliesTo: ['service', 'production-service'],
    tags: ['pagination', 'rest'],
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
        for (const param of OFFSET_PARAMS) {
          // Match quoted or unquoted key in the route context
          if (new RegExp(`['"]?${param}['"]?\\s*:`).test(route.raw) && route.raw.includes('queryParams')) {
            violations.push(
              violation(
                RULE_ID, 'error', source.filePath,
                `Route ${route.method} ${route.path} uses offset pagination parameter "${param}".`,
                'Replace page/limit/offset with cursor-based pagination (cursor + hasMore).',
              ),
            );
            break;
          }
        }
      }
    }
    return violations;
  },

  explain(): string {
    return [
      `${RULE_ID}: Cursor-based pagination required; no page/limit/offset.`,
      '',
      'Offset pagination is prohibited because it produces inconsistent results',
      'under concurrent inserts/deletes and requires full table scans at large offsets.',
      '',
      'Use cursor-based pagination instead:',
      '  queryParams: { cursor: { type: "string" } }',
      '  responseSchema: { ..., pagination: { cursor: string, hasMore: boolean } }',
    ].join('\n');
  },
};
