import { readFile } from 'fs/promises';
import { join } from 'path';
import type { Rule, RuleContext, ResolvedRuleConfig, Violation } from '@genesis/engine';
import { violation, findTsFiles } from '../architecture/helpers.js';

const RULE_ID = 'TEST-005';

const EXPORT_RE = /^export\s+(?:async\s+)?(?:function|class)\s+(\w+)/gm;
const JSDOC_RE = /\/\*\*[\s\S]*?\*\/\s*$/;

export const TEST005: Rule = {
  metadata: {
    id: RULE_ID,
    name: 'All exported functions and classes have TSDoc/JSDoc comments',
    category: 'testing',
    severity: 'warning',
    description: 'Every exported function and class in src/ must have a TSDoc or JSDoc comment.',
    rationale: 'TSDoc comments are the primary form of API documentation for internal packages. They are rendered by IDEs, generate documentation sites, and are required by TEST-005 itself.',
    autoFixAvailable: false,
    appliesTo: ['service', 'production-service'],
    tags: ['testing', 'documentation', 'tsdoc', 'jsdoc'],
    standardsSection: 'Rule 13',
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
      let match: RegExpExecArray | null;
      EXPORT_RE.lastIndex = 0;
      while ((match = EXPORT_RE.exec(content)) !== null) {
        const matchIndex = match.index;
        const lineNum = content.slice(0, matchIndex).split('\n').length;

        const preceding = content.slice(0, matchIndex).trimEnd();
        if (!JSDOC_RE.test(preceding)) {
          violations.push(violation(RULE_ID, 'warning', file,
            `Exported "${match[1]}" on line ${lineNum} is missing a TSDoc/JSDoc comment.`,
            `Add a /** ... */ comment immediately before the export.`,
            { line: lineNum }));
        }
      }
    }
    return violations;
  },

  explain(): string {
    return [
      `${RULE_ID}: Every exported function and class must have a TSDoc/JSDoc comment.`,
      '',
      'This is a heuristic check on src/ TypeScript files.',
      '',
      'Example:',
      '  /** Creates a new user and returns the generated ULID. */',
      '  export async function createUser(name: string): Promise<string> { ... }',
      '',
      'Disable per file-pattern in genesis.config.yml:',
      '  overrides:',
      '    - patterns: ["tests/**"]',
      '      rules:',
      '        TEST-005:',
      '          enabled: false',
    ].join('\n');
  },
};
