import { c } from './theme.js';
import { getSymbols } from './symbols.js';

const INDENT_WIDTH = 2;
const KEY_VALUE_PAD = 16;
const DIVIDER_WIDTH = 50;

interface OutputWriter {
  write(chunk: string): unknown;
}

export interface PrinterOptions {
  quiet?: boolean;
  verbose?: boolean;
}

/** Output abstraction used by CLI commands for consistent human-facing messaging. */
export class Printer {
  private readonly quiet: boolean;
  private readonly verbose: boolean;
  private readonly stdout: OutputWriter;
  private readonly stderr: OutputWriter;

  constructor(
    options: PrinterOptions = {},
    stdout: OutputWriter = process.stdout,
    stderr: OutputWriter = process.stderr,
  ) {
    this.quiet = Boolean(options.quiet);
    this.verbose = Boolean(options.verbose);
    this.stdout = stdout;
    this.stderr = stderr;
  }

  /** Write raw output to stdout without formatting. */
  public raw(message: string): void {
    this.stdout.write(message);
  }

  /** Write raw output to stderr without formatting. */
  public rawError(message: string): void {
    this.stderr.write(message);
  }

  /** Write an informational line when not in quiet mode. */
  public info(message: string): void {
    if (this.quiet) {
      return;
    }
    this.writeStdoutLine(`${c.info(getSymbols().info)} ${message}`);
  }

  /** Write a success line when not in quiet mode. */
  public success(message: string): void {
    if (this.quiet) {
      return;
    }
    this.writeStdoutLine(`${c.ok(getSymbols().success)} ${message}`);
  }

  /** Write a warning line when not in quiet mode. */
  public warn(message: string): void {
    if (this.quiet) {
      return;
    }
    this.writeStdoutLine(`${c.warn(getSymbols().warn)} ${message}`);
  }

  /** Write an error line to stderr regardless of quiet mode. */
  public error(message: string): void {
    this.writeStderrLine(`${c.error(getSymbols().error)} ${message}`);
  }

  /** Write a plain stdout line regardless of quiet mode. */
  public line(message: string): void {
    this.writeStdoutLine(message);
  }

  /** Write a verbose-only line for diagnostics. */
  public debug(message: string): void {
    if (!this.verbose) {
      return;
    }
    this.writeStderrLine(c.dim(message));
  }

  /** Write a prominent section heading with a blank line before it. */
  public header(text: string): void {
    if (this.quiet) {
      return;
    }
    this.writeStdoutLine('');
    this.writeStdoutLine(c.bold(text));
  }

  /** Write a sub-section heading with a dimmed divider line. */
  public sectionHeader(text: string): void {
    if (this.quiet) {
      return;
    }
    const symbols = getSymbols();
    const rule = symbols.divider.repeat(DIVIDER_WIDTH);
    this.writeStdoutLine(c.muted(rule));
    this.writeStdoutLine(c.bold(text));
  }

  /** Write a key-value pair with consistent label alignment. */
  public keyValue(key: string, value: string): void {
    if (this.quiet) {
      return;
    }
    const paddedKey = `${key}:`.padEnd(KEY_VALUE_PAD);
    this.writeStdoutLine(`  ${c.label(paddedKey)} ${value}`);
  }

  /** Write a bullet-prefixed list of items. */
  public list(items: string[]): void {
    if (this.quiet) {
      return;
    }
    const symbols = getSymbols();
    for (const item of items) {
      this.writeStdoutLine(`  ${c.muted(symbols.bullet)} ${item}`);
    }
  }

  /** Write a numbered list of step instructions. */
  public numberedList(items: string[]): void {
    if (this.quiet) {
      return;
    }
    for (let index = 0; index < items.length; index += 1) {
      const number = c.muted(`${index + 1}.`);
      this.writeStdoutLine(`  ${number} ${items[index]}`);
    }
  }

  /** Write a dimmed horizontal divider rule. */
  public divider(): void {
    if (this.quiet) {
      return;
    }
    const symbols = getSymbols();
    this.writeStdoutLine(c.muted(symbols.divider.repeat(DIVIDER_WIDTH)));
  }

  /** Write a blank line for visual spacing. */
  public blankLine(): void {
    if (this.quiet) {
      return;
    }
    this.writeStdoutLine('');
  }

  /** Write an indented line at the specified nesting level. */
  public indent(message: string, level: number = 1): void {
    const padding = ' '.repeat(INDENT_WIDTH * level);
    this.writeStdoutLine(`${padding}${message}`);
  }

  /** Write text to stdout and append a trailing newline when missing. */
  private writeStdoutLine(message: string): void {
    this.stdout.write(ensureLine(message));
  }

  /** Write text to stderr and append a trailing newline when missing. */
  private writeStderrLine(message: string): void {
    this.stderr.write(ensureLine(message));
  }
}

let currentPrinter = new Printer();

/** Replace the process-wide printer instance used by command orchestration. */
export function configurePrinter(options: PrinterOptions = {}): void {
  currentPrinter = new Printer(options);
}

/** Return the process-wide printer singleton. */
export function getPrinter(): Printer {
  return currentPrinter;
}

/** Ensure a line has a newline terminator for stream writes. */
function ensureLine(message: string): string {
  return message.endsWith('\n') ? message : `${message}\n`;
}
