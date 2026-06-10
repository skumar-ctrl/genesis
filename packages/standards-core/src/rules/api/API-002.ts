import { writeFileForce } from '@genesis/engine';
import { join } from 'path';
import type { Rule, RuleContext, ResolvedRuleConfig, Violation, FixResult } from '@genesis/engine';
import { readJson, violation } from '../architecture/helpers.js';

const RULE_ID = 'API-002';
const REQUIRED_SCRIPTS = ['docs:validate', 'docs:serve', 'docs:bundle'];

type PackageJson = { scripts?: Record<string, string> };

export const API002: Rule = {
  metadata: {
    id: RULE_ID,
    name: 'docs:validate, docs:serve, and docs:bundle scripts present',
    category: 'api',
    severity: 'error',
    description: 'package.json must include docs:validate, docs:serve, and docs:bundle npm scripts.',
    rationale: 'Standardised scripts ensure every developer can validate and preview the OpenAPI spec without reading setup docs.',
    autoFixAvailable: true,
    appliesTo: ['service', 'production-service'],
    tags: ['openapi', 'documentation', 'scripts'],
    standardsSection: 'API Rule 15',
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
    const scripts = pkg.scripts ?? {};
    return REQUIRED_SCRIPTS.filter((s) => !scripts[s]).map((s) =>
      violation(
        RULE_ID, 'error', pkgPath,
        `Missing npm script: "${s}".`,
        `Add "${s}" to scripts in package.json.`,
        { autoFixAvailable: true },
      ),
    );
  },

  async fix(context: RuleContext, _config: ResolvedRuleConfig): Promise<FixResult[]> {
    const pkgPath = join(context.projectRoot, 'package.json');
    const pkg = await readJson<PackageJson>(pkgPath);
    if (!pkg) return [{ ruleId: RULE_ID, filePath: pkgPath, applied: false, error: 'package.json not found' }];
    const scripts = { ...(pkg.scripts ?? {}) };
    const defaults: Record<string, string> = {
      'docs:validate': 'npx @redocly/cli lint docs/openapi.yaml',
      'docs:serve': 'npx @redocly/cli preview-docs docs/openapi.yaml',
      'docs:bundle': 'npx @redocly/cli bundle docs/openapi.yaml -o docs/openapi.bundle.yaml',
    };
    let changed = false;
    for (const s of REQUIRED_SCRIPTS) {
      if (!scripts[s]) {
        scripts[s] = defaults[s]!;
        changed = true;
      }
    }
    if (!changed) return [];
    await writeFileForce(pkgPath, JSON.stringify({ ...pkg, scripts }, null, 2) + '\n', 'utf-8');
    return REQUIRED_SCRIPTS.map((s) => ({ ruleId: RULE_ID, filePath: pkgPath, applied: true, diff: `+ "${s}": "${defaults[s]}"` }));
  },

  explain(): string {
    return [
      `${RULE_ID}: docs:validate, docs:serve, and docs:bundle scripts required.`,
      '',
      'package.json must declare "docs:validate", "docs:serve", and "docs:bundle" npm scripts.',
      'These let any developer validate the OpenAPI spec and preview it locally',
      'without reading the DEV_SETUP.md.',
      '',
      'Auto-fix: adds all required docs scripts using redocly/cli defaults.',
    ].join('\n');
  },
};
