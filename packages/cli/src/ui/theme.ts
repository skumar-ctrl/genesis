import chalk from 'chalk';
import type { Severity } from '@genesis/engine';

const defaultChalkLevel = (chalk as { level?: number }).level ?? 0;
let colorEnabled = defaultChalkLevel > 0;

export interface ThemeOptions {
  noColor?: boolean;
  machineOutput?: boolean;
  isTTY?: boolean;
  noColorEnv?: string | undefined;
  forceColorEnv?: string | undefined;
}

/** Resolve whether colored output should be enabled for the current invocation. */
export function resolveColorEnabled(options: ThemeOptions = {}): boolean {
  if (options.machineOutput) {
    return false;
  }

  if (options.noColor || options.noColorEnv !== undefined) {
    return false;
  }

  if (options.forceColorEnv !== undefined && options.forceColorEnv !== '0') {
    return true;
  }

  const isTTY = options.isTTY ?? Boolean(process.stdout.isTTY);
  return isTTY;
}

/** Configure the theme palette and chalk color level for subsequent rendering. */
export function configureTheme(options: ThemeOptions = {}): void {
  colorEnabled = resolveColorEnabled({
    ...options,
    noColorEnv: options.noColorEnv ?? process.env.NO_COLOR,
    forceColorEnv: options.forceColorEnv ?? process.env.FORCE_COLOR,
  });

  const chalkWithLevel = chalk as { level?: number };
  chalkWithLevel.level = colorEnabled ? Math.max(defaultChalkLevel, 1) : 0;
}

/** Return whether colors are currently enabled for human-facing output. */
export function isColorEnabled(): boolean {
  return colorEnabled;
}

/** Apply severity-specific coloring to message text. */
function colorBySeverity(value: string, severity: Severity): string {
  if (severity === 'error') {
    return c.error(value);
  }
  if (severity === 'warning') {
    return c.warn(value);
  }
  return c.info(value);
}

export const c = {
  /** Color text as an error-level token. */
  error: (value: string): string => (colorEnabled ? chalk.red(value) : value),
  /** Color text as a warning-level token. */
  warn: (value: string): string => (colorEnabled ? chalk.yellow(value) : value),
  /** Color text as info-level token. */
  info: (value: string): string => (colorEnabled ? chalk.blue(value) : value),
  /** Color text as a success token. */
  ok: (value: string): string => (colorEnabled ? chalk.green(value) : value),
  /** Render dimmed text. */
  dim: (value: string): string => (colorEnabled ? chalk.dim(value) : value),
  /** Render bold text. */
  bold: (value: string): string => (colorEnabled ? chalk.bold(value) : value),
  /** Render heading text. */
  heading: (value: string): string => (colorEnabled ? chalk.bold.cyan(value) : value),
  /** Render branded Genesis accent text. */
  brand: (value: string): string => (colorEnabled ? chalk.hex('#a855f7')(value) : value),
  /** Render muted secondary text (gray). */
  muted: (value: string): string => (colorEnabled ? chalk.gray(value) : value),
  /** Render accent emphasis text (magenta). */
  accent: (value: string): string => (colorEnabled ? chalk.magenta(value) : value),
  /** Render label text for key-value pairs (bold dim). */
  label: (value: string): string => (colorEnabled ? chalk.bold.dim(value) : value),
  /** Render text in a severity color. */
  severity: (value: string, severity: Severity): string => colorBySeverity(value, severity),
};
