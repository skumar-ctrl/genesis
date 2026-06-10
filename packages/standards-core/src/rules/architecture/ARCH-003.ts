import { join } from 'path';
import type { Rule, RuleContext, ResolvedRuleConfig, Violation } from '@genesis/engine';
import { findTsFiles, openSourceFile, violation } from './helpers.js';

const RULE_ID = 'ARCH-003';

export const ARCH003: Rule = {
  metadata: {
    id: RULE_ID,
    name: 'Business logic layer has no AWS SDK imports',
    category: 'architecture',
    severity: 'warning',
    description:
      'Files in src/lib/ and src/core/ must not import from @aws-sdk/* — AWS coupling belongs in adapter layers.',
    rationale:
      'Keeping business logic free of AWS SDK imports enables unit testing without mocking AWS and enforces the hexagonal architecture pattern.',
    autoFixAvailable: false,
    appliesTo: ['service', 'production-service'],
    tags: ['architecture', 'aws-sdk', 'hexagonal'],
    standardsSection: 'ARCH Rule 1',
    sinceVersion: '1.0',
  },
  configSchema: { type: 'object', properties: {}, additionalProperties: false },
  defaultConfig: {},

  async validate(context: RuleContext, _config: ResolvedRuleConfig): Promise<Violation[]> {
    const violations: Violation[] = [];
    const dirs = [
      join(context.projectRoot, 'src', 'lib'),
      join(context.projectRoot, 'src', 'core'),
    ];

    for (const dir of dirs) {
      const files = await findTsFiles(dir);
      for (const filePath of files) {
        const sf = openSourceFile(filePath);
        if (!sf) continue;

        const awsSdkImports = sf
          .getImportDeclarations()
          .filter((d) => d.getModuleSpecifierValue().startsWith('@aws-sdk/'));

        for (const imp of awsSdkImports) {
          violations.push(
            violation(
              RULE_ID,
              'warning',
              filePath,
              `Business logic file imports from AWS SDK: "${imp.getModuleSpecifierValue()}".`,
              'Move AWS SDK usage to an adapter/infrastructure layer (e.g. src/adapters/ or src/infrastructure/).',
              { line: imp.getStartLineNumber() },
            ),
          );
        }
      }
    }

    return violations;
  },

  explain(): string {
    return [
      `${RULE_ID}: Business logic must not import from @aws-sdk/*.`,
      '',
      'Files in src/lib/ and src/core/ represent the pure domain/business logic layer.',
      'They must not depend on AWS services directly. Use adapter patterns:',
      '  - Define interfaces in src/lib/ (e.g. StoragePort)',
      '  - Implement adapters in src/adapters/ using @aws-sdk/*',
      '  - Inject adapters at the handler level',
    ].join('\n');
  },
};
