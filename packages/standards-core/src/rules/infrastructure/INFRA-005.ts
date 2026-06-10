import { readFile } from 'fs/promises';
import { join } from 'path';
import type { Rule, RuleContext, ResolvedRuleConfig, Violation, FixResult } from '@genesis/engine';
import { transform } from '@genesis/engine';
import { violation, findTsFiles } from '../architecture/helpers.js';

const RULE_ID = 'INFRA-005';
// Match relative imports that don't end with .js, .json, .css, or a directory indicator
const MISSING_EXT_RE = /from\s+['"](\.[^'"]+)['"]/g;

function needsJsExt(specifier: string): boolean {
  return (
    specifier.startsWith('.') &&
    !specifier.endsWith('.js') &&
    !specifier.endsWith('.json') &&
    !specifier.endsWith('.css') &&
    !specifier.endsWith('.mjs') &&
    !specifier.endsWith('.cjs')
  );
}

export const INFRA005: Rule = {
  metadata: {
    id: RULE_ID,
    name: 'TypeScript imports use .js extension',
    category: 'infrastructure',
    severity: 'error',
    description: 'All relative TypeScript imports must use the .js file extension (ESM requirement).',
    rationale: 'With NodeNext module resolution, the runtime loads the compiled .js files. TypeScript respects the .js extension in source — without it, Node cannot resolve modules at runtime.',
    autoFixAvailable: true,
    appliesTo: ['service', 'production-service'],
    tags: ['esm', 'typescript', 'imports', 'infrastructure'],
    standardsSection: 'Rule 26',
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
      const matches = [...content.matchAll(MISSING_EXT_RE)];
      const bad = matches.filter((m) => needsJsExt(m[1]!));

      if (bad.length > 0) {
        violations.push(
          violation(
            RULE_ID, 'error', file,
            `${bad.length} relative import(s) missing .js extension: ${bad.map((m) => m[1]).join(', ')}.`,
            "Add .js extension to all relative imports: import { foo } from './foo.js'",
            { autoFixAvailable: true },
          ),
        );
      }
    }
    return violations;
  },

  async fix(context: RuleContext, _config: ResolvedRuleConfig): Promise<FixResult[]> {
    const srcDir = join(context.projectRoot, 'src');
    const files = await findTsFiles(srcDir);
    const results: FixResult[] = [];

    for (const file of files) {
      const content = await readFile(file, 'utf-8');
      const hasMissing = [...content.matchAll(MISSING_EXT_RE)].some((m) => needsJsExt(m[1]!));
      if (!hasMissing) continue;

      const result = await transform(
        file,
        (sf) => {
          let text = sf.getFullText();
          text = text.replace(MISSING_EXT_RE, (match, spec: string) => {
            if (!needsJsExt(spec)) return match;
            const quote = match.includes("'") ? "'" : '"';
            return `from ${quote}${spec}.js${quote}`;
          });
          sf.replaceWithText(text);
        },
        { projectRoot: context.projectRoot },
      );
      results.push({ ruleId: RULE_ID, filePath: file, applied: true, diff: result.diff });
    }
    return results;
  },

  explain(): string {
    return [
      `${RULE_ID}: All relative TypeScript imports must use the .js extension.`,
      '',
      'Incorrect: import { handler } from "./handler"',
      "Correct:   import { handler } from './handler.js'",
      '',
      'TypeScript with NodeNext moduleResolution requires .js extensions on imports',
      'because the runtime loads compiled .js files, not .ts files.',
    ].join('\n');
  },
};
