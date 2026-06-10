import { readFile } from 'fs/promises';
import { existsSync } from 'fs';
import { join } from 'path';
import type { Rule, RuleContext, ResolvedRuleConfig, Violation, FixResult } from '@genesis/engine';
import { violation } from '../architecture/helpers.js';

const RULE_ID = 'TEST-001';
const DEFAULT_LINES = 80;
const DEFAULT_BRANCHES = 70;

const JEST_CONFIGS = ['jest.config.js', 'jest.config.ts', 'jest.config.mjs', 'jest.config.cjs'];

export const TEST001: Rule = {
  metadata: {
    id: RULE_ID,
    name: 'Jest coverage thresholds: lines ≥ 80%, branches ≥ 70%',
    category: 'testing',
    severity: 'error',
    description: 'Jest must be configured with coverage thresholds: lines ≥ 80%, branches ≥ 70% (both configurable).',
    rationale: 'Minimum coverage thresholds catch regressions early and ensure new code is tested. Branches threshold specifically validates conditional logic is exercised.',
    autoFixAvailable: true,
    appliesTo: ['service', 'production-service'],
    tags: ['testing', 'jest', 'coverage'],
    standardsSection: 'Rule 10',
    sinceVersion: '1.0',
  },
  configSchema: {
    type: 'object',
    properties: {
      lines: { type: 'number', description: 'Minimum line coverage percentage (default 80).', default: DEFAULT_LINES },
      branches: { type: 'number', description: 'Minimum branch coverage percentage (default 70).', default: DEFAULT_BRANCHES },
    },
    additionalProperties: false,
  },
  defaultConfig: { lines: DEFAULT_LINES, branches: DEFAULT_BRANCHES },

  async validate(context: RuleContext, config: ResolvedRuleConfig): Promise<Violation[]> {
    const requiredLines = (config.config['lines'] as number | undefined) ?? DEFAULT_LINES;
    const requiredBranches = (config.config['branches'] as number | undefined) ?? DEFAULT_BRANCHES;

    const configFile = JEST_CONFIGS.map((f) => join(context.projectRoot, f)).find(existsSync);
    if (!configFile) {
      return [violation(RULE_ID, 'error', join(context.projectRoot, 'jest.config.js'),
        'No Jest configuration file found.',
        'Create jest.config.js with coverageThreshold.global.lines and branches settings.',
        { autoFixAvailable: true })];
    }

    const content = await readFile(configFile, 'utf-8');
    const violations: Violation[] = [];

    const linesMatch = content.match(/lines\s*:\s*([\d.]+)/);
    const branchesMatch = content.match(/branches\s*:\s*([\d.]+)/);

    if (!linesMatch) {
      violations.push(violation(RULE_ID, 'error', configFile,
        'Jest config missing coverageThreshold.global.lines.',
        `Add lines: ${requiredLines} to coverageThreshold.global in jest.config.`,
        { autoFixAvailable: true }));
    } else {
      const actual = parseFloat(linesMatch[1]!);
      if (actual < requiredLines) {
        violations.push(violation(RULE_ID, 'error', configFile,
          `Jest line coverage threshold ${actual}% is below required ${requiredLines}%.`,
          `Increase lines to at least ${requiredLines} in coverageThreshold.global.`,
          { autoFixAvailable: true }));
      }
    }

    if (!branchesMatch) {
      violations.push(violation(RULE_ID, 'error', configFile,
        'Jest config missing coverageThreshold.global.branches.',
        `Add branches: ${requiredBranches} to coverageThreshold.global in jest.config.`,
        { autoFixAvailable: true }));
    } else {
      const actual = parseFloat(branchesMatch[1]!);
      if (actual < requiredBranches) {
        violations.push(violation(RULE_ID, 'error', configFile,
          `Jest branch coverage threshold ${actual}% is below required ${requiredBranches}%.`,
          `Increase branches to at least ${requiredBranches} in coverageThreshold.global.`,
          { autoFixAvailable: true }));
      }
    }

    return violations;
  },

  async fix(context: RuleContext, config: ResolvedRuleConfig): Promise<FixResult[]> {
    const requiredLines = (config.config['lines'] as number | undefined) ?? DEFAULT_LINES;
    const requiredBranches = (config.config['branches'] as number | undefined) ?? DEFAULT_BRANCHES;
    const { writeFile } = await import('fs/promises');

    const configFile = JEST_CONFIGS.map((f) => join(context.projectRoot, f)).find(existsSync)
      ?? join(context.projectRoot, 'jest.config.js');

    if (!existsSync(configFile)) {
      const content = `export default {
  collectCoverage: true,
  coverageThreshold: {
    global: {
      lines: ${requiredLines},
      branches: ${requiredBranches},
    },
  },
};\n`;
      await writeFile(configFile, content, 'utf-8');
      return [{ ruleId: RULE_ID, filePath: configFile, applied: true, diff: 'Created jest.config.js with coverage thresholds' }];
    }
    const originalContent = await readFile(configFile, 'utf-8');
    let content = originalContent;
    const linesMatch = content.match(/lines\s*:\s*([\d.]+)/);
    const branchesMatch = content.match(/branches\s*:\s*([\d.]+)/);

    if (linesMatch && parseFloat(linesMatch[1]!) < requiredLines) {
      content = content.replace(/lines\s*:\s*[\d.]+/, `lines: ${requiredLines}`);
    }
    if (branchesMatch && parseFloat(branchesMatch[1]!) < requiredBranches) {
      content = content.replace(/branches\s*:\s*[\d.]+/, `branches: ${requiredBranches}`);
    }
    if (content === originalContent) {
      return [];
    }

    await writeFile(configFile, content, 'utf-8');
    return [{ ruleId: RULE_ID, filePath: configFile, applied: true, diff: `Updated coverage thresholds to lines: ${requiredLines}, branches: ${requiredBranches}` }];
  },

  explain(): string {
    return [
      `${RULE_ID}: Jest must be configured with minimum coverage thresholds.`,
      '',
      `Default: lines ≥ ${DEFAULT_LINES}%, branches ≥ ${DEFAULT_BRANCHES}%`,
      '',
      'Example jest.config.js:',
      '  coverageThreshold: {',
      '    global: { lines: 80, branches: 70 }',
      '  }',
      '',
      'Override via genesis.config.yml:',
      '  rules:',
      '    TEST-001:',
      '      config:',
      '        lines: 90',
      '        branches: 80',
    ].join('\n');
  },
};
