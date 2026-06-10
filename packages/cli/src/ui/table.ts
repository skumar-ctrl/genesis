import Table from 'cli-table3';
import { c } from './theme.js';

export interface TableRenderOptions {
  head: string[];
  rows: Array<Array<string | number>>;
  isTTY?: boolean;
}

const asciiChars = {
  top: '-',
  'top-mid': '+',
  'top-left': '+',
  'top-right': '+',
  bottom: '-',
  'bottom-mid': '+',
  'bottom-left': '+',
  'bottom-right': '+',
  left: '|',
  'left-mid': '+',
  mid: '-',
  'mid-mid': '+',
  right: '|',
  'right-mid': '+',
  middle: '|',
};

/** Render a table with themed headers and plain ASCII fallback for non-TTY output. */
export function renderTable(options: TableRenderOptions): string {
  const useTtyStyle = options.isTTY ?? Boolean(process.stdout.isTTY);
  const table = new Table({
    head: useTtyStyle ? options.head.map((header) => c.heading(header)) : options.head,
    style: {
      head: [],
      border: [],
      compact: false,
    },
    chars: asciiChars,
  });

  for (const row of options.rows) {
    table.push(row as unknown as Table.HorizontalTableRow);
  }

  return table.toString();
}
