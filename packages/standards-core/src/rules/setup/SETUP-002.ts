import { existsSync } from 'fs';
import { join } from 'path';
import type { Rule, RuleContext, ResolvedRuleConfig, Violation, FixResult } from '@genesis/engine';
import { violation } from '../architecture/helpers.js';

const RULE_ID = 'SETUP-002';
const REQUIRED_SCRIPTS = [
  'scripts/auth-azure.sh',
  'scripts/check-docs.cjs',
  'scripts/verify-setup.cjs',
];

export const SETUP002: Rule = {
  metadata: {
    id: RULE_ID,
    name: 'Required developer scripts present',
    category: 'setup',
    severity: 'error',
    description: 'scripts/auth-azure.sh, scripts/check-docs.cjs, and scripts/verify-setup.cjs must be present.',
    rationale: 'These scripts standardise Azure authentication, documentation validation, and environment verification across teams. Their absence means each developer rediscovers and reinvents the same setup steps.',
    autoFixAvailable: true,
    appliesTo: ['service', 'production-service'],
    tags: ['setup', 'scripts', 'developer-experience', 'azure'],
    standardsSection: 'Rule 32',
    sinceVersion: '1.0',
  },
  configSchema: { type: 'object', properties: {}, additionalProperties: false },
  defaultConfig: {},

  async validate(context: RuleContext, _config: ResolvedRuleConfig): Promise<Violation[]> {
    return REQUIRED_SCRIPTS
      .filter((f) => !existsSync(join(context.projectRoot, f)))
      .map((f) => violation(RULE_ID, 'error', join(context.projectRoot, f),
        `Required developer script "${f}" is missing.`,
        `Create ${f} — see DEV_SETUP.md for expected content.`,
        { autoFixAvailable: true }));
  },

  async fix(context: RuleContext, _config: ResolvedRuleConfig): Promise<FixResult[]> {
    const { mkdir, writeFile } = await import('fs/promises');
    const results: FixResult[] = [];
    await mkdir(join(context.projectRoot, 'scripts'), { recursive: true });

    const stubs: Record<string, string> = {
      'scripts/auth-azure.sh': `#!/usr/bin/env bash
set -euo pipefail
echo "Authenticating with Azure..."
az login --use-device-code
az account set --subscription "\${AZURE_SUBSCRIPTION_ID:-}"
echo "Azure authentication complete."
`,
      'scripts/check-docs.cjs': `#!/usr/bin/env node
'use strict';
const { existsSync } = require('fs');
const required = ['docs/openapi.yaml', 'DEV_SETUP.md'];
const missing = required.filter((f) => !existsSync(f));
if (missing.length) { console.error('Missing docs:', missing); process.exit(1); }
console.log('Documentation check passed.');
`,
      'scripts/verify-setup.cjs': `#!/usr/bin/env node
'use strict';
const { execSync } = require('child_process');
try {
  execSync('node --version', { stdio: 'pipe' });
  execSync('pnpm --version', { stdio: 'pipe' });
  console.log('Setup verification passed.');
} catch (e) {
  console.error('Setup verification failed:', e.message);
  process.exit(1);
}
`,
    };

    for (const [rel, content] of Object.entries(stubs)) {
      const fullPath = join(context.projectRoot, rel);
      if (!existsSync(fullPath)) {
        await writeFile(fullPath, content, 'utf-8');
        results.push({ ruleId: RULE_ID, filePath: fullPath, applied: true, diff: `Created ${rel} stub` });
      }
    }
    return results;
  },

  explain(): string {
    return [
      `${RULE_ID}: Required developer scripts must be present.`,
      '',
      'Required:',
      '  scripts/auth-azure.sh     — Azure CLI login helper',
      '  scripts/check-docs.cjs    — validates openapi.yaml and docs exist',
      '  scripts/verify-setup.cjs  — checks node, pnpm, AWS CLI versions',
    ].join('\n');
  },
};
