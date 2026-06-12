#!/usr/bin/env node
import { Command } from 'commander';
import { realpathSync } from 'fs';
import { pathToFileURL } from 'url';
import { buildCompletionCommand } from './commands/completion.js';
import { buildConfigCommand } from './commands/config.js';
import { buildDoctorCommand } from './commands/doctor.js';
import { buildExplainCommand } from './commands/explain.js';
import { buildFixCommand } from './commands/fix.js';
import { buildMcpCommand } from './commands/mcp.js';
import { buildMigrateCommand } from './commands/migrate.js';
import { buildRegistryCommand } from './commands/registry.js';
import { buildScaffoldCommand } from './commands/scaffold.js';
import { buildSearchCommand } from './commands/search.js';
import { buildSyncCommand } from './commands/sync.js';
import { buildValidateCommand } from './commands/validate.js';
import { c, configureTheme } from './ui/theme.js';
import { configureSymbols } from './ui/symbols.js';
import { configurePrinter, getPrinter } from './ui/printer.js';
import { CliError, renderError, toCliError } from './ui/errors.js';
const CLI_VERSION = '0.1.0';
const GENESIS_ASCII_LOGO = [
  '/*',
  '*',
  '*   ██████╗ ███████╗███╗   ██╗███████╗███████╗██╗███████╗',
  '*  ██╔════╝ ██╔════╝████╗  ██║██╔════╝██╔════╝██║██╔════╝',
  '*  ██║  ███╗█████╗  ██╔██╗ ██║█████╗  ███████╗██║███████╗',
  '*  ██║   ██║██╔══╝  ██║╚██╗██║██╔══╝  ╚════██║██║╚════██║',
  '*  ╚██████╔╝███████╗██║ ╚████║███████╗███████║██║███████║',
  '*   ╚═════╝ ╚══════╝╚═╝  ╚═══╝╚══════╝╚══════╝╚═╝╚══════╝',
  '*',
  `*  v${CLI_VERSION}`,
  '*/',
].join('\n');

/** Build the root Genesis CLI program with all registered subcommands. */
export function buildGenesisProgram(): Command {
  const program = new Command();

  program
    .name('genesis')
    .description('Genesis — TypeScript Standards Platform CLI')
    .version(CLI_VERSION);

  registerCommand(program, buildConfigCommand());
  registerCommand(program, buildCompletionCommand());
  registerCommand(program, buildDoctorCommand());
  registerCommand(program, buildExplainCommand());
  registerCommand(program, buildFixCommand());
  registerCommand(program, buildMcpCommand());
  registerCommand(program, buildMigrateCommand());
  registerCommand(program, buildRegistryCommand());
  registerCommand(program, buildScaffoldCommand());
  registerCommand(program, buildSearchCommand());
  registerCommand(program, buildSyncCommand());
  registerCommand(program, buildValidateCommand());

  program.showSuggestionAfterError();
  program.configureOutput({
    writeOut: (message) => {
      getPrinter().raw(message);
    },
    writeErr: (message) => {
      getPrinter().rawError(message);
    },
    outputError: (message, write) => {
      write(c.error(message));
    },
  });

  program.hook('preAction', (_thisCommand, actionCommand) => {
    configureUiRuntime(actionCommand);
  });

  program.addHelpText(
    'after',
    [
      '',
      'Examples:',
      '  genesis validate .',
      '  genesis validate . --format json',
      '  genesis fix . --rule TEST-001',
      '  genesis mcp status',
      '  genesis search logging --tag observability',
      '  genesis sync . --check',
    ].join('\n'),
  );

  return program;
}

/** Render and print the Genesis ASCII logo on CLI startup. */
function printGenesisLogo(): void {
  getPrinter().raw(`${c.brand(GENESIS_ASCII_LOGO)}\n`);
}

/** Run the Genesis CLI with centralized top-level error rendering. */
export async function runGenesisCli(argv: string[]): Promise<number> {
  const program = buildGenesisProgram();
  if (shouldPrintGenesisLogo(argv, Boolean(process.stdout.isTTY))) {
    printGenesisLogo();
  }
  try {
    await program.parseAsync(argv);
    return typeof process.exitCode === 'number' ? process.exitCode : 0;
  } catch (error) {
    const cliError = toCliError(error);
    getPrinter().rawError(`${renderError(cliError, { verbose: false })}\n`);
    return cliError.exitCode;
  }
}

/** Determine whether startup logo should be printed for this invocation. */
export function shouldPrintGenesisLogo(argv: string[], isTTY: boolean): boolean {
  if (!isTTY) {
    return false;
  }
  return !hasMachineOutputFlags(argv);
}

