import { existsSync } from 'fs';
import { join } from 'path';
import type { Rule, RuleContext, ResolvedRuleConfig, Violation, FixResult } from '@genesis/engine';
import { violation } from '../architecture/helpers.js';

const RULE_ID = 'SETUP-001';
const SETUP_FILES = ['scripts/setup.cjs', 'scripts/setup.sh'];

export const SETUP001: Rule = {
  metadata: {
    id: RULE_ID,
    name: 'Pick-up-and-run setup script present',
    category: 'setup',
    severity: 'error',
    description: 'scripts/setup.cjs or scripts/setup.sh must be present.',
    rationale: 'A single setup entry point lets any developer clone the repo and run it with zero tribal knowledge. Without this, onboarding time grows linearly with repo complexity.',
    autoFixAvailable: true,
    appliesTo: ['service', 'production-service'],
    tags: ['setup', 'scripts', 'developer-experience'],
    standardsSection: 'Rule 32',
    sinceVersion: '1.0',
  },
  configSchema: { type: 'object', properties: {}, additionalProperties: false },
  defaultConfig: {},

  async validate(context: RuleContext, _config: ResolvedRuleConfig): Promise<Violation[]> {
    const hasAny = SETUP_FILES.some((f) => existsSync(join(context.projectRoot, f)));
    if (hasAny) return [];
    return [violation(RULE_ID, 'error', join(context.projectRoot, 'scripts/setup.cjs'),
      'Neither scripts/setup.cjs nor scripts/setup.sh found.',
      'Create scripts/setup.cjs that installs dependencies, configures environment, and verifies prerequisites.',
      { autoFixAvailable: true })];
  },

  async fix(context: RuleContext, _config: ResolvedRuleConfig): Promise<FixResult[]> {
    const { mkdir, writeFile } = await import('fs/promises');
    const scriptsDir = join(context.projectRoot, 'scripts');
    await mkdir(scriptsDir, { recursive: true });
    const setupPath = join(scriptsDir, 'setup.cjs');
    if (existsSync(setupPath)) return [];
    const content = `#!/usr/bin/env node
'use strict';
const { execSync } = require('child_process');

console.log('Setting up project...');
execSync('pnpm install', { stdio: 'inherit' });
console.log('Setup complete. Run: pnpm build');
`;
    await writeFile(setupPath, content, 'utf-8');
    return [{ ruleId: RULE_ID, filePath: setupPath, applied: true, diff: 'Created scripts/setup.cjs stub' }];
  },

  explain(): string {
    return [
      `${RULE_ID}: A setup script must be present so any developer can onboard in one command.`,
      '',
      'Accepted files: scripts/setup.cjs OR scripts/setup.sh',
      '',
      'The setup script should:',
      '  1. Install dependencies (pnpm install)',
      '  2. Configure local environment (.env from .env.example)',
      '  3. Verify prerequisites (node version, aws cli, etc.)',
    ].join('\n');
  },
};
