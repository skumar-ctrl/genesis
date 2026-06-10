import { rename } from 'fs/promises';
import { join, basename, dirname } from 'path';
import type { Rule, RuleContext, ResolvedRuleConfig, Violation, FixResult } from '@genesis/engine';
import { findTsFiles, openSourceFile, violation } from './helpers.js';

const RULE_ID = 'ARCH-006';

export const ARCH006: Rule = {
  metadata: {
    id: RULE_ID,
    name: 'One exported handler per file; name matches filename',
    category: 'architecture',
    severity: 'error',
    description:
      'Each file in src/handlers/ must export exactly one handler function, and the function name must match the filename.',
    rationale:
      'One handler per file makes each operation independently testable and prevents handlers from growing into monoliths.',
    autoFixAvailable: true,
    appliesTo: ['service', 'production-service'],
    tags: ['architecture', 'handlers'],
    standardsSection: 'ARCH Rule 3',
    sinceVersion: '1.0',
  },
  configSchema: { type: 'object', properties: {}, additionalProperties: false },
  defaultConfig: {},

  async validate(context: RuleContext, _config: ResolvedRuleConfig): Promise<Violation[]> {
    const handlersDir = join(context.projectRoot, 'src', 'handlers');
    const files = await findTsFiles(handlersDir);
    const violations: Violation[] = [];

    for (const filePath of files) {
      const sf = openSourceFile(filePath);
      if (!sf) continue;

      const expectedName = basename(filePath, '.ts');

      // Collect exported function names
      const exportedFunctions: string[] = [];

      for (const fn of sf.getFunctions()) {
        if (fn.isExported()) exportedFunctions.push(fn.getName() ?? '');
      }

      for (const varDecl of sf.getVariableStatements()) {
        if (varDecl.isExported()) {
          for (const decl of varDecl.getDeclarations()) {
            exportedFunctions.push(decl.getName());
          }
        }
      }

      if (exportedFunctions.length === 0) {
        violations.push(
          violation(
            RULE_ID,
            'error',
            filePath,
            `Handler file "${basename(filePath)}" has no exported handler function.`,
            `Export a handler function named "${expectedName}" from this file.`,
          ),
        );
        continue;
      }

      if (exportedFunctions.length > 1) {
        violations.push(
          violation(
            RULE_ID,
            'error',
            filePath,
            `Handler file "${basename(filePath)}" exports ${exportedFunctions.length} functions (${exportedFunctions.join(', ')}). Each file must export exactly one handler.`,
            'Move additional handlers to their own files.',
          ),
        );
      }

      const handlerName = exportedFunctions[0]!;
      if (handlerName !== expectedName) {
        violations.push(
          violation(
            RULE_ID,
            'error',
            filePath,
            `Handler "${handlerName}" does not match filename "${basename(filePath)}". Rename the file to "${handlerName}.ts".`,
            `Rename ${basename(filePath)} to ${handlerName}.ts`,
            { autoFixAvailable: true },
          ),
        );
      }
    }

    return violations;
  },

  async fix(context: RuleContext, _config: ResolvedRuleConfig): Promise<FixResult[]> {
    const handlersDir = join(context.projectRoot, 'src', 'handlers');
    const files = await findTsFiles(handlersDir);
    const results: FixResult[] = [];

    for (const filePath of files) {
      const sf = openSourceFile(filePath);
      if (!sf) continue;

      const expectedName = basename(filePath, '.ts');
      const exportedFn = sf.getFunctions().find((f) => f.isExported())?.getName()
        ?? sf.getVariableStatements().find((v) => v.isExported())?.getDeclarations()[0]?.getName();

      if (!exportedFn || exportedFn === expectedName) continue;

      const newPath = join(dirname(filePath), `${exportedFn}.ts`);
      try {
        await rename(filePath, newPath);
        results.push({ ruleId: RULE_ID, filePath, applied: true, diff: `Renamed ${basename(filePath)} → ${exportedFn}.ts` });
      } catch (err) {
        results.push({ ruleId: RULE_ID, filePath, applied: false, error: String(err) });
      }
    }

    return results;
  },

  explain(): string {
    return [
      `${RULE_ID}: One exported handler per file; name matches filename.`,
      '',
      'Each file in src/handlers/ must:',
      '  1. Export exactly one handler function',
      '  2. The function name must match the filename (without .ts)',
      '',
      'Example: src/handlers/getUser.ts must export a function named getUser.',
      '',
      'Auto-fix: renames the file to match the exported function name.',
    ].join('\n');
  },
};
