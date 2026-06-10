import type { Rule, RuleContext, ResolvedRuleConfig, Violation } from '@genesis/engine';
import { findTsFiles, violation } from '../architecture/helpers.js';
import { readSchemaFiles } from './helpers.js';
import { join } from 'path';
import { readFile } from 'fs/promises';

const RULE_ID = 'API-013';

export const API013: Rule = {
  metadata: {
    id: RULE_ID,
    name: 'No response envelope wrappers',
    category: 'api',
    severity: 'error',
    description: 'Response schemas must not wrap payloads in a { data: ... } envelope.',
    rationale: 'Envelope wrappers add nesting without value, complicate client code, and violate the ITS REST standards.',
    autoFixAvailable: false,
    appliesTo: ['service', 'production-service'],
    tags: ['rest', 'schemas'],
    standardsSection: 'API Rule 14',
    sinceVersion: '1.0',
  },
  configSchema: { type: 'object', properties: {}, additionalProperties: false },
  defaultConfig: {},

  async validate(context: RuleContext, _config: ResolvedRuleConfig): Promise<Violation[]> {
    const schemas = await readSchemaFiles(context.projectRoot);
    const violations: Violation[] = [];

    for (const { filePath, content } of schemas) {
      if (!filePath.toLowerCase().includes('response')) continue;
      try {
        const schema = JSON.parse(content) as Record<string, unknown>;
        const props = (schema['properties'] as Record<string, unknown> | undefined) ?? {};
        if ('data' in props) {
          violations.push(
            violation(
              RULE_ID, 'error', filePath,
              `Response schema uses a "data" envelope wrapper, which is prohibited.`,
              'Remove the "data" wrapper and return the payload directly at the top level.',
            ),
          );
        }
      } catch { /* skip */ }
    }

    const sourceDirs = [
      join(context.projectRoot, 'src', 'handlers'),
      join(context.projectRoot, 'src', 'api', 'handlers'),
      join(context.projectRoot, 'src', 'controllers'),
      join(context.projectRoot, 'src', 'api', 'controllers'),
      join(context.projectRoot, 'src', 'models'),
    ];
    for (const sourceDir of sourceDirs) {
      const sourceFiles = await findTsFiles(sourceDir);
      for (const filePath of sourceFiles) {
        try {
          const content = await readFile(filePath, 'utf-8');
          const hasEnvelope =
            /JSON\.stringify\(\s*\{[\s\S]{0,500}\b(data|success)\s*:/.test(content)
            || /\bsuccessResponse\s*\(/.test(content)
            || /interface\s+ApiResponse[\s\S]{0,400}\bsuccess\s*:/.test(content);
          if (!hasEnvelope) {
            continue;
          }
          violations.push(
            violation(
              RULE_ID,
              'error',
              filePath,
              'Response logic appears to wrap payload in an envelope object (data/success).',
              'Return the resource directly in the response body without success/data envelope fields.',
            ),
          );
        } catch {
          // skip unreadable handler files
        }
      }
    }
    return violations;
  },

  explain(): string {
    return [
      `${RULE_ID}: No { data: ... } response envelope wrappers.`,
      '',
      'ITS REST standards prohibit wrapping response payloads in a "data" key.',
      '',
      '  ✗  { "data": { "id": "...", "name": "..." } }',
      '  ✓  { "id": "...", "name": "..." }',
      '',
      'Return the resource directly at the top level of the response.',
    ].join('\n');
  },
};
