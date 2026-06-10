import { join } from 'path';
import type { Rule, RuleContext, ResolvedRuleConfig, Violation, FixResult } from '@genesis/engine';
import { readJson, violation } from '../architecture/helpers.js';

const RULE_ID = 'INFRA-009';
const DEFAULT_MIDDY_MAJOR = 6;

type PackageJson = {
  dependencies?: Record<string, string>;
  devDependencies?: Record<string, string>;
};

function parseMajor(version: string): number | null {
  const clean = version.replace(/^[^0-9]*/, '');
  const major = parseInt(clean.split('.')[0] ?? '', 10);
  return isNaN(major) ? null : major;
}

export const INFRA009: Rule = {
  metadata: {
    id: RULE_ID,
    name: '@middy/* packages use consistent major version',
    category: 'infrastructure',
    severity: 'error',
    description: 'All @middy/* packages must use the same major version.',
    rationale: 'Mixed Middy major versions cause runtime middleware incompatibilities because Middy v5 and v6 have different internal event types and handler signatures.',
    autoFixAvailable: true,
    appliesTo: ['service', 'production-service'],
    tags: ['middy', 'lambda', 'middleware', 'infrastructure'],
    standardsSection: 'Rule 26',
    sinceVersion: '1.0',
  },
  configSchema: {
    type: 'object',
    properties: {
      middyMajor: { type: 'number', description: 'Required major version for all @middy/* packages, e.g. 6.' },
    },
    additionalProperties: false,
  },
  defaultConfig: { middyMajor: DEFAULT_MIDDY_MAJOR },

  async validate(context: RuleContext, config: ResolvedRuleConfig): Promise<Violation[]> {
    const expectedMajor = (config.config['middyMajor'] as number | undefined) ?? DEFAULT_MIDDY_MAJOR;
    const targetVersion = `${expectedMajor}.0.0`;
    const pkgPath = join(context.projectRoot, 'package.json');
    const pkg = await readJson<PackageJson>(pkgPath);
    if (!pkg) return [];

    const allDeps: Record<string, string> = {
      ...(pkg.dependencies ?? {}),
      ...(pkg.devDependencies ?? {}),
    };

    const middyDeps = Object.entries(allDeps).filter(([k]) => k.startsWith('@middy/'));
    const violations: Violation[] = [];

    for (const [name, version] of middyDeps) {
      const major = parseMajor(version);
      if (major === null || major !== expectedMajor) {
        violations.push(
          violation(
            RULE_ID, 'error', pkgPath,
            `@middy package "${name}" uses version "${version}" (major ${major ?? '?'}) — expected major ${expectedMajor}.`,
            `Update ${name} to an exact ${expectedMajor}.x.x version in package.json (for example ${targetVersion}).`,
            { autoFixAvailable: true },
          ),
        );
      }
    }
    return violations;
  },

  async fix(context: RuleContext, config: ResolvedRuleConfig): Promise<FixResult[]> {
    const expectedMajor = (config.config['middyMajor'] as number | undefined) ?? DEFAULT_MIDDY_MAJOR;
    const targetVersion = `${expectedMajor}.0.0`;
    const pkgPath = join(context.projectRoot, 'package.json');
    const pkg = await readJson<PackageJson>(pkgPath);
    if (!pkg) return [{ ruleId: RULE_ID, filePath: pkgPath, applied: false, error: 'package.json not found' }];

    const { writeFile } = await import('fs/promises');
    let changed = false;
    const updated = { ...pkg };

    for (const section of ['dependencies', 'devDependencies'] as const) {
      const deps = updated[section];
      if (!deps) continue;
      for (const [name, version] of Object.entries(deps)) {
        if (!name.startsWith('@middy/')) continue;
        const major = parseMajor(version);
        if (major !== expectedMajor) {
          deps[name] = targetVersion;
          changed = true;
        }
      }
    }

    if (!changed) return [];
    await writeFile(pkgPath, JSON.stringify(updated, null, 2) + '\n', 'utf-8');
    return [{ ruleId: RULE_ID, filePath: pkgPath, applied: true, diff: `Updated all @middy/* to ${targetVersion}` }];
  },

  explain(): string {
    return [
      `${RULE_ID}: All @middy/* packages must use the same major version.`,
      '',
      `Default required major: ${DEFAULT_MIDDY_MAJOR} (exact pin example: ${DEFAULT_MIDDY_MAJOR}.0.0)`,
      '',
      'Mixed example that triggers violation:',
      '  "@middy/core": "6.1.0"',
      '  "@middy/validator": "5.4.0"  ← wrong major',
      '',
      'Override via genesis.config.yml:',
      '  rules:',
      '    INFRA-009:',
      '      middyMajor: 5',
    ].join('\n');
  },
};
