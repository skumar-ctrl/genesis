import { existsSync } from 'fs';
import { join } from 'path';
import type { Rule, RuleContext, ResolvedRuleConfig, Violation, FixResult } from '@genesis/engine';
import { violation } from '../architecture/helpers.js';

const RULE_ID = 'TEST-002';
const REQUIRED_DIRS = ['tests/unit', 'tests/integration', 'tests/e2e'];

export const TEST002: Rule = {
  metadata: {
    id: RULE_ID,
    name: 'Test directory structure: unit, integration, e2e',
    category: 'testing',
    severity: 'error',
    description: 'tests/unit/, tests/integration/, and tests/e2e/ directories must be present.',
    rationale: 'Consistent directory structure enables standardised test scripts, CI pipeline stages, and coverage collection per test type.',
    autoFixAvailable: true,
    appliesTo: ['service', 'production-service'],
    tags: ['testing', 'structure', 'directories'],
    standardsSection: 'Rule 10',
    sinceVersion: '1.0',
  },
  configSchema: { type: 'object', properties: {}, additionalProperties: false },
  defaultConfig: {},

  async validate(context: RuleContext, _config: ResolvedRuleConfig): Promise<Violation[]> {
    const violations: Violation[] = [];
    for (const dir of REQUIRED_DIRS) {
      const fullPath = join(context.projectRoot, dir);
      if (!existsSync(fullPath)) {
        violations.push(violation(RULE_ID, 'error', join(context.projectRoot, dir),
          `Required test directory "${dir}" is missing.`,
          `Create the directory: mkdir -p ${dir}`,
          { autoFixAvailable: true }));
      }
    }
    return violations;
  },

  async fix(context: RuleContext, _config: ResolvedRuleConfig): Promise<FixResult[]> {
    const { mkdir, writeFile } = await import('fs/promises');
    const results: FixResult[] = [];
    for (const dir of REQUIRED_DIRS) {
      const fullPath = join(context.projectRoot, dir);
      if (!existsSync(fullPath)) {
        await mkdir(fullPath, { recursive: true });
        await writeFile(join(fullPath, '.gitkeep'), '', 'utf-8');
        results.push({ ruleId: RULE_ID, filePath: fullPath, applied: true, diff: `Created ${dir}/.gitkeep` });
      }
    }
    return results;
  },

  explain(): string {
    return [
      `${RULE_ID}: Required test directories must be present.`,
      '',
      `Required: ${REQUIRED_DIRS.join(', ')}`,
      '',
      'These directories map to CI pipeline stages:',
      '  tests/unit/        → test:unit (fast, no I/O)',
      '  tests/integration/ → test:integration (real AWS resources)',
      '  tests/e2e/         → test:e2e (full flow)',
    ].join('\n');
  },
};
