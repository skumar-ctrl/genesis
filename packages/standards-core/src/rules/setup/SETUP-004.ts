import { join } from 'path';
import type { Rule, RuleContext, ResolvedRuleConfig, Violation, FixResult } from '@genesis/engine';
import { readJson, violation } from '../architecture/helpers.js';

const RULE_ID = 'SETUP-004';
const DEFAULT_SCRIPTS = [
  'build',
  'lint',
  'lint:fix',
  'test',
  'test:watch',
  'test:ci',
  'test:unit',
  'test:integration',
  'test:integration:local',
  'test:integration:dev',
  'test:e2e',
  'prebuild',
  'docs:validate',
  'docs:serve',
  'start',
  'start:local',
  'generate',
  'precommit',
];

const DEFAULT_SCRIPT_VALUES: Record<string, string> = {
  build: 'pnpm lint && pnpm test && tsc --build',
  prebuild: 'pnpm lint',
  lint: 'eslint src --ext .ts',
  'lint:fix': 'eslint src --ext .ts --fix',
  test: 'jest',
  'test:watch': 'jest --watch',
  'test:ci': 'jest --ci --coverage --maxWorkers=2',
  'test:unit': 'jest --testPathPattern=tests/unit',
  'test:integration': 'jest --config jest.integration.config.js',
  'test:integration:local': 'STAGE=local jest --config jest.integration.config.js',
  'test:integration:dev': 'STAGE=dev jest --config jest.integration.config.js',
  'test:e2e': 'jest --testPathPattern=tests/e2e',
  'docs:validate': 'redocly lint docs/openapi.yaml',
  'docs:serve': 'redocly preview-docs docs/openapi.yaml',
  start: 'sam local start-api',
  'start:local': 'sam local start-api --env-vars .env',
  generate: 'openapi-typescript docs/openapi.yaml --output src/schemas/openapi.d.ts',
  precommit: 'pnpm lint && pnpm test',
};

type PackageJson = { scripts?: Record<string, string>; [key: string]: unknown };

export const SETUP004: Rule = {
  metadata: {
    id: RULE_ID,
    name: 'All required npm scripts present',
    category: 'setup',
    severity: 'error',
    description: 'package.json must have all required npm scripts (configurable).',
    rationale: 'Standardised script names let any developer — and CI — run any lifecycle action without reading project-specific docs. Missing scripts mean CI failures and inconsistent developer experiences.',
    autoFixAvailable: true,
    appliesTo: ['service', 'production-service'],
    tags: ['setup', 'scripts', 'npm', 'build'],
    standardsSection: 'Rule 33',
    sinceVersion: '1.0',
  },
  configSchema: {
    type: 'object',
    properties: {
      requiredScripts: { type: 'array', description: 'npm script names that must be present in package.json.', default: DEFAULT_SCRIPTS },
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
        `Required npm script "${s}" is missing from package.json.`,
        `Add "${s}" to the scripts section of package.json.`,
        { autoFixAvailable: true }));
  },

  async fix(context: RuleContext, config: ResolvedRuleConfig): Promise<FixResult[]> {
    const required = (config.config['requiredScripts'] as string[] | undefined) ?? DEFAULT_SCRIPTS;
    const pkgPath = join(context.projectRoot, 'package.json');
    const pkg = await readJson<PackageJson>(pkgPath);
    if (!pkg) return [{ ruleId: RULE_ID, filePath: pkgPath, applied: false, error: 'package.json not found' }];

    const { writeFile } = await import('fs/promises');
    const scripts = { ...(pkg.scripts ?? {}) };
    let changed = false;
    for (const s of required) {
      if (!scripts[s]) {
        scripts[s] = DEFAULT_SCRIPT_VALUES[s] ?? `echo "TODO: implement ${s}"`;
        changed = true;
      }
    }
    if (!changed) return [];
    const updated = { ...pkg, scripts };
    await writeFile(pkgPath, JSON.stringify(updated, null, 2) + '\n', 'utf-8');
    return [{ ruleId: RULE_ID, filePath: pkgPath, applied: true, diff: 'Added missing npm scripts' }];
  },

  explain(): string {
    return [
      `${RULE_ID}: All required npm scripts must be present in package.json.`,
      '',
      `Default required scripts: ${DEFAULT_SCRIPTS.join(', ')}`,
      '',
      'Override via genesis.config.yml:',
      '  rules:',
      '    SETUP-004:',
      '      config:',
      '        requiredScripts:',
      '          - build',
      '          - lint',
    ].join('\n');
  },
};
