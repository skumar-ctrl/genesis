import { Command } from 'commander';
import { CliError, renderError, toCliError } from '../ui/errors.js';
import { getPrinter } from '../ui/printer.js';

const COMPLETION_COMMANDS = [
  'config',
  'validate',
  'fix',
  'scaffold',
  'migrate',
  'explain',
  'search',
  'mcp',
  'registry',
  'doctor',
  'sync',
  'completion',
];

const COMMON_OPTIONS = ['--help', '--version', '--no-color', '--quiet', '--verbose', '--json'];

export type CompletionShell = 'bash' | 'zsh' | 'fish';

/** Build Commander command for `genesis completion`. */
export function buildCompletionCommand(): Command {
  return new Command('completion')
    .description('Generate shell completion script for Genesis CLI')
    .argument('<shell>', 'Target shell: bash | zsh | fish')
    .action((shell: string, options: { verbose?: boolean }) => {
      const printer = getPrinter();
      try {
        const completionShell = parseCompletionShell(shell);
        const script = generateCompletionScript(completionShell);
        printer.raw(`${script}\n`);
        process.exitCode = 0;
      } catch (error) {
        const cliError = toCliError(error);
        printer.rawError(`${renderError(cliError, { verbose: options.verbose })}\n`);
        process.exitCode = cliError.exitCode;
      }
    });
}

/** Parse and validate completion shell argument. */
export function parseCompletionShell(shell: string): CompletionShell {
  const normalizedShell = shell.toLowerCase();
  if (normalizedShell === 'bash' || normalizedShell === 'zsh' || normalizedShell === 'fish') {
    return normalizedShell;
  }

  throw new CliError(`Unsupported shell: ${shell}`, {
    hint: 'Use one of: bash, zsh, fish.',
    exitCode: 2,
  });
}

/** Generate shell-specific completion script content. */
export function generateCompletionScript(shell: CompletionShell): string {
  if (shell === 'bash') {
    return generateBashCompletionScript();
  }
  if (shell === 'zsh') {
    return generateZshCompletionScript();
  }
  return generateFishCompletionScript();
}

/** Generate bash completion script for genesis command and root options. */
function generateBashCompletionScript(): string {
  const words = [...COMPLETION_COMMANDS, ...COMMON_OPTIONS].join(' ');
  return [
    '_genesis_completions() {',
    '  local cur',
    '  cur="${COMP_WORDS[COMP_CWORD]}"',
    `  COMPREPLY=( $(compgen -W "${words}" -- "$cur") )`,
    '}',
    'complete -F _genesis_completions genesis',
  ].join('\n');
}

/** Generate zsh completion script for genesis command and root options. */
function generateZshCompletionScript(): string {
  const words = [...COMPLETION_COMMANDS, ...COMMON_OPTIONS]
    .map((item) => `'${item}'`)
    .join(' ');
  return [
    '#compdef genesis',
    '_genesis() {',
    `  local -a commands=(${words})`,
    '  _describe "command" commands',
    '}',
    'compdef _genesis genesis',
  ].join('\n');
}

/** Generate fish completion script for genesis command and root options. */
function generateFishCompletionScript(): string {
  const commandLines = COMPLETION_COMMANDS.map(
    (command) => `complete -c genesis -f -a "${command}"`,
  );
  const optionLines = COMMON_OPTIONS.map(
    (option) => `complete -c genesis -f -l "${option.replace(/^--/, '')}"`,
  );
  return [...commandLines, ...optionLines].join('\n');
}
