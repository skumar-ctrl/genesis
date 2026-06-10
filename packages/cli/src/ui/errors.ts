import { c } from './theme.js';
import { getSymbols } from './symbols.js';

export interface RenderErrorOptions {
  verbose?: boolean;
}

/** CLI-focused error type supporting hints and explicit exit codes. */
export class CliError extends Error {
  public readonly hint?: string;
  public readonly exitCode: number;

  constructor(message: string, options: { hint?: string; exitCode?: number } = {}) {
    super(message);
    this.name = 'CliError';
    this.hint = options.hint;
    this.exitCode = options.exitCode ?? 2;
  }
}

/** Convert unknown errors into a consistent CliError shape. */
export function toCliError(error: unknown): CliError {
  if (error instanceof CliError) {
    return error;
  }
  const errorWithExitCode = error as { message?: unknown; exitCode?: unknown } | null;
  if (errorWithExitCode && typeof errorWithExitCode.exitCode === 'number') {
    return new CliError(String(errorWithExitCode.message ?? 'Command failed'), {
      exitCode: errorWithExitCode.exitCode,
    });
  }
  if (error instanceof Error) {
    return new CliError(error.message);
  }
  return new CliError(String(error));
}

/** Render a CLI error with optional hint and verbose stack trace sections. */
export function renderError(error: unknown, options: RenderErrorOptions = {}): string {
  const cliError = toCliError(error);
  const lines = [`${c.error(getSymbols().error)} ${cliError.message}`];

  if (cliError.hint) {
    lines.push(c.dim(`Hint: ${cliError.hint}`));
  }

  if (options.verbose && cliError.stack) {
    lines.push(c.dim(cliError.stack));
  }

  return lines.join('\n');
}
