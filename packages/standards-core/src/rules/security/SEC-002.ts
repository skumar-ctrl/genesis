import { join } from 'path';
import type { Rule, RuleContext, ResolvedRuleConfig, Violation } from '@genesis/engine';
import { readJson, violation } from '../architecture/helpers.js';

const RULE_ID = 'SEC-002';

type PackageJson = {
  dependencies?: Record<string, string>;
};

function isRangeVersion(version: string): boolean {
  return version.startsWith('^') || version.startsWith('~');
}

function matchesAnyPattern(value: string, patterns: string[]): boolean {
  return patterns.some((p) => {
    try {
      return new RegExp(p).test(value);
    } catch {
      return value.includes(p);
    }
  });
}

export const SEC002: Rule = {
  metadata: {
    id: RULE_ID,
    name: 'No ^ or ~ version ranges in production dependencies',
    category: 'security',
    severity: 'error',
    description: 'Production dependencies must use exact version pins. ^ and ~ ranges allow uncontrolled transitive upgrades.',
    rationale: 'Range versions allow a new patch or minor release to introduce a vulnerability that passes CI but hits production. Exact pins ensure reproducible builds and deliberate upgrades.',
    autoFixAvailable: false,
    appliesTo: ['service', 'production-service'],
    tags: ['security', 'dependencies', 'pinning'],
    standardsSection: 'Rule 36',
    sinceVersion: '1.0',
  },
  configSchema: {
    type: 'object',
    properties: {
      allowedPatterns: { type: 'array', description: 'Regex or substring patterns for version strings or package names to exclude from the check.' },
    },
    additionalProperties: false,
  },
  defaultConfig: { allowedPatterns: [] },

  async validate(context: RuleContext, config: ResolvedRuleConfig): Promise<Violation[]> {
    const allowedPatterns = (config.config['allowedPatterns'] as string[] | undefined) ?? [];
    const pkgPath = join(context.projectRoot, 'package.json');
    const pkg = await readJson<PackageJson>(pkgPath);
    if (!pkg) return [];

    const violations: Violation[] = [];
    for (const [name, version] of Object.entries(pkg.dependencies ?? {})) {
      if (!isRangeVersion(version)) continue;
      if (matchesAnyPattern(version, allowedPatterns) || matchesAnyPattern(name, allowedPatterns)) continue;

      violations.push(
        violation(
          RULE_ID, 'error', pkgPath,
          `Production dependency "${name}" uses a range version "${version}". Pin to an exact version.`,
          `Change "${name}": "${version}" to an exact version, e.g., "${version.slice(1)}".`,
        ),
      );
    }
    return violations;
  },

  explain(): string {
    return [
      `${RULE_ID}: Production dependencies must use exact version pins.`,
      '',
      'Prohibited: "^1.2.3" or "~1.2.3"',
      'Required:   "1.2.3"',
      '',
      'Exceptions via allowedPatterns config (regex or substring):',
      '  allowedPatterns: ["^workspace:", "^file:"]',
      '',
      'devDependencies may use ranges — only dependencies are checked.',
    ].join('\n');
  },
};
