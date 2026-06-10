import { typescript, javascript } from 'projen';

const root = new typescript.TypeScriptProject({
  name: 'genesis',
  defaultReleaseBranch: 'main',
  packageManager: javascript.NodePackageManager.PNPM,
  projenrcTs: true,
  description: 'Genesis — TypeScript Standards Platform (monorepo root)',
  devDeps: ['projen'],
  gitignore: ['.genesis/', 'dist/', '*.js.map', '*.d.ts.map'],
});

root.synth();
