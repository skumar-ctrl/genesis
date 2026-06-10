import { readFile } from 'fs/promises';
import { existsSync } from 'fs';
import { join } from 'path';
import type { Rule, RuleContext, ResolvedRuleConfig, Violation } from '@genesis/engine';
import { violation, findTsFiles } from '../architecture/helpers.js';

const RULE_ID = 'TEST-004';

const MOCK_FILE_RE = /mock/i;

export const TEST004: Rule = {
  metadata: {
    id: RULE_ID,
    name: 'Mock adapters implement reset() and seed()',
    category: 'testing',
    severity: 'warning',
    description: 'Mock adapters must implement the same interface as real adapters including reset() and seed() methods.',
    rationale: 'Without reset() tests bleed state between runs. Without seed() tests cannot set up known data states. Consistent mock shape prevents divergence between test and production behaviour.',
    autoFixAvailable: false,
    appliesTo: ['service', 'production-service'],
    tags: ['testing', 'mocks', 'adapters'],
    standardsSection: 'Rule 12',
    sinceVersion: '1.0',
  },
  configSchema: { type: 'object', properties: {}, additionalProperties: false },
  defaultConfig: {},

  async validate(context: RuleContext, _config: ResolvedRuleConfig): Promise<Violation[]> {
    const testsDir = join(context.projectRoot, 'tests');
    if (!existsSync(testsDir)) return [];

    const files = await findTsFiles(testsDir);
    const mockFiles = files.filter((f) => MOCK_FILE_RE.test(f));
    const violations: Violation[] = [];

    for (const file of mockFiles) {
      const content = await readFile(file, 'utf-8');
      const hasExport = /export\s+(class|const|function|default)/.test(content);
      if (!hasExport) continue;

      const hasReset = /\breset\s*\(/.test(content);
      const hasSeed = /\bseed\s*\(/.test(content);

      if (!hasReset || !hasSeed) {
        const missing = [!hasReset && 'reset()', !hasSeed && 'seed()'].filter(Boolean).join(' and ');
        violations.push(violation(RULE_ID, 'warning', file,
          `Mock adapter looks like it is missing ${missing}. All mock adapters must implement reset() and seed().`,
          `Add ${missing} methods that clear and populate mock data respectively.`));
      }
    }
    return violations;
  },

  explain(): string {
    return [
      `${RULE_ID}: Mock adapters must implement reset() and seed() methods.`,
      '',
      'This is a heuristic check — files matching /mock/i in tests/ are inspected.',
      '',
      'Required shape:',
      '  export class MockUserRepository implements UserRepository {',
      '    reset(): void { /* clear all data */ }',
      '    seed(data: User[]): void { /* populate mock data */ }',
      '    // ... interface methods',
      '  }',
    ].join('\n');
  },
};
