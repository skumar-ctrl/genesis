import { describe, expect, test } from '@jest/globals';
import {
  buildCompletionCommand,
  generateCompletionScript,
  parseCompletionShell,
} from './completion.js';

describe('buildCompletionCommand', () => {
  test('registers completion command', () => {
    const command = buildCompletionCommand();
    expect(command.name()).toBe('completion');
    expect(command.description()).toContain('completion script');
  });
});

describe('parseCompletionShell', () => {
  test('accepts supported shell names', () => {
    expect(parseCompletionShell('bash')).toBe('bash');
    expect(parseCompletionShell('zsh')).toBe('zsh');
    expect(parseCompletionShell('fish')).toBe('fish');
  });

  test('rejects unsupported shell names', () => {
    expect(() => parseCompletionShell('powershell')).toThrow('Unsupported shell');
  });
});

describe('generateCompletionScript', () => {
  test('generates bash completion script', () => {
    const script = generateCompletionScript('bash');
    expect(script).toContain('_genesis_completions');
    expect(script).toContain('complete -F _genesis_completions genesis');
  });

  test('generates zsh completion script', () => {
    const script = generateCompletionScript('zsh');
    expect(script).toContain('#compdef genesis');
    expect(script).toContain('compdef _genesis genesis');
  });

  test('generates fish completion script', () => {
    const script = generateCompletionScript('fish');
    expect(script).toContain('complete -c genesis -f -a "validate"');
    expect(script).toContain('complete -c genesis -f -l "json"');
  });

  test.each(['bash', 'zsh', 'fish'] as const)(
    'includes mcp and registry commands in %s script',
    (shell) => {
      const script = generateCompletionScript(shell);
      expect(script).toContain('mcp');
      expect(script).toContain('registry');
    },
  );
});
