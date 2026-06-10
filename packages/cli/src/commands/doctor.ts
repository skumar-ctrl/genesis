import { existsSync } from 'fs';
import { join, resolve } from 'path';
import { promisify } from 'util';
import { execFile } from 'child_process';
import { Command } from 'commander';
import { loadPlugins } from '@genesis/engine';
import { CliError, renderError, toCliError } from '../ui/errors.js';
import { getPrinter } from '../ui/printer.js';
import { getSymbols } from '../ui/symbols.js';
import { c } from '../ui/theme.js';

const execFileAsync = promisify(execFile);

export type DoctorCheckStatus = 'pass' | 'fail' | 'warn';

export interface DoctorCheckResult {
  id: string;
  name: string;
  status: DoctorCheckStatus;
  details: string;
  hint?: string;
}

export interface DoctorRunOptions {
  projectRoot: string;
  format: 'text' | 'json';
}

export interface DoctorRunResult {
  checks: DoctorCheckResult[];
  output: string;
  exitCode: 0 | 1;
}

/** Run doctor checks and return formatted output with CLI exit code. */
export async function runDoctor(options: DoctorRunOptions): Promise<DoctorRunResult> {
  const projectRoot = resolve(options.projectRoot);
  const checks: DoctorCheckResult[] = [
    evaluateNodeVersionCheck(),
    await evaluateCommandCheck('pnpm', 'pnpm is available in PATH'),
    await evaluateCommandCheck('git', 'git is available in PATH'),
    evaluateFilePresenceCheck(
      'config-file',
      'genesis.config.yml present',
      join(projectRoot, 'genesis.config.yml'),
    ),
    evaluateFilePresenceCheck(
      'sam-template',
      'template.yaml present',
      join(projectRoot, 'template.yaml'),
      { warnOnly: true },
    ),
    evaluateFilePresenceCheck(
      'openapi-doc',
      'docs/openapi.yaml present',
      join(projectRoot, 'docs', 'openapi.yaml'),
      { warnOnly: true },
    ),
    await evaluatePluginLoadCheck(projectRoot),
    evaluateColorSupportCheck(),
  ];

  const exitCode = evaluateDoctorExitCode(checks);
  const output = options.format === 'json'
    ? JSON.stringify({ checks, exitCode }, null, 2)
    : renderDoctorText(checks, exitCode);

  return { checks, output, exitCode };
}

/** Build Commander command for `genesis doctor`. */
export function buildDoctorCommand(): Command {
  return new Command('doctor')
    .description('Check local Genesis CLI environment readiness')
    .option('--path <path>', 'Project root for readiness checks', process.cwd())
    .option('--json', 'Output structured JSON', false)
    .action(async (options: { path: string; json?: boolean; verbose?: boolean }) => {
      const printer = getPrinter();
      try {
        const result = await runDoctor({
          projectRoot: options.path,
          format: options.json ? 'json' : 'text',
        });
        printer.raw(`${result.output}\n`);
        process.exitCode = result.exitCode;
      } catch (error) {
        const cliError = toCliError(error);
        printer.rawError(`${renderError(cliError, { verbose: options.verbose })}\n`);
        process.exitCode = cliError.exitCode;
      }
    });
}

/** Compute doctor exit code from collected check statuses. */
export function evaluateDoctorExitCode(checks: DoctorCheckResult[]): 0 | 1 {
  return checks.some((check) => check.status === 'fail') ? 1 : 0;
}

/** Render doctor output in text mode with icons, grouped sections, and formatted hints. */
export function renderDoctorText(checks: DoctorCheckResult[], exitCode: 0 | 1): string {
  const symbols = getSymbols();
  const sections: string[] = [];

  sections.push(c.bold('Environment Checks'));
  sections.push(c.muted(symbols.divider.repeat(50)));
  sections.push('');

  for (const check of checks) {
    const icon = colorizeStatusIcon(check.status);
    const detail = c.muted(check.details);
    sections.push(`  ${icon}  ${check.name}  ${detail}`);
  }

  const hints = checks.filter((check) => Boolean(check.hint));
  if (hints.length > 0) {
    sections.push('');
    sections.push(c.bold('Hints'));
    sections.push(c.muted(symbols.divider.repeat(50)));
    for (const check of hints) {
      sections.push(`  ${c.muted(symbols.pointer)} ${c.dim(check.name)}: ${check.hint}`);
    }
  }

  sections.push('');
  sections.push(c.muted(symbols.divider.repeat(50)));
  const summary = exitCode === 0
    ? `${c.ok(symbols.success)} Doctor checks passed.`
    : `${c.error(symbols.error)} Doctor found blocking issues.`;
  sections.push(summary);

  return sections.join('\n');
}

