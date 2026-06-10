import type { ValidationResult, Violation } from '../rule-engine/types.js';

export interface ScoreBreakdown {
  errorCount: number;
  warningCount: number;
  penalty: number;
  maxPenalty: number;
  score: number;
}

/** Compute compliance score using Genesis weighted-penalty formula. */
export function computeComplianceScore(
  violations: Violation[],
  applicableEnabledRuleCount: number,
): ScoreBreakdown {
  if (applicableEnabledRuleCount <= 0) {
    return {
      errorCount: 0,
      warningCount: 0,
      penalty: 0,
      maxPenalty: 0,
      score: 100,
    };
  }

  const errorCount = violations.filter((violation) => violation.severity === 'error').length;
  const warningCount = violations.filter((violation) => violation.severity === 'warning').length;
  const penalty = errorCount * 3 + warningCount;
  const maxPenalty = applicableEnabledRuleCount * 3;
  const score = Math.max(0, Math.min(100, Math.round(100 * (1 - penalty / maxPenalty))));

  return {
    errorCount,
    warningCount,
    penalty,
    maxPenalty,
    score,
  };
}

/** Convenience scoring directly from validation output. */
export function scoreValidationResult(result: ValidationResult): ScoreBreakdown {
  return computeComplianceScore(result.violations, result.rulesRun);
}
