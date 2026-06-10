import { readFile } from 'fs/promises';
import { existsSync } from 'fs';
import { join } from 'path';
import type { Rule, RuleContext, ResolvedRuleConfig, Violation } from '@genesis/engine';
import { violation } from '../architecture/helpers.js';

const RULE_ID = 'SEC-003';

export const SEC003: Rule = {
  metadata: {
    id: RULE_ID,
    name: 'npm ci used in pipeline (not npm install)',
    category: 'security',
    severity: 'warning',
    description: 'The CI/CD pipeline must use npm ci or pnpm install --frozen-lockfile, not npm install.',
    rationale: 'npm install can update the lockfile, allowing the CI environment to install different package versions than what developers tested locally. npm ci enforces lockfile fidelity.',
    autoFixAvailable: false,
    appliesTo: ['service', 'production-service'],
    tags: ['security', 'ci', 'npm', 'pipeline'],
    standardsSection: 'Rule 36',
    sinceVersion: '1.0',
  },
  configSchema: { type: 'object', properties: {}, additionalProperties: false },
  defaultConfig: {},

  async validate(context: RuleContext, _config: ResolvedRuleConfig): Promise<Violation[]> {
    const pipelinePath = (context as unknown as { pipelinePath?: string }).pipelinePath;
    if (!pipelinePath) return [];

    const resolvedPath = existsSync(pipelinePath) ? pipelinePath : join(context.projectRoot, pipelinePath);
    if (!existsSync(resolvedPath)) return [];

    const content = await readFile(resolvedPath, 'utf-8');

    // Check for bare `npm install` (not npm install --save, npm install --legacy etc. in CI context)
    // Exclude `npm ci`, `npm install --` flag variants (but flag plain `npm install`)
    const bareNpmInstall = /\bnpm install\b(?!\s+--frozen-lockfile)/.test(content) && !content.includes('npm ci');

    if (bareNpmInstall) {
      return [
        violation(
          RULE_ID, 'warning', resolvedPath,
          'Pipeline uses "npm install" which can mutate the lockfile. Use "npm ci" instead.',
          'Replace "npm install" with "npm ci" in the pipeline YAML to enforce lockfile fidelity.',
        ),
      ];
    }
    return [];
  },

  explain(): string {
    return [
      `${RULE_ID}: Use "npm ci" in CI/CD pipelines — not "npm install".`,
      '',
      'npm install:',
      '  - Can update package-lock.json',
      '  - May install different versions than developers tested',
      '',
      'npm ci:',
      '  - Reads package-lock.json exactly',
      '  - Fails if lock file is out of sync',
      '  - Faster in CI (skips dependency resolution)',
      '',
      'Also accepted: pnpm install --frozen-lockfile',
    ].join('\n');
  },
};
