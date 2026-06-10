import { describe, expect, test } from '@jest/globals';
import {
  buildSearchCommand,
  searchRules,
  shouldPromptForInteractiveSearchQuery,
} from './search.js';

describe('buildSearchCommand', () => {
  test('registers search command with expected options', () => {
    const command = buildSearchCommand();
    expect(command.name()).toBe('search');
    expect(command.options.find((o: { long?: string }) => o.long === '--tag')).toBeDefined();
    expect(command.options.find((o: { long?: string }) => o.long === '--json')).toBeDefined();
  });
});

describe('shouldPromptForInteractiveSearchQuery', () => {
  test('returns true for tty runs without query', () => {
    expect(
      shouldPromptForInteractiveSearchQuery({ query: undefined, isTTY: true }),
    ).toBe(true);
  });

  test('returns false when query is provided', () => {
    expect(
      shouldPromptForInteractiveSearchQuery({ query: 'logging', isTTY: true }),
    ).toBe(false);
  });

  test('returns false for non-tty runs without query', () => {
    expect(
      shouldPromptForInteractiveSearchQuery({ query: undefined, isTTY: false }),
    ).toBe(false);
  });
});

describe('searchRules', () => {
  test('query for structured logging returns OBS-001 and table output', async () => {
    const result = await searchRules({
      projectRoot: process.cwd(),
      query: 'structured logging',
      format: 'text',
    });
    expect(result.rules.some((rule) => rule.metadata.id === 'OBS-001')).toBe(true);
    expect(result.output).toContain('Rule ID');
    expect(result.output).toContain('OBS-001');
  });

  test('search text output matches snapshot', async () => {
    const result = await searchRules({
      projectRoot: process.cwd(),
      query: 'structured logging',
      format: 'text',
    });
    expect(result.output).toMatchSnapshot();
  });

  test('tag production returns only PROD-* rules', async () => {
    const result = await searchRules({
      projectRoot: process.cwd(),
      tag: 'production',
    });

    expect(result.rules.length).toBe(9);
    expect(result.rules.every((rule) => rule.metadata.id.startsWith('PROD-'))).toBe(true);
  });

  test('returns structured JSON output when format=json', async () => {
    const result = await searchRules({
      projectRoot: process.cwd(),
      query: 'structured logging',
      format: 'json',
    });

    const parsed = JSON.parse(result.output) as { count: number; rules: Array<{ id: string }> };
    expect(parsed.count).toBeGreaterThan(0);
    expect(parsed.rules.some((rule) => rule.id === 'OBS-001')).toBe(true);
  });

  test('prints hint when no rules match query', async () => {
    const result = await searchRules({
      projectRoot: process.cwd(),
      query: 'totally-unmatched-search-token',
      format: 'text',
    });

    expect(result.rules).toHaveLength(0);
    expect(result.output).toContain('No matching rules found.');
    expect(result.output).toContain('Try a broader term');
  });

  test('accepts relative projectRoot without crashing plugin loading', async () => {
    const result = await searchRules({
      projectRoot: '.',
      query: 'Rule 23',
      format: 'json',
    });
    const parsed = JSON.parse(result.output) as { count: number; rules: Array<{ id: string }> };
    expect(parsed.count).toBeGreaterThan(0);
    expect(parsed.rules.some((rule) => rule.id === 'OBS-001')).toBe(true);
  });
});
