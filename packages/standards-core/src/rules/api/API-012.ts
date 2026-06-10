import type { Rule, RuleContext, ResolvedRuleConfig, Violation } from '@genesis/engine';
import { violation } from '../architecture/helpers.js';
import { readSchemaFiles } from './helpers.js';

const RULE_ID = 'API-012';
const DEFAULT_PII_FIELDS = ['email', 'phone', 'ssn', 'dob', 'address', 'dateOfBirth', 'nationalId', 'passport'];

export const API012: Rule = {
  metadata: {
    id: RULE_ID,
    name: 'PII fields redacted in response schemas',
    category: 'api',
    severity: 'warning',
    description: 'Response schemas must not expose raw PII fields. Redact or omit them.',
    rationale: 'Accidental PII leakage in API responses causes GDPR violations. Schemas define the contract; raw PII must not appear.',
    autoFixAvailable: false,
    appliesTo: ['service', 'production-service'],
    tags: ['pii', 'gdpr', 'security'],
    standardsSection: 'API Rule 19',
    sinceVersion: '1.0',
  },
  configSchema: {
    type: 'object',
    properties: {
      piiFields: { type: 'array', description: 'List of PII field names to flag in response schemas.', default: DEFAULT_PII_FIELDS },
    },
    additionalProperties: false,
  },
  defaultConfig: { piiFields: DEFAULT_PII_FIELDS },

  async validate(context: RuleContext, resolvedConfig: ResolvedRuleConfig): Promise<Violation[]> {
    const piiFields = (resolvedConfig.config['piiFields'] as string[] | undefined) ?? DEFAULT_PII_FIELDS;
    const schemas = await readSchemaFiles(context.projectRoot);
    const violations: Violation[] = [];

    for (const { filePath, content } of schemas) {
      // Only check response schemas
      if (!filePath.toLowerCase().includes('response')) continue;
      try {
        const schema = JSON.parse(content) as Record<string, unknown>;
        const props = (schema['properties'] as Record<string, unknown> | undefined) ?? {};
        for (const piiField of piiFields) {
          if (piiField in props) {
            violations.push(
              violation(
                RULE_ID, 'warning', filePath,
                `Response schema exposes PII field "${piiField}" without redaction.`,
                `Remove "${piiField}" from the response schema or mark it as redacted.`,
              ),
            );
          }
        }
      } catch { /* skip unparseable */ }
    }
    return violations;
  },

  explain(): string {
    return [
      `${RULE_ID}: PII fields must be redacted in response schemas.`,
      '',
      `Default PII fields: ${DEFAULT_PII_FIELDS.join(', ')}`,
      '',
      'If any of these fields appear in a *-response.json schema, a warning is raised.',
      'Override the list per project: rules: { API-012: { config: { piiFields: [...] } } }',
    ].join('\n');
  },
};
