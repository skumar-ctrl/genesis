import { readFile } from 'fs/promises';
import { join } from 'path';
import type { Rule, RuleContext, ResolvedRuleConfig, Violation } from '@genesis/engine';
import { violation, findTsFiles } from '../architecture/helpers.js';

const RULE_ID = 'OBS-003';

const PII_TERMS = ['email', 'phone', 'ssn', 'password', 'dob', 'dateOfBirth', 'nationalId', 'passport', 'address', 'creditCard'];
const SUBSEGMENT_OPEN = /\.(addNewSubsegment|beginSubsegment)\s*\(/;
const PII_ANNOTATION_RE = new RegExp(`(addAnnotation|addMetadata)\\s*\\([^)]*(?:${PII_TERMS.join('|')})[^)]*\\)`, 'i');

export const OBS003: Rule = {
  metadata: {
    id: RULE_ID,
    name: 'X-Ray subsegments closed in finally; no PII in annotations',
    category: 'observability',
    severity: 'warning',
    description: 'X-Ray subsegments must be closed in a finally block. PII must not appear in X-Ray annotations or metadata.',
    rationale: 'Unclosed subsegments leak memory in long-running Lambdas. PII in X-Ray metadata violates data privacy requirements — X-Ray data is accessible outside the application boundary.',
    autoFixAvailable: false,
    appliesTo: ['service', 'production-service'],
    tags: ['xray', 'tracing', 'pii', 'observability'],
    standardsSection: 'Rule 22',
    sinceVersion: '1.0',
  },
  configSchema: { type: 'object', properties: {}, additionalProperties: false },
  defaultConfig: {},

  async validate(context: RuleContext, _config: ResolvedRuleConfig): Promise<Violation[]> {
    const srcDir = join(context.projectRoot, 'src');
    const files = await findTsFiles(srcDir);
    const violations: Violation[] = [];

    for (const file of files) {
      const content = await readFile(file, 'utf-8');

      if (SUBSEGMENT_OPEN.test(content) && !content.includes('finally')) {
        violations.push(
          violation(
            RULE_ID, 'warning', file,
            'X-Ray subsegment opened but no finally block detected — subsegment may not be closed on error.',
            'Wrap subsegment usage in try/finally and call subsegment.close() in the finally block.',
          ),
        );
      }

      if (PII_ANNOTATION_RE.test(content)) {
        violations.push(
          violation(
            RULE_ID, 'warning', file,
            'Possible PII field detected in X-Ray annotation or metadata call.',
            'Remove PII fields from addAnnotation/addMetadata calls. X-Ray data is accessible beyond application boundaries.',
          ),
        );
      }
    }
    return violations;
  },

  explain(): string {
    return [
      `${RULE_ID}: X-Ray subsegments must be closed in finally; no PII in annotations.`,
      '',
      'Pattern:',
      '  const subsegment = tracer.getSegment()?.addNewSubsegment("operation");',
      '  try {',
      '    // work',
      '  } finally {',
      '    subsegment?.close();',
      '  }',
      '',
      `PII fields that must not appear in annotations: ${PII_TERMS.join(', ')}`,
    ].join('\n');
  },
};
