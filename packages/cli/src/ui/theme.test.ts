import { describe, expect, test } from '@jest/globals';
import { c, configureTheme, isColorEnabled, resolveColorEnabled } from './theme.js';

describe('theme', () => {
  test('resolveColorEnabled returns false when machine output is requested', () => {
    expect(resolveColorEnabled({ machineOutput: true, isTTY: true })).toBe(false);
  });

  test('resolveColorEnabled returns false when noColor is set', () => {
    expect(resolveColorEnabled({ noColor: true, isTTY: true })).toBe(false);
  });

  test('resolveColorEnabled returns true for forceColor even when not a tty', () => {
    expect(resolveColorEnabled({ forceColorEnv: '1', isTTY: false })).toBe(true);
  });

  test('configureTheme disables colorized formatting when noColor is enabled', () => {
    configureTheme({ noColor: true, isTTY: true });
    expect(isColorEnabled()).toBe(false);
    expect(c.error('boom')).toBe('boom');
  });
});
