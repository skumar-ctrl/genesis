import type { ValidationResult, Violation } from '../rule-engine/types.js';
import type { ScoreBreakdown } from './scorer.js';

export interface DisabledRuleInfo {
  ruleId: string;
  reason: string;
}

export interface MigrationPlanInput {
  projectRoot: string;
  score: ScoreBreakdown;
  validation: ValidationResult;
  disabledRules: DisabledRuleInfo[];
}

/** Build markdown migration plan ordered by severity then auto-fix availability. */
export function buildMigrationPlanMarkdown(input: MigrationPlanInput): string {
  const orderedViolations = [...input.validation.violations].sort(compareViolations);
  const lines: string[] = [];

  lines.push('# Genesis Migration Plan');
  lines.push('');
  lines.push(`Project: ${input.projectRoot}`);
  lines.push(`Score: ${input.score.score}/100`);
  lines.push(`Rules run: ${input.validation.rulesRun}`);
  lines.push(`Violations: ${input.validation.violations.length}`);
  lines.push('');
  lines.push('## Summary');
  lines.push(
    `${input.score.errorCount} errors, ${input.score.warningCount} warnings, ${input.validation.violations.filter((violation) => violation.severity === 'info').length} info`,
  );
  lines.push('');

  lines.push('## Violations (ordered)');
  if (orderedViolations.length === 0) {
    lines.push('No violations found.');
  } else {
    for (const violation of orderedViolations) {
      const location = violation.line
        ? `${violation.filePath}:${violation.line}`
        : violation.filePath;
      const autoFixLabel = violation.autoFixAvailable ? 'auto-fixable' : 'manual';
      lines.push(
        `- [${violation.severity}] ${violation.ruleId} (${autoFixLabel}) — ${location}`,
      );
      lines.push(`  - ${violation.message}`);
      lines.push(`  - Fix: ${violation.suggestedFix}`);
    }
  }
  lines.push('');

  lines.push('## Disabled rules');
  if (input.disabledRules.length === 0) {
    lines.push('None');
  } else {
    for (const disabledRule of input.disabledRules) {
      lines.push(`- ${disabledRule.ruleId}: ${disabledRule.reason}`);
    }
  }

  return lines.join('\n');
}

function compareViolations(left: Violation, right: Violation): number {
  const severityDelta = severityRank(left.severity) - severityRank(right.severity);
  if (severityDelta !== 0) {
    return severityDelta;
  }

  if (left.autoFixAvailable !== right.autoFixAvailable) {
    return left.autoFixAvailable ? -1 : 1;
  }

  return left.ruleId.localeCompare(right.ruleId);
}

function severityRank(severity: 'error' | 'warning' | 'info'): number {
  if (severity === 'error') return 0;
  if (severity === 'warning') return 1;
  return 2;
}
