import type { Formatter, ValidationResult } from '../rule-engine/types.js';

/**
 * Registry of output formatters. Built-in formatters are registered at startup;
 * plugin formatters are added via registerFormatter().
 */
export class FormatterRegistry {
  private readonly _formatters: Map<string, Formatter> = new Map();

  registerFormatter(formatter: Formatter): void {
    this._formatters.set(formatter.name, formatter);
  }

  registerMany(formatters: Formatter[]): void {
    for (const f of formatters) {
      this.registerFormatter(f);
    }
  }

  registerPluginFormatters(formatters: Formatter[]): void {
    this.registerMany(formatters);
  }

  getFormatter(name: string): Formatter | undefined {
    return this._formatters.get(name);
  }

  format(name: string, result: ValidationResult): string {
    const formatter = this._formatters.get(name);
    if (!formatter) {
      throw new Error(
        `Unknown formatter "${name}". Available: ${Array.from(this._formatters.keys()).join(', ')}`,
      );
    }
    return formatter.format(result);
  }

  get names(): string[] {
    return Array.from(this._formatters.keys());
  }
}
