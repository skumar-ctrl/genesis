import { describe, expect, test } from '@jest/globals';
import { configureTheme } from './theme.js';
import { renderBox } from './box.js';

describe('box', () => {
  test('renderBox includes title, content, and border', () => {
    configureTheme({ noColor: true, isTTY: true });
    const output = renderBox({
      title: 'Summary',
      lines: ['Score: 100/100'],
    });

    expect(output).toContain('Summary');
    expect(output).toContain('Score: 100/100');
    // Box uses ASCII or Unicode border characters depending on symbol config
    expect(output.length).toBeGreaterThan(0);
    // Verify multi-line bordered structure
    const lines = output.split('\n');
    expect(lines.length).toBeGreaterThanOrEqual(4);
  });
});
