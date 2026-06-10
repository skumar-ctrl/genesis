import { describe, expect, test } from '@jest/globals';
import { shouldUseSpinner, withSpinner } from './spinner.js';

describe('spinner', () => {
  test('shouldUseSpinner returns false for json output', () => {
    expect(shouldUseSpinner({ format: 'json', isTTY: true })).toBe(false);
  });

  test('shouldUseSpinner returns false when not tty', () => {
    expect(shouldUseSpinner({ isTTY: false })).toBe(false);
  });

  test('withSpinner executes work directly when spinner is disabled', async () => {
    const result = await withSpinner(
      'loading',
      (): Promise<string> => Promise.resolve('done'),
      { quiet: true, isTTY: true },
    );

    expect(result).toBe('done');
  });
});
