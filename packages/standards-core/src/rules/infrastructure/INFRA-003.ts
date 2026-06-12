import { writeFileForce } from '@genesis/engine';
import { join } from 'path';
import type { Rule, RuleContext, ResolvedRuleConfig, Violation, FixResult } from '@genesis/engine';
import { readJson, violation } from '../architecture/helpers.js';

const RULE_ID = 'INFRA-003';

const DEFAULT_REQUIRED_FLAGS = [
  'strict',
  'esModuleInterop',
  'skipLibCheck',
  'noUncheckedIndexedAccess',
  'noUnusedLocals',
  'noUnusedParameters',
  'noFallthroughCasesInSwitch',
  'composite',
  'declaration',
  'sourceMap',
  'target',
  'module',
];

type TsConfig = {
  compilerOptions?: Record<string, unknown>;
};

export const INFRA003: Rule = {
  metadata: {
    id: RULE_ID,
    name: 'tsconfig.json required compiler flags',
    category: 'infrastructure',
    severity: 'error',
    description: 'tsconfig.json must include all required compiler flags.',
    rationale: 'A consistent tsconfig baseline ensures type safety, ESM compatibility, and project reference support across all services. Deviations create subtle runtime differences.',
    autoFixAvailable: true,
    appliesTo: ['service', 'production-service'],
    tags: ['typescript', 'tsconfig', 'infrastructure'],
    standardsSection: 'Rule 26',
    sinceVersion: '1.0',
  },
  configSchema: {
    type: 'object',
    properties: {
      requiredFlags: { type: 'array', description: 'List of required tsconfig compilerOptions keys.' },
    },
    additionalProperties: false,
  },
  defaultConfig: { requiredFlags: DEFAULT_REQUIRED_FLAGS },

  async validate(context: RuleContext, config: ResolvedRuleConfig): Promise<Violation[]> {
    const requiredFlags = (config.config['requiredFlags'] as string[] | undefined) ?? DEFAULT_REQUIRED_FLAGS;
    const tsConfigPath = join(context.projectRoot, 'tsconfig.json');
    const tsConfig = await readJson<TsConfig>(tsConfigPath);

    if (!tsConfig) {
      return [violation(RULE_ID, 'error', tsConfigPath, 'tsconfig.json not found.', 'Create tsconfig.json with all required compiler flags.', { autoFixAvailable: true })];
    }

    const opts = tsConfig.compilerOptions ?? {};
    const violations: Violation[] = [];

    for (const flag of requiredFlags) {
      const value = opts[flag];
      if (value === undefined || value === false) {
        violations.push(
          violation(
            RULE_ID, 'error', tsConfigPath,
            `tsconfig.json is missing required compiler flag: "${flag}".`,
            `Add "${flag}": true (or appropriate value) to compilerOptions.`,
            { autoFixAvailable: true },
          ),
        );
      }
    }
    return violations;
  },

  async fix(context: RuleContext, config: ResolvedRuleConfig): Promise<FixResult[]> {
    const requiredFlags = (config.config['requiredFlags'] as string[] | undefined) ?? DEFAULT_REQUIRED_FLAGS;
    const tsConfigPath = join(context.projectRoot, 'tsconfig.json');
    const tsConfig = (await readJson<TsConfig>(tsConfigPath)) ?? { compilerOptions: {} };

    const opts = tsConfig.compilerOptions ?? {};
    const stringFlags: Record<string, string> = { target: 'ES2022', module: 'NodeNext', moduleResolution: 'NodeNext' };
    const added: string[] = [];

    for (const flag of requiredFlags) {
      if (opts[flag] === undefined || opts[flag] === false) {
        opts[flag] = stringFlags[flag] ?? true;
        added.push(flag);
      }
    }

    if (added.length === 0) return [];

    const updated = { ...tsConfig, compilerOptions: opts };
    await writeFileForce(tsConfigPath, JSON.stringify(updated, null, 2) + '\n', 'utf-8');
    return [{ ruleId: RULE_ID, filePath: tsConfigPath, applied: true, diff: `Added flags: ${added.join(', ')}` }];
  },

  explain(): string {
    return [
      `${RULE_ID}: tsconfig.json must include all required compiler flags.`,
      '',
      `Default required flags: ${DEFAULT_REQUIRED_FLAGS.join(', ')}`,
      '',
      'Override via genesis.config.yml:',
      '  rules:',
      '    INFRA-003:',
      '      requiredFlags: ["strict", "esModuleInterop", "myExtraFlag"]',
    ].join('\n');
  },
};
