import { join } from 'path';
import type { Rule, RuleContext, ResolvedRuleConfig, Violation, FixResult } from '@genesis/engine';
import { readJson, violation } from '../architecture/helpers.js';

const RULE_ID = 'INFRA-008';
const DEFAULT_SCOPE = '@its';

type PackageJson = { name?: string; [key: string]: unknown };

export const INFRA008: Rule = {
  metadata: {
    id: RULE_ID,
    name: 'Package name is scoped',
    category: 'infrastructure',
    severity: 'error',
    description: 'package.json name must be scoped to the organisation namespace (default @its).',
    rationale: 'Scoped package names prevent accidental publishing to the public npm registry, disambiguate internal packages in Azure DevOps feeds, and enable wildcard IAM policies.',
    autoFixAvailable: true,
    appliesTo: ['service', 'production-service'],
    tags: ['npm', 'package', 'scope', 'infrastructure'],
    standardsSection: 'Rule 26',
    sinceVersion: '1.0',
  },
  configSchema: {
    type: 'object',
    properties: {
      packageScope: { type: 'string', description: 'npm scope prefix that all package names must start with, e.g. @its.' },
    },
    additionalProperties: false,
  },
  defaultConfig: { packageScope: DEFAULT_SCOPE },

  async validate(context: RuleContext, config: ResolvedRuleConfig): Promise<Violation[]> {
    const scope = (config.config['packageScope'] as string | undefined) ?? DEFAULT_SCOPE;
    const pkgPath = join(context.projectRoot, 'package.json');
    const pkg = await readJson<PackageJson>(pkgPath);
    if (!pkg) return [violation(RULE_ID, 'error', pkgPath, 'package.json not found.', 'Create package.json with a scoped name.', { autoFixAvailable: true })];

    const name = pkg.name ?? '';
    if (name.startsWith(`${scope}/`)) return [];

    return [
      violation(
        RULE_ID, 'error', pkgPath,
        `Package name "${name}" is not scoped to "${scope}". Expected: "${scope}/{service-name}".`,
        `Rename the package to "${scope}/{service-name}" in package.json.`,
        { autoFixAvailable: true },
      ),
    ];
  },

  async fix(context: RuleContext, config: ResolvedRuleConfig): Promise<FixResult[]> {
    const scope = (config.config['packageScope'] as string | undefined) ?? DEFAULT_SCOPE;
    const pkgPath = join(context.projectRoot, 'package.json');
    const pkg = await readJson<PackageJson>(pkgPath);
    if (!pkg) return [{ ruleId: RULE_ID, filePath: pkgPath, applied: false, error: 'package.json not found' }];

    const name = pkg.name ?? 'my-service';
    if (name.startsWith(`${scope}/`)) return [];

    const { writeFile } = await import('fs/promises');
    const baseName = name.startsWith('@') ? name.split('/')[1] ?? name : name;
    const updated = { ...pkg, name: `${scope}/${baseName}` };
    await writeFile(pkgPath, JSON.stringify(updated, null, 2) + '\n', 'utf-8');
    return [{ ruleId: RULE_ID, filePath: pkgPath, applied: true, diff: `- "name": "${name}"\n+ "name": "${scope}/${baseName}"` }];
  },

  explain(): string {
    return [
      `${RULE_ID}: Package name must be scoped to the organisation namespace.`,
      '',
      `Default scope: ${DEFAULT_SCOPE}`,
      `Expected format: ${DEFAULT_SCOPE}/{service-name}`,
      '',
      'Override scope via genesis.config.yml:',
      '  rules:',
      '    INFRA-008:',
      '      packageScope: "@myorg"',
    ].join('\n');
  },
};
