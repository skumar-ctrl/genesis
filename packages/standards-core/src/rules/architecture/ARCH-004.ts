import { join } from 'path';
import type { Rule, RuleContext, ResolvedRuleConfig, Violation } from '@genesis/engine';
import { findTsFiles, openSourceFile, violation } from './helpers.js';

const RULE_ID = 'ARCH-004';

function importsHttpErrors(sf: ReturnType<typeof openSourceFile>): boolean {
  if (!sf) return false;
  return sf
    .getImportDeclarations()
    .some((d) => d.getModuleSpecifierValue() === 'http-errors');
}

export const ARCH004: Rule = {
  metadata: {
    id: RULE_ID,
    name: 'Typed error strategy — http-errors in handlers, custom errors in libraries',
    category: 'architecture',
    severity: 'error',
    description:
      'Handler files must use http-errors for HTTP error responses. Library/service files must throw custom typed errors, not http-errors.',
    rationale:
      'http-errors couples domain logic to HTTP. Library code should throw typed domain errors; handlers translate them to HTTP responses.',
    autoFixAvailable: false,
    appliesTo: ['service', 'production-service'],
    tags: ['errors', 'architecture'],
    standardsSection: 'ARCH Rule 2',
    sinceVersion: '1.0',
  },
  configSchema: { type: 'object', properties: {}, additionalProperties: false },
  defaultConfig: {},

  async validate(context: RuleContext, _config: ResolvedRuleConfig): Promise<Violation[]> {
    const violations: Violation[] = [];
    // Handlers/controllers MUST import http-errors and avoid manual errorResponse wrappers
    const edgeDirs = [
      join(context.projectRoot, 'src', 'handlers'),
      join(context.projectRoot, 'src', 'api', 'handlers'),
      join(context.projectRoot, 'src', 'controllers'),
      join(context.projectRoot, 'src', 'api', 'controllers'),
    ];
    for (const edgeDir of edgeDirs) {
      const edgeFiles = await findTsFiles(edgeDir);
      for (const filePath of edgeFiles) {
        const sf = openSourceFile(filePath);
        if (!sf) continue;
        const text = sf.getFullText();

        if (/\berrorResponse\s*\(/.test(text)) {
          violations.push(
            violation(
              RULE_ID,
              'error',
              filePath,
              'Handler/controller uses errorResponse(...) wrapper. Use typed http-errors instead of manual response builders.',
              'Throw createError(...) from http-errors and let middleware format the HTTP response.',
            ),
          );
        }

        if (importsHttpErrors(sf)) {
          continue;
        }
        violations.push(
          violation(
            RULE_ID,
            'error',
            filePath,
            'Handler/controller file does not import http-errors. Use http-errors for HTTP error responses.',
            "Add: import createError from 'http-errors'; and use createError(404, 'Not found') etc.",
          ),
        );
      }
    }

    // Library/service files must NOT import http-errors
    const libDirs = ['lib', 'core', 'services'];
    for (const libDir of libDirs) {
      const libFiles = await findTsFiles(join(context.projectRoot, 'src', libDir));
      for (const filePath of libFiles) {
        const sf = openSourceFile(filePath);
        if (!sf) continue;
        if (importsHttpErrors(sf)) {
          violations.push(
            violation(
              RULE_ID,
              'error',
              filePath,
              'Library/service file imports http-errors. Domain code must use custom typed errors, not HTTP-specific error libraries.',
              'Create a typed error class (e.g. class NotFoundError extends Error) and throw that instead.',
            ),
          );
        }
      }
    }

    return violations;
  },

  explain(): string {
    return [
      `${RULE_ID}: Typed error strategy.`,
      '',
      'Handler/controller files (src/handlers/**, src/controllers/**):',
      '  MUST import and use http-errors for HTTP error responses.',
      '  e.g. throw createError(404, "User not found")',
      '',
      'Library/service files (src/lib/**, src/core/**, src/services/**):',
      '  MUST NOT import http-errors.',
      '  Throw custom typed errors instead:',
      '  class UserNotFoundError extends Error { constructor(id: string) { super(`User ${id} not found`); } }',
    ].join('\n');
  },
};
