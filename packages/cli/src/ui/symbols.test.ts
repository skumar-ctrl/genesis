import { describe, expect, test } from '@jest/globals';
import { configureSymbols, getSymbols, resolveUseAsciiSymbols } from './symbols.js';

describe('symbols', () => {
  test('resolveUseAsciiSymbols returns true on legacy win32 console assumptions', () => {
    const result = resolveUseAsciiSymbols({
      platform: 'win32',
      ci: false,
      term: '',
      termProgram: '',
      wtSession: '',
    });
    expect(result).toBe(true);
  });

  test('resolveUseAsciiSymbols returns false for modern terminals', () => {
    const result = resolveUseAsciiSymbols({
      platform: 'win32',
      ci: false,
      wtSession: '1',
    });
    expect(result).toBe(false);
  });

  test('configureSymbols updates active symbols', () => {
    configureSymbols({ forceAscii: true });
    expect(getSymbols().success).toBe('OK');
  });
});
