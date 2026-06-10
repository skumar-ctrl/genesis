import { describe, expect, test } from '@jest/globals';
import { Printer } from './printer.js';

class MemoryWriter {
  public readonly chunks: string[] = [];

  /** Collect writes into an in-memory chunk list for assertions. */
  public write(chunk: string): boolean {
    this.chunks.push(chunk);
    return true;
  }
}

describe('printer', () => {
  test('quiet mode suppresses info and success messages', () => {
    const stdout = new MemoryWriter();
    const stderr = new MemoryWriter();
    const printer = new Printer({ quiet: true }, stdout, stderr);

    printer.info('hello');
    printer.success('done');
    printer.warn('warn');
    printer.error('bad');

    expect(stdout.chunks).toHaveLength(0);
    expect(stderr.chunks.join('')).toContain('bad');
  });

  test('line writes newline-terminated output', () => {
    const stdout = new MemoryWriter();
    const printer = new Printer({}, stdout, new MemoryWriter());

    printer.line('alpha');
    expect(stdout.chunks[0]).toBe('alpha\n');
  });
});
