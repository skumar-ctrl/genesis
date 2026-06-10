import { c } from './theme.js';
import { resolveUseAsciiSymbols } from './symbols.js';
import { stripVTControlCharacters } from 'util';

export interface BoxOptions {
  title: string;
  lines: string[];
  padding?: number;
}

interface BoxChars {
  topLeft: string;
  topRight: string;
  bottomLeft: string;
  bottomRight: string;
  horizontal: string;
  vertical: string;
}

const unicodeBoxChars: BoxChars = {
  topLeft: '┌',
  topRight: '┐',
  bottomLeft: '└',
  bottomRight: '┘',
  horizontal: '─',
  vertical: '│',
};

const asciiBoxChars: BoxChars = {
  topLeft: '+',
  topRight: '+',
  bottomLeft: '+',
  bottomRight: '+',
  horizontal: '-',
  vertical: '|',
};

/** Render a bordered summary box for human-facing command output. */
export function renderBox(options: BoxOptions): string {
  const chars = resolveUseAsciiSymbols() ? asciiBoxChars : unicodeBoxChars;
  const pad = options.padding ?? 1;
  const padStr = ' '.repeat(pad);

  const titleLine = c.heading(options.title);
  const allLines = [titleLine, ...options.lines];
  const width = Math.max(...allLines.map((line) => visibleLength(line)), 0);

  const top = c.muted(`${chars.topLeft}${chars.horizontal.repeat(width + pad * 2)}${chars.topRight}`);
  const bottom = c.muted(`${chars.bottomLeft}${chars.horizontal.repeat(width + pad * 2)}${chars.bottomRight}`);

  const bodyLines = allLines.map((line, index) => {
    const content = `${padStr}${padVisible(line, width)}${padStr}`;
    const border = c.muted(chars.vertical);
    if (index === 0) {
      return `${border}${content}${border}`;
    }
    return `${border}${content}${border}`;
  });

  const separatorContent = `${padStr}${c.muted(chars.horizontal.repeat(width))}${padStr}`;
  const separatorLine = `${c.muted(chars.vertical)}${separatorContent}${c.muted(chars.vertical)}`;

  return [top, bodyLines[0], separatorLine, ...bodyLines.slice(1), bottom].join('\n');
}

function visibleLength(value: string): number {
  return stripVTControlCharacters(value).length;
}

function padVisible(value: string, width: number): string {
  const paddingWidth = Math.max(width - visibleLength(value), 0);
  return `${value}${' '.repeat(paddingWidth)}`;
}