/** Evaluate the running Node.js version requirement for Genesis CLI. */
function evaluateNodeVersionCheck(): DoctorCheckResult {
  const majorVersion = Number.parseInt(process.versions.node.split('.')[0] ?? '0', 10);
  if (majorVersion >= 20) {
    return {
      id: 'node-version',
      name: 'Node.js >= 20',
      status: 'pass',
      details: `Detected v${process.versions.node}`,
    };
  }

  return {
    id: 'node-version',
    name: 'Node.js >= 20',
    status: 'fail',
    details: `Detected v${process.versions.node}`,
    hint: 'Upgrade Node.js to v20 or newer.',
  };
}

/** Evaluate whether an external command can be resolved on PATH. */
async function evaluateCommandCheck(command: string, name: string): Promise<DoctorCheckResult> {
  const available = await isCommandAvailable(command);
  if (available) {
    return {
      id: `command-${command}`,
      name,
      status: 'pass',
      details: `${command} found`,
    };
  }

  return {
    id: `command-${command}`,
    name,
    status: 'fail',
    details: `${command} not found`,
    hint: `Install ${command} and ensure it is on PATH.`,
  };
}

/** Evaluate whether key repository files are present. */
function evaluateFilePresenceCheck(
  id: string,
  name: string,
  path: string,
  options: { warnOnly?: boolean } = {},
): DoctorCheckResult {
  if (existsSync(path)) {
    return {
      id,
      name,
      status: 'pass',
      details: path,
    };
  }

  return {
    id,
    name,
    status: options.warnOnly ? 'warn' : 'fail',
    details: `${path} is missing`,
    hint: options.warnOnly
      ? 'Create this file if your service requires it.'
      : 'Run `genesis config init` to bootstrap configuration.',
  };
}

/** Evaluate whether Genesis plugins can be loaded for the target project root. */
async function evaluatePluginLoadCheck(projectRoot: string): Promise<DoctorCheckResult> {
  try {
    const plugins = await loadPlugins(projectRoot);
    if (plugins.rules.length > 0) {
      return {
        id: 'plugin-load',
        name: 'Genesis plugins loaded',
        status: 'pass',
        details: `${plugins.rules.length} rule(s) available`,
      };
    }

    return {
      id: 'plugin-load',
      name: 'Genesis plugins loaded',
      status: 'fail',
      details: 'No rules loaded',
      hint: 'Verify @genesis/standards-core is installed and resolvable.',
    };
  } catch (error) {
    throw new CliError('Doctor plugin check failed.', {
      hint: String(error),
    });
  }
}

/** Evaluate whether terminal supports ANSI colors for human-readable output. */
function evaluateColorSupportCheck(): DoctorCheckResult {
  if (process.stdout.isTTY) {
    return {
      id: 'color-support',
      name: 'Terminal color support',
      status: 'pass',
      details: 'TTY detected',
    };
  }

  return {
    id: 'color-support',
    name: 'Terminal color support',
    status: 'warn',
    details: 'Non-TTY output detected',
    hint: 'Color output is disabled in non-interactive contexts.',
  };
}

/** Resolve command availability using platform-appropriate lookup commands. */
async function isCommandAvailable(command: string): Promise<boolean> {
  try {
    if (process.platform === 'win32') {
      await execFileAsync('where', [command]);
    } else {
      await execFileAsync('which', [command]);
    }
    return true;
  } catch {
    return false;
  }
}

/** Apply status icon mapping for doctor check results. */
function colorizeStatusIcon(status: DoctorCheckStatus): string {
  const symbols = getSymbols();
  if (status === 'pass') {
    return c.ok(symbols.check);
  }
  if (status === 'warn') {
    return c.warn(symbols.warn);
  }
  return c.error(symbols.cross);
}
