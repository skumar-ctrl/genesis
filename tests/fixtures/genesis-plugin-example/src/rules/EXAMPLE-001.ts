import type { Rule, RuleContext, ResolvedRuleConfig, Violation } from '@genesis/engine';

export const EXAMPLE001: Rule = {
  metadata: {
    id: 'EXAMPLE-001',
    name: 'Require project README',
    category: 'setup',
    severity: 'warning',
    description: 'Projects should include a README.md file at the root.',
    rationale: 'README files make plugin behavior discoverable and easier to onboard.',
    autoFixAvailable: false,
    appliesTo: ['library', 'service', 'production-service'],
    tags: ['example', 'setup'],
    standardsSection: 'Example',
    sinceVersion: '1.0',
  },
  configSchema: {
    type: 'object',
    properties: {
      requireReadme: {
        type: 'boolean',
        description: 'Whether README.md is required.',
        default: true,
      },
    },
    additionalProperties: false,
  },
  defaultConfig: { requireReadme: true },
  async validate(context: RuleContext, resolvedConfig: ResolvedRuleConfig): Promise<Violation[]> {
    const fs = await import('fs/promises');
    const path = await import('path');
    const shouldRequire = (resolvedConfig.config['requireReadme'] as boolean | undefined) ?? true;
    if (!shouldRequire) {
      return [];
    }

    const readmePath = path.join(context.projectRoot, 'README.md');
    try {
      await fs.access(readmePath);
      return [];
    } catch {
      return [
        {
          ruleId: 'EXAMPLE-001',
          severity: 'warning',
          filePath: readmePath,
          message: 'Missing README.md in project root.',
          suggestedFix: 'Add a README.md file describing the service.',
          autoFixAvailable: false,
        },
      ];
    }
  },
  explain(): string {
    return 'EXAMPLE-001 ensures each project has a README.md file.';
  },
};
