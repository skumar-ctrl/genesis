import { describe, expect, test } from '@jest/globals';
import {
  buildExplainCommand,
  explainRule,
  shouldPromptForInteractiveRuleSelection,
} from './explain.js';

describe('buildExplainCommand', () => {
  test('registers explain command with expected argument', () => {
    const command = buildExplainCommand();
    expect(command.name()).toBe('explain');
    expect(command.description()).toContain('Explain');
    expect(command.options.find((o: { long?: string }) => o.long === '--json')).toBeDefined();
  });
});

describe('shouldPromptForInteractiveRuleSelection', () => {
  test('returns true for tty runs without a rule id', () => {
    expect(
      shouldPromptForInteractiveRuleSelection({ ruleId: undefined, isTTY: true }),
    ).toBe(true);
  });

  test('returns false when a rule id is provided', () => {
    expect(
      shouldPromptForInteractiveRuleSelection({ ruleId: 'OBS-001', isTTY: true }),
    ).toBe(false);
  });

  test('returns false for non-tty runs without rule id', () => {
    expect(
      shouldPromptForInteractiveRuleSelection({ ruleId: undefined, isTTY: false }),
    ).toBe(false);
  });
});

describe('explainRule', () => {
  test('renders sectioned text output for OBS-001', async () => {
    const result = await explainRule({
      projectRoot: process.cwd(),
      ruleId: 'OBS-001',
      format: 'text',
    });

    expect(result.rule.metadata.id).toBe('OBS-001');
    expect(result.output).toContain('OBS-001');
    expect(result.output).toContain('Description');
    expect(result.output).toContain('Rationale');
    expect(result.output).toContain('Explanation');
  });

  test('plain explain text output matches snapshot', async () => {
    const result = await explainRule({
      projectRoot: process.cwd(),
      ruleId: 'OBS-001',
      format: 'text',
    });
    expect(result.output).toMatchSnapshot();
  });

  test('prints TEST-001 config schema keys in text mode', async () => {
    const result = await explainRule({
      projectRoot: process.cwd(),
      ruleId: 'TEST-001',
      format: 'text',
    });

    expect(result.rule.metadata.id).toBe('TEST-001');
    expect(result.output).toContain('Config schema');
    expect(result.output).toContain('"lines"');
    expect(result.output).toContain('"branches"');
  });

  test('returns structured JSON output when format=json', async () => {
    const result = await explainRule({
      projectRoot: process.cwd(),
      ruleId: 'OBS-001',
      format: 'json',
    });

    const parsed = JSON.parse(result.output) as { ruleId: string; standardsSection: string };
    expect(parsed.ruleId).toBe('OBS-001');
    expect(parsed.standardsSection).toContain('Rule 23');
  });

  test('returns did-you-mean hint when rule id is misspelled', async () => {
    await expect(
      explainRule({
        projectRoot: process.cwd(),
        ruleId: 'ARC-001',
      }),
    ).rejects.toMatchObject({
      message: 'Rule not found: ARC-001',
      hint: expect.stringContaining('ARCH-001'),
    });
  });

  test('accepts relative projectRoot without crashing plugin loading', async () => {
    const result = await explainRule({
      projectRoot: '.',
      ruleId: 'OBS-001',
      format: 'json',
    });
    const parsed = JSON.parse(result.output) as { ruleId: string };
    expect(parsed.ruleId).toBe('OBS-001');
  });
});
