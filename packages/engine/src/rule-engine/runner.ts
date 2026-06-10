import type {
  Rule,
  Violation,
  ValidationResult,
  RuleContext,
  ResolvedRuleConfig,
  ProjectType,
  Severity,
} from './types.js';
import type { RuleRegistry } from './registry.js';
import { resolveRuleConfig } from '../config/resolver.js';
import type { GenesisConfig } from './types.js';

export interface RunnerOptions {
  parallel?: boolean;
  targetFile?: string;
}

/**
 * Executes all applicable enabled rules and collects violations.
 * - Rules whose appliesTo does not include projectType → rulesNotApplicable
 * - Rules disabled via config → rulesSkipped
 * - Enabled+applicable rules run concurrently via Promise.allSettled
 * - A rule that throws is converted to a single info-level violation, never aborts the run
 */
export async function runRules(
  registry: RuleRegistry,
  context: RuleContext,
  config: GenesisConfig,
  options: RunnerOptions = {},
): Promise<ValidationResult> {
  const start = Date.now();
  const { projectType } = context;

  let rulesNotApplicable = 0;
  let rulesSkipped = 0;
  const allViolations: Violation[] = [];

  const toRun: Array<{ rule: Rule; resolvedConfig: ResolvedRuleConfig }> = [];

  for (const rule of registry.rules) {
    if (!isApplicable(rule.metadata.appliesTo, projectType)) {
      rulesNotApplicable++;
      continue;
    }

    const resolvedConfig = resolveRuleConfig(rule, undefined, config);
    if (!resolvedConfig.enabled) {
      rulesSkipped++;
      continue;
    }

    toRun.push({ rule, resolvedConfig });
  }

  const parallel = options.parallel ?? config.validation?.parallel ?? true;

  if (parallel) {
    const results = await Promise.allSettled(
      toRun.map(({ rule, resolvedConfig }) =>
        rule.validate(context, resolvedConfig).then((violations) =>
          violations.map((v) => ({
            ...v,
            severity: resolvedConfig.severity,
          })),
        ),
      ),
    );

    for (let i = 0; i < results.length; i++) {
      const result = results[i]!;
      const { rule } = toRun[i]!;
      if (result.status === 'fulfilled') {
        allViolations.push(...result.value);
      } else {
        allViolations.push(makeErrorViolation(rule.metadata.id, result.reason));
      }
    }
  } else {
    for (const { rule, resolvedConfig } of toRun) {
      try {
        const violations = await rule.validate(context, resolvedConfig);
        allViolations.push(
          ...violations.map((v) => ({ ...v, severity: resolvedConfig.severity })),
        );
      } catch (err) {
        allViolations.push(makeErrorViolation(rule.metadata.id, err));
      }
    }
  }

  const score = computeScore(allViolations, toRun.length);

  return {
    violations: allViolations,
    score,
    rulesRun: toRun.length,
    rulesSkipped,
    rulesNotApplicable,
    projectType,
    durationMs: Date.now() - start,
  };
}

function isApplicable(appliesTo: ProjectType[], projectType: ProjectType): boolean {
  return appliesTo.includes(projectType);
}

function makeErrorViolation(ruleId: string, reason: unknown): Violation {
  const msg =
    reason instanceof Error ? reason.message : typeof reason === 'string' ? reason : String(reason);
  return {
    ruleId,
    severity: 'info' as Severity,
    filePath: '',
    message: `Rule ${ruleId} failed to execute: ${msg}`,
    suggestedFix: 'File a bug report — this is a platform issue, not a project issue.',
    autoFixAvailable: false,
  };
}

/**
 * Compliance score formula (from spec):
 * penalty   = (errorCount * 3) + (warningCount * 1)
 * maxPenalty = applicableEnabledRuleCount * 3
 * score      = round( 100 * (1 - penalty / maxPenalty) ) clamped to [0, 100]
 */
function computeScore(violations: Violation[], applicableEnabledRuleCount: number): number {
  if (applicableEnabledRuleCount === 0) return 100;

  const errorCount = violations.filter((v) => v.severity === 'error').length;
  const warningCount = violations.filter((v) => v.severity === 'warning').length;
  const penalty = errorCount * 3 + warningCount;
  const maxPenalty = applicableEnabledRuleCount * 3;
  const score = Math.round(100 * (1 - penalty / maxPenalty));
  return Math.max(0, Math.min(100, score));
}
