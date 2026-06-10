import { Component, SampleFile } from 'projen';
import type { NodeProject } from 'projen/lib/javascript/index.js';

/**
 * Scaffolds the setup and operational scripts.
 * Satisfies: SETUP-001 (setup.cjs), SETUP-002 (auth-azure.sh, check-docs.cjs, verify-setup.cjs).
 */
export class SetupScriptsComponent extends Component {
  constructor(project: NodeProject) {
    super(project);

    new SampleFile(project, 'scripts/setup.cjs', {
      contents: [
        '#!/usr/bin/env node',
        "'use strict';",
        'const { execSync } = require("child_process");',
        '',
        'console.log("Setting up project...");',
        'execSync("pnpm install", { stdio: "inherit" });',
        'console.log("\\nSetup complete. Run \\"pnpm build\\" to compile.");',
      ].join('\n'),
    });

    new SampleFile(project, 'scripts/auth-azure.sh', {
      contents: [
        '#!/usr/bin/env bash',
        'set -euo pipefail',
        '',
        '# Authenticate with Azure DevOps artifact feed',
        'echo "Authenticating with Azure DevOps..."',
        'npx vsts-npm-auth -config .npmrc',
        'echo "Authentication complete."',
      ].join('\n'),
    });

    new SampleFile(project, 'scripts/check-docs.cjs', {
      contents: [
        '#!/usr/bin/env node',
        "'use strict';",
        'const { existsSync } = require("fs");',
        '',
        'const required = ["docs/openapi.yaml", "DEV_SETUP.md", "README.md"];',
        'const missing = required.filter((f) => !existsSync(f));',
        'if (missing.length > 0) {',
        '  console.error("Missing documentation files:", missing.join(", "));',
        '  process.exit(1);',
        '}',
        'console.log("Documentation check passed.");',
      ].join('\n'),
    });

    new SampleFile(project, 'scripts/verify-setup.cjs', {
      contents: [
        '#!/usr/bin/env node',
        "'use strict';",
        'const { execSync } = require("child_process");',
        '',
        'try {',
        '  execSync("node --version", { stdio: "pipe" });',
        '  execSync("pnpm --version", { stdio: "pipe" });',
        '  console.log("Setup verified: node and pnpm are available.");',
        '} catch (e) {',
        '  console.error("Setup verification failed:", e.message);',
        '  process.exit(1);',
        '}',
      ].join('\n'),
    });
  }
}
