import { describe, expect, test } from '@jest/globals';
import { renderTable } from './table.js';

describe('table', () => {
  test('renderTable renders header and values in plain mode', () => {
    const output = renderTable({
      head: ['Rule', 'Severity'],
      rows: [['ARCH-001', 'error']],
      isTTY: false,
    });

    expect(output).toContain('Rule');
    expect(output).toContain('ARCH-001');
    expect(output).toContain('+');
  });
});
