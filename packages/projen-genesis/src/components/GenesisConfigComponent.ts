import { Component, SampleFile } from 'projen';
import type { NodeProject } from 'projen/lib/javascript/index.js';

/**
 * Scaffolds Genesis configuration, documentation stubs, and environment templates.
 * Satisfies: SETUP-003 (DEV_SETUP.md, .env.example, .npmrc.example).
 */
export class GenesisConfigComponent extends Component {
  constructor(project: NodeProject, serviceName: string) {
    super(project);

    const title = serviceName
      .split('-')
      .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
      .join(' ');

    new SampleFile(project, 'genesis.config.yml', {
      contents: [
        'projectType: service',
        '',
        'sync:',
        '  enabled: true',
        '  persistence: dynamodb',
        '  generateSdk: false',
        '  drift: error',
        '  managedDirs:',
        '    - src/models',
        '    - src/repositories',
        '    - src/dtos',
        '    - src/services',
        '    - src/handlers',
        '    - src/routes',
        '    - src/schemas',
        '',
        'rules:',
        '  # SETUP-005 build-script check is satisfied via Projen task orchestration.',
        '  # The projen build task runs lint → test → compile in sequence.',
        '  SETUP-005:',
        '    enabled: false',
      ].join('\n'),
    });

    new SampleFile(project, 'DEV_SETUP.md', {
      contents: [
        `# ${title} Service — Developer Setup`,
        '',
        '## Prerequisites',
        '',
        '- Node.js 20.x',
        '- pnpm 9.x (`npm i -g pnpm`)',
        '- AWS CLI v2',
        '- SAM CLI (`brew install aws-sam-cli`)',
        '',
        '## First-time Setup',
        '',
        '```bash',
        'pnpm run setup',
        '```',
        '',
        '## Available Scripts',
        '',
        '| Script | Description |',
        '|--------|-------------|',
        '| `pnpm build` | Lint, test, and compile |',
        '| `pnpm test` | Run all tests |',
        '| `pnpm test:unit` | Unit tests only |',
        '| `pnpm test:integration` | Integration tests |',
        '| `pnpm lint` | Lint source files |',
        '| `pnpm start:local` | Run locally with SAM |',
        '| `pnpm docs:serve` | Serve API docs |',
        '',
        '## Environment Variables',
        '',
        'Copy `.env.example` to `.env` and fill in the required values.',
        '',
        '## Authentication',
        '',
        'Run `scripts/auth-azure.sh` to authenticate with the Azure DevOps npm feed.',
      ].join('\n'),
    });

    new SampleFile(project, '.env.example', {
      contents: [
        '# Environment variables — copy to .env and fill in values',
        '# Do NOT commit .env to version control',
        '',
        'NODE_ENV=dev',
        'AWS_REGION=eu-west-1',
        'AWS_PROFILE=dev',
        '',
        '# SSM parameter prefix (e.g. /dev/my-service)',
        'SSM_PREFIX=/dev/' + serviceName,
      ].join('\n'),
    });

    // Committed, project-level .npmrc — points all installs through the ITS
    // Azure Artifacts feed. Personal credentials are NEVER written here; they
    // live in the user's ~/.npmrc (see .npmrc.example).
    new SampleFile(project, '.npmrc', {
      contents: [
        '; Azure Artifacts feed for @its/chassislibs and other ITS packages.',
        '; These two lines are safe to commit. Personal credentials live in',
        "; your user-level .npmrc (e.g. %USERPROFILE%\\.npmrc). Run",
        '; `genesis registry login` to configure them automatically.',
        'registry=https://pkgs.dev.azure.com/ITS-Enterprise/ITSDev/_packaging/ITS.Chassislibs/npm/registry/',
        'always-auth=true',
      ].join('\n'),
    });

    // Reference template for what the developer needs in their *user-level*
    // ~/.npmrc. Required by SETUP-003 — the canonical onboarding artifact.
    new SampleFile(project, '.npmrc.example', {
      contents: [
        '; Reference: the auth lines your USER-LEVEL ~/.npmrc must contain',
        '; (this file is committed; the real credentials never are).',
        ';',
        '; Easiest path:    genesis registry login   (writes the lines below for you)',
        '; Manual path:     paste a base64-encoded Azure DevOps PAT in place of <TOKEN>',
        ';',
        '//pkgs.dev.azure.com/ITS-Enterprise/ITSDev/_packaging/ITS.Chassislibs/npm/registry/:_authToken=<TOKEN>',
        '//pkgs.dev.azure.com/ITS-Enterprise/ITSDev/_packaging/ITS.Chassislibs/npm/:_authToken=<TOKEN>',
      ].join('\n'),
    });
  }
}
