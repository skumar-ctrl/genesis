import { join } from 'path';
import { existsSync } from 'fs';
import { readFile } from 'fs/promises';
import type { Rule, RuleContext, ResolvedRuleConfig, Violation, FixResult } from '@genesis/engine';
import { readJson, violation } from '../architecture/helpers.js';

const RULE_ID = 'SEC-001';

const REQUIRED_SCRIPTS = ['audit', 'audit:fix', 'audit:ci'];
const PIPELINE_CANDIDATES = ['azure-pipelines.yml', 'azure-pipelines.yaml'];

type PackageJson = {
  scripts?: Record<string, string>;
  [key: string]: unknown;
};

async function findAuditContinueOnErrorPipeline(projectRoot: string): Promise<string | null> {
  const pattern = /(?:npm\s+audit|npm\s+run\s+audit(?::ci)?)[\s\S]{0,300}?continueOnError:\s*true/i;
  for (const pipelineFileName of PIPELINE_CANDIDATES) {
    const pipelinePath = join(projectRoot, pipelineFileName);
    if (!existsSync(pipelinePath)) continue;
    try {
      const content = await readFile(pipelinePath, 'utf-8');
      if (pattern.test(content)) {
        return pipelinePath;
      }
    } catch {
      // Skip unreadable pipeline files and continue searching.
    }
  }

  return null;
}

export const SEC001: Rule = {
  metadata: {
    id: RULE_ID,
    name: 'Security audit scripts present',
    category: 'security',
    severity: 'error',
    description: 'package.json must declare audit, audit:fix, and audit:ci scripts.',
    rationale: 'Audit scripts enable vulnerability scanning in development (audit), automated remediation (audit:fix), and CI gating (audit:ci). Without them, known vulnerabilities accumulate silently.',
    autoFixAvailable: true,
    appliesTo: ['service', 'production-service'],
    tags: ['security', 'audit', 'npm'],
    standardsSection: 'Rule 36',
    sinceVersion: '1.0',
  },
  configSchema: { type: 'object', properties: {}, additionalProperties: false },
  defaultConfig: {},

  async validate(context: RuleContext, _config: ResolvedRuleConfig): Promise<Violation[]> {
    const pkgPath = join(context.projectRoot, 'package.json');
    const pkg = await readJson<PackageJson>(pkgPath);
    if (!pkg) return [violation(RULE_ID, 'error', pkgPath, 'package.json not found.', 'Create package.json with audit scripts.', { autoFixAvailable: true })];

    const scripts = pkg.scripts ?? {};
    const violations: Violation[] = [];

    for (const script of REQUIRED_SCRIPTS) {
      if (!scripts[script]) {
        violations.push(
          violation(
            RULE_ID, 'error', pkgPath,
            `package.json is missing required security script: "${script}".`,
            `Add "${script}" to the scripts section of package.json.`,
            { autoFixAvailable: true },
          ),
        );
      }
    }

    const violatingPipelinePath = await findAuditContinueOnErrorPipeline(context.projectRoot);
    if (violatingPipelinePath) {
      violations.push(
        violation(
          RULE_ID, 'error', violatingPipelinePath,
          'Pipeline audit step is configured with continueOnError: true, which disables Rule-36 audit gating.',
          'Set continueOnError: false (or remove it) for the audit step so high/critical vulnerabilities fail CI.',
        ),
      );
    }
    return violations;
  },

  async fix(context: RuleContext, _config: ResolvedRuleConfig): Promise<FixResult[]> {
    const pkgPath = join(context.projectRoot, 'package.json');
    const pkg = await readJson<PackageJson>(pkgPath);
    if (!pkg) return [{ ruleId: RULE_ID, filePath: pkgPath, applied: false, error: 'package.json not found' }];

    const { writeFile } = await import('fs/promises');
    const defaultScripts: Record<string, string> = {
      audit: 'npm audit',
      'audit:fix': 'npm audit fix',
      'audit:ci': 'npm audit --audit-level=high',
    };

    const scripts = { ...(pkg.scripts ?? {}) };
    const added: string[] = [];

    for (const script of REQUIRED_SCRIPTS) {
      if (!scripts[script]) {
        scripts[script] = defaultScripts[script]!;
        added.push(script);
      }
    }

    if (added.length === 0) return [];
    const updated = { ...pkg, scripts };
    await writeFile(pkgPath, JSON.stringify(updated, null, 2) + '\n', 'utf-8');
    return [{ ruleId: RULE_ID, filePath: pkgPath, applied: true, diff: `Added scripts: ${added.join(', ')}` }];
  },

  explain(): string {
    return [
      `${RULE_ID}: Security audit scripts required in package.json.`,
      '',
      'Required scripts:',
      '  "audit":    "npm audit"',
      '  "audit:fix": "npm audit fix"',
      '  "audit:ci": "npm audit --audit-level=high"',
      '',
      'The audit:ci script must be called in the CI pipeline before deployment.',
      'Any audit step configured with continueOnError: true is non-compliant.',
    ].join('\n');
  },
};