/** Detect command-line flags that indicate machine-readable output is requested. */
function hasMachineOutputFlags(argv: string[]): boolean {
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (!arg) {
      continue;
    }
    if (arg === '--json') {
      return true;
    }
    if (arg === '--format') {
      const value = argv[index + 1];
      if (isMachineFormat(value)) {
        return true;
      }
      continue;
    }
    if (arg.startsWith('--format=')) {
      const value = arg.slice('--format='.length);
      if (isMachineFormat(value)) {
        return true;
      }
    }
  }
  return false;
}

/** Check if a format value indicates machine-safe output mode. */
function isMachineFormat(value: string | undefined): boolean {
  if (!value) {
    return false;
  }
  const normalized = value.toLowerCase();
  return normalized === 'json' || normalized === 'ado';
}

/** Register a command after applying common global-style flags to it and nested subcommands. */
function registerCommand(program: Command, command: Command): void {
  addCommonFlags(command);
  for (const child of command.commands) {
    addCommonFlags(child);
  }
  program.addCommand(command);
}

/** Add shared UI flags to a command while avoiding duplicate long-option declarations. */
function addCommonFlags(command: Command): void {
  addOptionIfMissing(command, '--no-color', () =>
    command.option('--no-color', 'Disable colored output'),
  );
  addOptionIfMissing(command, '--quiet', () =>
    command.option('-q, --quiet', 'Suppress non-essential command output'),
  );
  addOptionIfMissing(command, '--verbose', () =>
    command.option('-v, --verbose', 'Enable verbose diagnostics'),
  );
  addOptionIfMissing(command, '--json', () =>
    command.option('--json', 'Emit structured JSON output when supported by the command'),
  );
}

/** Add an option only when the target command does not already declare the same long option. */
function addOptionIfMissing(
  command: Command,
  longOption: string,
  addOption: () => Command,
): void {
  const alreadyPresent = command.options.some((option) => option.long === longOption);
  if (!alreadyPresent) {
    addOption();
  }
}

/** Configure UI modules from command options before command action logic begins. */
function configureUiRuntime(command: Command): void {
  const opts = readOptionsWithGlobals(command);
  const format = readStringOption(opts.format);
  const machineOutput =
    format === 'json' ||
    format === 'ado' ||
    opts.json === true ||
    !process.stdout.isTTY;

  configureTheme({
    noColor: opts.noColor === true,
    machineOutput,
    isTTY: Boolean(process.stdout.isTTY),
  });
  configureSymbols({ forceAscii: true });
  configurePrinter({
    quiet: opts.quiet === true,
    verbose: opts.verbose === true,
  });
}

/** Read local and inherited options from a command in a Commander-compatible way. */
function readOptionsWithGlobals(command: Command): Record<string, unknown> {
  const commandWithGlobalReader = command as Command & {
    optsWithGlobals?: () => Record<string, unknown>;
  };
  if (typeof commandWithGlobalReader.optsWithGlobals === 'function') {
    return commandWithGlobalReader.optsWithGlobals();
  }
  return command.opts();
}

/** Normalize option values into lowercase string form when present. */
function readStringOption(value: unknown): string {
  return typeof value === 'string' ? value.toLowerCase() : '';
}

/** Determine whether this module was invoked as the process entrypoint. */
function isEntrypoint(): boolean {
  const argvPath = process.argv[1];
  if (!argvPath) {
    return false;
  }
  // Resolve symlinks so the check works when the CLI is launched via a `pnpm
  // link --global` / `npm link` symlinked bin wrapper. Node resolves symlinks
  // for `import.meta.url` but leaves `process.argv[1]` as the symlink path,
  // so a naive equality check would miss.
  let resolvedArgv = argvPath;
  try {
    resolvedArgv = realpathSync(argvPath);
  } catch {
    /* path may not exist on disk in some test harnesses — fall back to raw value */
  }
  return import.meta.url === pathToFileURL(resolvedArgv).href;
}

if (isEntrypoint()) {
  configureTheme({ isTTY: Boolean(process.stdout.isTTY) });
  configureSymbols({ forceAscii: true });
  configurePrinter();
  runGenesisCli(process.argv)
    .then((exitCode) => {
      process.exitCode = exitCode;
    })
    .catch((error) => {
      const cliError = error instanceof CliError ? error : new CliError(String(error));
      process.stderr.write(`${renderError(cliError)}\n`);
      process.exitCode = cliError.exitCode;
    });
}
