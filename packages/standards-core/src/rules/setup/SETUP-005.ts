import { join } from 'path';
import type { Rule, RuleContext, ResolvedRuleConfig, Violation } from '@genesis/engine';
import { readJson, violation } from '../architecture/helpers.js';

const RULE_ID = 'SETUP-005';

type PackageJson = { scripts?: Record<string, string>; [key: string]: unknown };

export const SETUP005: Rule = {
  metadata: {
    id: RULE_ID,
    name: 'Build script includes lint and test before compile',
    category: 'setup',
    severity: 'error',
    description: 'The build script must invoke lint and test before the compile step.',
    rationale: 'Running lint and test in the build script enforces the build failure policy: a service cannot be packaged if it has lint errors or failing tests. Separating lint/test from build enables skipping checks in dev, which defeats the policy.',
    autoFixAvailable: false,
    appliesTo: ['service', 'production-service'],
    tags: ['setup', 'build', 'lint', 'test'],
    standardsSection: 'Rule 34',
    sinceVersion: '1.0',
  },
  configSchema: { type: 'object', properties: {}, additionalProperties: false },
  defaultConfig: {},

  async validate(context: RuleContext, _config: ResolvedRuleConfig): Promise<Violation[]> {
    const pkgPath = join(context.projectRoot, 'package.json');
    const pkg = await readJson<PackageJson>(pkgPath);
    if (!pkg) return [];

    const buildScript = pkg.scripts?.['build'] ?? '';
    if (!buildScript) {
      return [violation(RULE_ID, 'error', pkgPath,
        'No "build" script found in package.json.',
        'Add a build script that runs lint and test before compiling: "pnpm lint && pnpm test && tsc --build".')];
    }

    const hasLint = /lint/.test(buildScript);
    const hasTest = /test/.test(buildScript);

    if (hasLint && hasTest) return [];

    const missing = [!hasLint && 'lint', !hasTest && 'test'].filter(Boolean).join(' and ');
    return [violation(RULE_ID, 'error', pkgPath,
      `Build script does not include ${missing}: "${buildScript}".`,
      `Update build script to run ${missing} before compilation, e.g. "pnpm lint && pnpm test && tsc --build".`)];
  },

  explain(): string {
    return [
      `${RULE_ID}: The build script must run lint and test before compiling.`,
      '',
      'Required: both "lint" and "test" must appear in the build script.',
      '',
      'Correct example:',
      '  "build": "pnpm lint && pnpm test && tsc --build"',
      '',
      'Incorrect:',
      '  "build": "tsc --build"          ← missing lint + test',
      '  "build": "pnpm lint && tsc"      ← missing test',
    ].join('\n');
  },
};
