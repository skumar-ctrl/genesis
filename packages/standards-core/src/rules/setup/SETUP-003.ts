import { existsSync } from 'fs';
import { join } from 'path';
import type { Rule, RuleContext, ResolvedRuleConfig, Violation, FixResult } from '@genesis/engine';
import { violation } from '../architecture/helpers.js';

const RULE_ID = 'SETUP-003';
const REQUIRED_FILES = ['DEV_SETUP.md', '.env.example', '.npmrc.example'];

export const SETUP003: Rule = {
  metadata: {
    id: RULE_ID,
    name: 'Developer documentation files present',
    category: 'setup',
    severity: 'error',
    description: 'DEV_SETUP.md, .env.example, and .npmrc.example must be present at project root.',
    rationale: 'These files are the documentation contract for onboarding. DEV_SETUP.md explains prerequisites and workflow. .env.example ensures no developer accidentally commits real secrets. .npmrc.example configures the Azure DevOps npm feed.',
    autoFixAvailable: true,
    appliesTo: ['service', 'production-service'],
    tags: ['setup', 'documentation', 'developer-experience'],
    standardsSection: 'Rule 32',
    sinceVersion: '1.0',
  },
  configSchema: { type: 'object', properties: {}, additionalProperties: false },
  defaultConfig: {},

  async validate(context: RuleContext, _config: ResolvedRuleConfig): Promise<Violation[]> {
    return REQUIRED_FILES
      .filter((f) => !existsSync(join(context.projectRoot, f)))
      .map((f) => violation(RULE_ID, 'error', join(context.projectRoot, f),
        `Required file "${f}" is missing from project root.`,
        `Create ${f} — see the Genesis standards for expected content.`,
        { autoFixAvailable: true }));
  },

  async fix(context: RuleContext, _config: ResolvedRuleConfig): Promise<FixResult[]> {
    const { writeFile } = await import('fs/promises');
    const results: FixResult[] = [];

    const stubs: Record<string, string> = {
      'DEV_SETUP.md': `# Developer Setup

## Prerequisites
- Node.js >= 20
- pnpm >= 9
- AWS CLI v2
- Azure CLI

## Getting Started

\`\`\`bash
node scripts/setup.cjs
\`\`\`

## Environment Variables
Copy \`.env.example\` to \`.env\` and fill in values.

## RTO / RPO
- RTO: 1 hour
- RPO: 15 minutes
`,
      '.env.example': `# Copy this file to .env and fill in values
# Do NOT commit .env to source control

NODE_ENV=development
AWS_REGION=eu-west-1
LOG_LEVEL=info
`,
      '.npmrc.example': `# Copy to .npmrc and replace <TOKEN> with your Azure DevOps PAT
# @its:registry=https://pkgs.dev.azure.com/your-org/_packaging/your-feed/npm/registry/
# //pkgs.dev.azure.com/your-org/_packaging/your-feed/npm/registry/:_authToken=<TOKEN>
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
      `${RULE_ID}: Developer documentation files must be present.`,
      '',
      'Required files:',
      '  DEV_SETUP.md     — setup instructions, RTO/RPO, prerequisites',
      '  .env.example     — environment variable template (no real secrets)',
      '  .npmrc.example   — Azure DevOps feed configuration template',
    ].join('\n');
  },
};
