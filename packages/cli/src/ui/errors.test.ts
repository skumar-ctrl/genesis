import { describe, expect, test } from '@jest/globals';
import { CliError, renderError, toCliError } from './errors.js';

describe('errors', () => {
  test('renderError includes hint text when present', () => {
    const output = renderError(new CliError('boom', { hint: 'try --help' }));
    expect(output).toContain('boom');
    expect(output).toContain('Hint: try --help');
  });

  test('toCliError maps unknown values to CliError', () => {
    const error = toCliError('something failed');
    expect(error).toBeInstanceOf(CliError);
    expect(error.message).toContain('something failed');
  });
});
