export interface SymbolSet {
  success: string;
  error: string;
  warn: string;
  info: string;
  arrow: string;
  bullet: string;
  up: string;
  down: string;
  divider: string;
  pointer: string;
  check: string;
  cross: string;
  dash: string;
}

export interface SymbolOptions {
  forceAscii?: boolean;
  platform?: NodeJS.Platform;
  ci?: boolean;
  term?: string | undefined;
  wtSession?: string | undefined;
  termProgram?: string | undefined;
}

const unicodeSymbols: SymbolSet = {
  success: '✔',
  error: '✖',
  warn: '⚠',
  info: 'ℹ',
  arrow: '→',
  bullet: '•',
  up: '▲',
  down: '▼',
  divider: '─',
  pointer: '▸',
  check: '✔',
  cross: '✖',
  dash: '–',
};

const asciiSymbols: SymbolSet = {
  success: 'OK',
  error: 'X',
  warn: '!',
  info: 'i',
  arrow: '->',
  bullet: '*',
  up: '^',
  down: 'v',
  divider: '-',
  pointer: '>',
  check: 'OK',
  cross: 'X',
  dash: '-',
};

let activeSymbols: SymbolSet = unicodeSymbols;

/** Resolve whether ASCII symbols should be used instead of Unicode symbols. */
export function resolveUseAsciiSymbols(options: SymbolOptions = {}): boolean {
  if (options.forceAscii) {
    return true;
  }

  const platform = options.platform ?? process.platform;
  if (platform !== 'win32') {
    return false;
  }

  const isCi = options.ci ?? Boolean(process.env.CI);
  if (isCi) {
    return false;
  }

  const hasModernTerminal =
    Boolean(options.wtSession ?? process.env.WT_SESSION) ||
    Boolean(options.termProgram ?? process.env.TERM_PROGRAM) ||
    (options.term ?? process.env.TERM ?? '').includes('xterm');

  return !hasModernTerminal;
}

/** Configure the active symbol set for the current process. */
export function configureSymbols(options: SymbolOptions = {}): void {
  activeSymbols = resolveUseAsciiSymbols(options) ? asciiSymbols : unicodeSymbols;
}

/** Return the currently configured symbol set. */
export function getSymbols(): SymbolSet {
  return activeSymbols;
}
