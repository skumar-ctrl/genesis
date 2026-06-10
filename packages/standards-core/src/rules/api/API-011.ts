import type { Rule, RuleContext, ResolvedRuleConfig, Violation } from '@genesis/engine';
import { violation } from '../architecture/helpers.js';
import { readSchemaFiles } from './helpers.js';

const RULE_ID = 'API-011';

export const API011: Rule = {
  metadata: {
    id: RULE_ID,
    name: 'List responses include cursor pagination shape',
    category: 'api',
    severity: 'warning',
    description: 'Schema files for list responses should include pagination.cursor and pagination.hasMore.',
    rationale: 'Consistent pagination shape across all list endpoints enables generic client-side pagination handling.',
    autoFixAvailable: false,
    appliesTo: ['service', 'production-service'],
    tags: ['pagination', 'schemas'],
    standardsSection: 'API Rule 19',
    sinceVersion: '1.0',
  },
  configSchema: { type: 'object', properties: {}, additionalProperties: false },
  defaultConfig: {},

  async validate(context: RuleContext, _config: ResolvedRuleConfig): Promise<Violation[]> {
    const schemas = await readSchemaFiles(context.projectRoot);
    const violations: Violation[] = [];

    for (const { filePath, content } of schemas) {
      // Only check files that look like list responses
      const lower = filePath.toLowerCase();
      if (!lower.includes('list') && !lower.includes('search') && !lower.includes('all')) continue;

      try {
        const schema = JSON.parse(content) as Record<string, unknown>;
        const props = (schema['properties'] as Record<string, unknown> | undefined) ?? {};
        const hasPagination = 'pagination' in props;

        if (!hasPagination) {
          violations.push(
            violation(
              RULE_ID, 'warning', filePath,
              `List response schema "${filePath.split(/[\\/]/).pop()}" is missing a pagination property.`,
              'Add pagination: { cursor: string, hasMore: boolean } to the response schema.',
            ),
          );
          continue;
        }

        const paginationProp = props['pagination'] as Record<string, unknown> | undefined;
        const paginationProps = (paginationProp?.['properties'] as Record<string, unknown> | undefined) ?? {};
        if (!('cursor' in paginationProps) || !('hasMore' in paginationProps)) {
          violations.push(
            violation(
              RULE_ID, 'warning', filePath,
              `List response schema pagination is missing cursor or hasMore fields.`,
              'Ensure pagination has both cursor (string) and hasMore (boolean).',
            ),
          );
        }
      } catch { /* skip unparseable schemas */ }
    }
    return violations;
  },

  explain(): string {
    return [
      `${RULE_ID}: List responses must include cursor-based pagination shape.`,
      '',
      'All list/search response schemas must include:',
      '  pagination: {',
      '    cursor: { type: "string" }',
      '    hasMore: { type: "boolean" }',
      '  }',
      '',
      'Heuristic: files matching *list*, *search*, or *all* in their name are checked.',
    ].join('\n');
  },
};
