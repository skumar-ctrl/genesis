import type { Formatter, ValidationResult } from '@genesis/engine';

export class AdoFormatter implements Formatter {
  public readonly name = 'ado';

  /** Render validation output in Azure DevOps logging command format. */
  public format(result: ValidationResult): string {
    const lines: string[] = [];
    const errors = result.violations.filter((v) => v.severity === 'error').length;
    const warnings = result.violations.filter((v) => v.severity === 'warning').length;

    for (const violation of result.violations) {
      const type = violation.severity === 'error' ? 'error' : 'warning';
      const sourcePath = violation.filePath || '.';
      const lineNumber = violation.line ?? 1;
      lines.push(
        `##vso[task.logissue type=${type};sourcepath=${sourcePath};linenumber=${lineNumber}]${violation.ruleId}: ${violation.message}`,
      );
    }

    lines.push(`##vso[task.setvariable variable=GENESIS_SCORE]${result.score}`);
    lines.push(
      `##vso[task.complete result=${this.mapTaskResult(result.score)}]${errors} errors, ${warnings} warnings`,
    );
    return lines.join('\n');
  }

  /** Map compliance score to Azure DevOps task result semantics. */
  private mapTaskResult(score: number): 'Succeeded' | 'SucceededWithIssues' | 'Failed' {
    if (score >= 90) {
      return 'Succeeded';
    }
    if (score >= 70) {
      return 'SucceededWithIssues';
    }
    return 'Failed';
  }
}
