import { describe, expect, test } from '@jest/globals';
import { buildGenesisProgram, shouldPrintGenesisLogo } from './index.js';

describe('buildGenesisProgram', () => {
  test('registers expected root commands', () => {
    const program = buildGenesisProgram();
    const names = program.commands.map((command) => command.name());

    expect(names).toEqual(
      expect.arrayContaining([
        'config',
        'completion',
        'doctor',
        'validate',
        'fix',
        'mcp',
        'scaffold',
        'migrate',
        'explain',
        'search',
      ]),
    );
  });

  test('adds shared common flags to validate command without duplicating --no-color', () => {
    const program = buildGenesisProgram();
    const validate = program.commands.find((command) => command.name() === 'validate');
    expect(validate).toBeDefined();

    const longFlags = validate!.options.map((option) => option.long);
    expect(longFlags).toEqual(expect.arrayContaining(['--quiet', '--verbose', '--json', '--no-color']));
    expect(longFlags.filter((flag) => flag === '--no-color')).toHaveLength(1);
  });

  test('adds shared common flags to config subcommands', () => {
    const program = buildGenesisProgram();
    const config = program.commands.find((command) => command.name() === 'config');
    const rulesSubcommand = config?.commands.find((command) => command.name() === 'rules');
    expect(rulesSubcommand).toBeDefined();

    const longFlags = rulesSubcommand!.options.map((option) => option.long);
    expect(longFlags).toEqual(expect.arrayContaining(['--quiet', '--verbose', '--json', '--no-color']));
  });
});

describe('shouldPrintGenesisLogo', () => {
  test('returns false when --json is provided', () => {
    expect(shouldPrintGenesisLogo(['node', 'genesis', 'search', 'rule', '--json'], true)).toBe(
      false,
    );
  });

  test('returns false when --format json is provided', () => {
    expect(
      shouldPrintGenesisLogo(
        ['node', 'genesis', 'validate', '.', '--format', 'json'],
        true,
      ),
    ).toBe(false);
  });

  test('returns false when stdout is not tty', () => {
    expect(shouldPrintGenesisLogo(['node', 'genesis', 'validate', '.'], false)).toBe(false);
  });

  test('returns true for interactive text mode', () => {
    expect(shouldPrintGenesisLogo(['node', 'genesis', 'validate', '.'], true)).toBe(true);
  });
});
