import { writeFileForce } from '@genesis/engine';
import { join } from 'path';
import type { Rule, RuleContext, ResolvedRuleConfig, Violation, FixResult } from '@genesis/engine';
import { readJson, violation } from './helpers.js';

const RULE_ID = 'ARCH-001';

/** Packages that chassislibs consumers must declare because file: links skip transitive deps. */
const REQUIRED_DEPS = [
  '@its/chassislibs',
  '@middy/core',
  '@middy/http-router',
  '@middy/http-json-body-parser',
];
const REQUIRED_XRAY_DEPS = ['aws-xray-sdk-core', 'aws-xray-sdk'];

type PackageJson = {
  dependencies?: Record<string, string>;
  devDependencies?: Record<string, string>;
};

function allDeps(pkg: PackageJson): Set<string> {
  return new Set([
    ...Object.keys(pkg.dependencies ?? {}),
    ...Object.keys(pkg.devDependencies ?? {}),
  ]);
}

export const ARCH001: Rule = {
  metadata: {
    id: RULE_ID,
    name: 'ChassisLibs and required transitive dependencies declared',
    category: 'architecture',
    severity: 'error',
    description:
      'package.json must declare @its/chassislibs and required ChassisLibs runtime dependencies.',
    rationale:
      'ChassisLibs routing and middleware rely on explicit Middy and tracing runtime packages, especially when consuming local file: links.',
    autoFixAvailable: true,
    appliesTo: ['service', 'production-service'],
    tags: ['chassis', 'dependencies'],
    standardsSection: 'ARCH Rule 0',
    sinceVersion: '1.0',
  },
  configSchema: { type: 'object', properties: {}, additionalProperties: false },
  defaultConfig: {},

  async validate(context: RuleContext, _config: ResolvedRuleConfig): Promise<Violation[]> {
    const pkgPath = join(context.projectRoot, 'package.json');
    const pkg = await readJson<PackageJson>(pkgPath);
    if (!pkg) {
      return [violation(RULE_ID, 'error', pkgPath, 'package.json not found.', 'Create a package.json.')];
    }

    const declared = allDeps(pkg);
    const violations: Violation[] = [];

    for (const dep of REQUIRED_DEPS) {
      if (!declared.has(dep)) {
        violations.push(
          violation(
            RULE_ID,
            'error',
            pkgPath,
            `Missing required dependency: "${dep}".`,
            `Add "${dep}" to dependencies in package.json.`,
            { autoFixAvailable: true },
          ),
        );
      }
    }
    if (!REQUIRED_XRAY_DEPS.some((dep) => declared.has(dep))) {
      violations.push(
        violation(
          RULE_ID,
          'error',
          pkgPath,
          `Missing required tracing dependency: declare one of ${REQUIRED_XRAY_DEPS.map((dep) => `"${dep}"`).join(' or ')}.`,
          'Add "aws-xray-sdk-core" to dependencies in package.json.',
          { autoFixAvailable: true },
        ),
      );
    }

    return violations;
  },

  async fix(context: RuleContext, _config: ResolvedRuleConfig): Promise<FixResult[]> {
    const pkgPath = join(context.projectRoot, 'package.json');
    const pkg = await readJson<PackageJson>(pkgPath);
    if (!pkg) return [{ ruleId: RULE_ID, filePath: pkgPath, applied: false, error: 'package.json not found' }];

    const declared = allDeps(pkg);
    const missing = REQUIRED_DEPS.filter((d) => !declared.has(d));
    const missingXray = !REQUIRED_XRAY_DEPS.some((dep) => declared.has(dep));
    if (missing.length === 0 && !missingXray) return [];

    const updated: PackageJson = {
      ...pkg,
      dependencies: { ...(pkg.dependencies ?? {}) },
    };
    for (const dep of missing) {
      (updated.dependencies as Record<string, string>)[dep] = 'TODO: pin version';
    }
    if (missingXray) {
      (updated.dependencies as Record<string, string>)['aws-xray-sdk-core'] = 'TODO: pin version';
    }

    await writeFileForce(pkgPath, JSON.stringify(updated, null, 2) + '\n', 'utf-8');
    const applied = [...missing];
    if (missingXray) {
      applied.push('aws-xray-sdk-core');
    }
    return applied.map((dep) => ({
      ruleId: RULE_ID,
      filePath: pkgPath,
      applied: true,
      diff: `+ "${dep}": "TODO: pin version"`,
    }));
  },

  explain(): string {
    return [
      `${RULE_ID}: ChassisLibs and required transitive dependencies.`,
      '',
      'Every @its service must declare @its/chassislibs and its required transitive',
      'dependencies explicitly in package.json. When using file: protocol links,',
      'transitive dependencies are not automatically installed.',
      '',
      `Required: ${REQUIRED_DEPS.join(', ')}`,
      `Tracing dependency: one of ${REQUIRED_XRAY_DEPS.join(' or ')}`,
    ].join('\n');
  },
};
