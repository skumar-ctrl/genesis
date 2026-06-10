import type { Formatter, ValidationResult, Violation } from '@genesis/engine';
import { c } from '../ui/theme.js';
import { renderBox } from '../ui/box.js';
import { getSymbols } from '../ui/symbols.js';

interface TextFormatterOptions {
  decorate?: boolean;
}

export class TextFormatter implements Formatter {
  public readonly name = 'text';
  private readonly decorate: boolean;

  constructor(options: TextFormatterOptions = {}) {
    this.decorate = options.decorate ?? false;
  }

  /** Render validation results in readable terminal text form. */
  public format(result: ValidationResult): string {
    const grouped = groupViolationsByFile(result.violations);
    const sections: string[] = [];

    if (result.violations.length === 0) {
      sections.push(this.decorate ? c.ok(`${getSymbols().success} No violations found.`) : 'No violations found.');
    } else {
      const fileEntries = [...grouped.entries()];
      for (let fileIndex = 0; fileIndex < fileEntries.length; fileIndex += 1) {
        const [filePath, violations] = fileEntries[fileIndex]!;
        const fileIcon = this.decorate ? c.muted(getSymbols().pointer) : '-';
        const heading = this.decorate
          ? `${fileIcon} ${c.heading(filePath)} ${c.muted(`(${violations.length})`)}` 
          : `${filePath} (${violations.length})`;
        sections.push(heading);

        for (const violation of violations) {
          sections.push(this.formatViolation(violation));
        }

        if (fileIndex < fileEntries.length - 1) {
          sections.push('');
        }
      }
    }

    sections.push('');

    const errorCount = result.violations.filter((v) => v.severity === 'error').length;
    const warningCount = result.violations.filter((v) => v.severity === 'warning').length;
    const infoCount = result.violations.filter((v) => v.severity === 'info').length;
    const verdict = result.violations.length === 0
      ? `${getSymbols().success} Compliant`
      : `${getSymbols().error} ${result.violations.length} issue(s)`;
    const score = formatScore(result.score, this.decorate);

    const summaryLines = [
      `Score:     ${score}`,
      `Findings:  ${colorCount(errorCount, 'error', this.decorate)} errors, ${colorCount(warningCount, 'warning', this.decorate)} warnings, ${infoCount} info`,
      `Rules:     ${result.rulesRun} run ${c.muted('|')} ${result.rulesSkipped} skipped ${c.muted('|')} ${result.rulesNotApplicable} N/A`,
      `Duration:  ${result.durationMs}ms`,
      `Verdict:   ${this.decorate ? c.bold(verdict) : verdict}`,
    ];

    sections.push(this.decorate ? renderBox({ title: 'Validation Summary', lines: summaryLines }) : summaryLines.join('\n'));
    return sections.join('\n').trim();
  }

  /** Format one violation entry in multiline text style. */
  private formatViolation(violation: Violation): string {
    const symbols = getSymbols();
    const ruleId = this.decorate ? c.dim(violation.ruleId) : violation.ruleId;
    const lineRef = violation.line ? `:${violation.line}` : '';
    const badge = this.decorate
      ? formatSeverityBadge(violation.severity)
      : violation.severity.toUpperCase();
    const header = `  ${badge} ${ruleId}${lineRef} ${violation.message}`;
    const fix = `     ${this.decorate ? c.ok(symbols.arrow) : '->'} ${violation.suggestedFix}`;
    const fixableHint = violation.autoFixAvailable
      ? `     ${this.decorate ? c.accent('(fixable)') : '(fixable)'} genesis fix --rule ${violation.ruleId}`
      : '';

    return [header, fix, fixableHint].filter(Boolean).join('\n');
  }
}

function groupViolationsByFile(violations: Violation[]): Map<string, Violation[]> {
  const grouped = new Map<string, Violation[]>();
  for (const violation of violations) {
    const filePath = violation.filePath || '.';
    const existing = grouped.get(filePath) ?? [];
    existing.push(violation);
    grouped.set(filePath, existing);
  }
  return grouped;
}

/** Format a severity label as a colored badge. */
function formatSeverityBadge(severity: string): string {
  if (severity === 'error') {
    return c.error(`[ERROR]`);
  }
  if (severity === 'warning') {
    return c.warn(`[WARN]`);
  }
  return c.info(`[INFO]`);
}

/** Color a count value by severity when non-zero. */
function colorCount(count: number, severity: 'error' | 'warning', decorate: boolean): string {
  if (!decorate || count === 0) {
    return String(count);
  }
  return severity === 'error' ? c.error(String(count)) : c.warn(String(count));
}

function formatScore(score: number, decorate: boolean): string {
  const value = `${score}/100`;
  if (!decorate) {
    return value;
  }
  if (score >= 90) {
    return c.ok(value);
  }
  if (score >= 70) {
    return c.warn(value);
  }
  return c.error(value);
}
