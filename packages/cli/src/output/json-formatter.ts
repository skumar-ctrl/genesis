import type { Formatter, ValidationResult } from '@genesis/engine';

export class JsonFormatter implements Formatter {
  public readonly name = 'json';

  /** Render validation results as stable pretty JSON. */
  public format(result: ValidationResult): string {
    return JSON.stringify(result, null, 2);
  }
}
