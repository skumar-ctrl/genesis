import { join } from 'path';
import type { Rule, RuleContext, ResolvedRuleConfig, Violation, FixResult } from '@genesis/engine';
import { readJson, violation } from '../architecture/helpers.js';

const RULE_ID = 'INFRA-004';

type PackageJson = { type?: string; [key: string]: unknown };

export const INFRA004: Rule = {
  metadata: {
    id: RULE_ID,
    name: 'package.json has "type": "module"',
    category: 'infrastructure',
    severity: 'error',
    description: 'package.json must declare "type": "module" to enable native ESM.',
    rationale: 'Native ESM is required for NodeNext module resolution, .js import extensions, and compatibility with the TypeScript ESM target. Without it, Node treats .js files as CommonJS.',
    autoFixAvailable: true,
    appliesTo: ['service', 'production-service'],
    tags: ['esm', 'typescript', 'infrastructure'],
    standardsSection: 'Rule 26',
    sinceVersion: '1.0',
  },
  configSchema: { type: 'object', properties: {}, additionalProperties: false },
  defaultConfig: {},

  async validate(context: RuleContext, _config: ResolvedRuleConfig): Promise<Violation[]> {
    const pkgPath = join(context.projectRoot, 'package.json');
    const pkg = await readJson<PackageJson>(pkgPath);
    if (!pkg) return [violation(RULE_ID, 'error', pkgPath, 'package.json not found.', 'Create package.json with "type": "module".', { autoFixAvailable: true })];
    if (pkg.type === 'module') return [];

    return [
      violation(
        RULE_ID, 'error', pkgPath,
        `package.json "type" is "${pkg.type ?? 'missing'}" — must be "module".`,
        'Add or update "type": "module" in package.json.',
        { autoFixAvailable: true },
      ),
    ];
  },

  async fix(context: RuleContext, _config: ResolvedRuleConfig): Promise<FixResult[]> {
    const pkgPath = join(context.projectRoot, 'package.json');
    const pkg = await readJson<PackageJson>(pkgPath);
    if (!pkg) return [{ ruleId: RULE_ID, filePath: pkgPath, applied: false, error: 'package.json not found' }];
    if (pkg.type === 'module') return [];

    const { writeFile } = await import('fs/promises');
    const updated = { ...pkg, type: 'module' };
    await writeFile(pkgPath, JSON.stringify(updated, null, 2) + '\n', 'utf-8');
    return [{ ruleId: RULE_ID, filePath: pkgPath, applied: true, diff: '+ "type": "module"' }];
  },

  explain(): string {
    return [
      `${RULE_ID}: package.json must have "type": "module".`,
      '',
      'Add to package.json:',
      '  "type": "module"',
      '',
      'This tells Node.js to treat .js files as ES Modules (not CommonJS),',
      'which is required for NodeNext module resolution and .js import extensions.',
    ].join('\n');
  },
};
