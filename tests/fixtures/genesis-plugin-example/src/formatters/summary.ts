import type { Formatter, ValidationResult } from '@genesis/engine';

export const summaryFormatter: Formatter = {
  name: 'summary',
  format(result: ValidationResult): string {
    return `summary score=${result.score} violations=${result.violations.length}`;
  },
};
