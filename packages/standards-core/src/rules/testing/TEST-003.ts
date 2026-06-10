import { join } from 'path';
import type { Rule, RuleContext, ResolvedRuleConfig, Violation, FixResult } from '@genesis/engine';
import { readJson, violation } from '../architecture/helpers.js';

const RULE_ID = 'TEST-003';
const DEFAULT_SCRIPTS = ['test:integration', 'test:integration:local', 'test:integration:dev'];

type PackageJson = { scripts?: Record<string, string>; [key: string]: unknown };

export const TEST003: Rule = {
  metadata: {
    id: RULE_ID,
    name: 'Integration test scripts present',
    category: 'testing',
    severity: 'error',
    description: 'package.json must have test:integration, test:integration:local, and test:integration:dev scripts.',
    rationale: 'Standard integration test scripts enable CI to run tests against shared, local, and dev environments without per-project configuration knowledge.',
    autoFixAvailable: true,
    appliesTo: ['service', 'production-service'],
    tags: ['testing', 'scripts', 'integration'],
    standardsSection: 'Rule 11',
    sinceVersion: '1.0',
  },
  configSchema: {
    type: 'object',
    properties: {
      requiredScripts: { type: 'array', description: 'Integration test scripts that must be present in package.json.', default: DEFAULT_SCRIPTS },
    },
    additionalProperties: false,
  },
  defaultConfig: { requiredScripts: DEFAULT_SCRIPTS },

  async validate(context: RuleContext, config: ResolvedRuleConfig): Promise<Violation[]> {
    const required = (config.config['requiredScripts'] as string[] | undefined) ?? DEFAULT_SCRIPTS;
    const pkgPath = join(context.projectRoot, 'package.json');
    const pkg = await readJson<PackageJson>(pkgPath);
    if (!pkg) return [];

    const scripts = pkg.scripts ?? {};
    return required
      .filter((s) => !scripts[s])
      .map((s) => violation(RULE_ID, 'error', pkgPath,
        `Missing required integration test script "${s}" in package.json.`,
        `Add "${s}": "jest --config jest.integration.config.js" to scripts.`,
        { autoFixAvailable: true }));
  },

  async fix(context: RuleContext, config: ResolvedRuleConfig): Promise<FixResult[]> {
    const required = (config.config['requiredScripts'] as string[] | undefined) ?? DEFAULT_SCRIPTS;
    const pkgPath = join(context.projectRoot, 'package.json');
    const pkg = await readJson<PackageJson>(pkgPath);
    if (!pkg) return [{ ruleId: RULE_ID, filePath: pkgPath, applied: false, error: 'package.json not found' }];

    const { writeFile } = await import('fs/promises');
    const scripts = pkg.scripts ?? {};
    let changed = false;
    for (const s of required) {
      if (!scripts[s]) {
        scripts[s] = 'jest --config jest.integration.config.js';
        changed = true;
      }
    }
    if (!changed) return [];
    const updated = { ...pkg, scripts };
    await writeFile(pkgPath, JSON.stringify(updated, null, 2) + '\n', 'utf-8');
    return [{ ruleId: RULE_ID, filePath: pkgPath, applied: true, diff: `Added missing integration test scripts` }];
  },

  explain(): string {
    return [
      `${RULE_ID}: Integration test scripts must be present in package.json.`,
      '',
      `Default required scripts: ${DEFAULT_SCRIPTS.join(', ')}`,
      '',
      'Override via genesis.config.yml:',
      '  rules:',
      '    TEST-003:',
      '      config:',
      '        requiredScripts:',
      '          - test:integration',
      '          - test:integration:local',
    ].join('\n');
  },
};
