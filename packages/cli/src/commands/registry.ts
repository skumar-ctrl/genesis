import { Command } from 'commander';
import inquirer from 'inquirer';
import { homedir } from 'os';
import { join } from 'path';
import { existsSync, readFileSync, writeFileSync } from 'fs';
import { getPrinter } from '../ui/printer.js';
import { c } from '../ui/theme.js';
import { getSymbols } from '../ui/symbols.js';
import { CliError, renderError } from '../ui/errors.js';

/**
 * The canonical Azure Artifacts feed where the ITS chassis and its sibling
 * `@its/*` packages live. The same URL is also written into every scaffolded
 * project's committed `.npmrc` so that `pnpm install` knows where to fetch
 * from. Personal credentials are *not* stored here — they live in the user's
 * `~/.npmrc` and are managed by this command.
 */
export const DEFAULT_ITS_REGISTRY_URL =
  'https://pkgs.dev.azure.com/ITS-Enterprise/ITSDev/_packaging/ITS.Chassislibs/npm/registry/';

const AZURE_DEVOPS_HOST = 'pkgs.dev.azure.com';

export interface RegistryAuthSnapshot {
  /** Absolute path to the file (~/.npmrc or ./.npmrc) being reported on. */
  sourceFile: string;
  /** Does the file exist? */
  fileExists: boolean;
  /**
   * For `~/.npmrc`: whether any auth token is present for the canonical
   * registry. For `./.npmrc`: whether a `registry=` line points at it.
   */
  registryUrl?: string;
  /** True if an `_authToken=` line exists for the registry URL. */
  hasToken: boolean;
}

export interface RegistryLocation {
  /** Absolute path to the .npmrc file. */
  path: string;
  /** Human label: "user" or "project". */
  scope: 'user' | 'project';
}

/** Build the `genesis registry` command tree. */
export function buildRegistryCommand(): Command {
  const command = new Command('registry').description(
    'Manage npm registry auth for the ITS Azure Artifacts feed',
  );

  command
    .command('status')
    .description('Show current registry configuration and auth state')
    .action(function statusAction(this: Command) {
      const opts = readOptionsWithGlobals(this);
      try {
        const registryUrl = readStringOption(opts.registryUrl) || DEFAULT_ITS_REGISTRY_URL;
        const user = inspectFile(getUserNpmrcPath(), registryUrl);
        const project = inspectFile(getProjectNpmrcPath(), registryUrl);
        if (opts.json === true) {
          getPrinter().raw(
            `${JSON.stringify({ registryUrl, user, project }, null, 2)}\n`,
          );
          return;
        }
        renderStatus(registryUrl, user, project);
      } catch (error) {
        getPrinter().rawError(
          `${renderError(error, { verbose: opts.verbose === true })}\n`,
        );
        process.exitCode = 2;
      }
    });

  command
    .command('login')
    .description(
      'Save an Azure DevOps PAT for the ITS feed in ~/.npmrc (or ./.npmrc with --project-scope)',
    )
    .option('--token <token>', 'Azure DevOps PAT (with Packaging Read scope)')
    .option(
      '--registry-url <url>',
      'Override the default ITS feed URL',
      DEFAULT_ITS_REGISTRY_URL,
    )
    .option('--project-scope', 'Write to ./.npmrc instead of ~/.npmrc')
    .option('--yes', 'Skip confirmation prompt')
    .action(async function loginAction(this: Command) {
      const opts = readOptionsWithGlobals(this) as {
        token?: string;
        registryUrl?: string;
        projectScope?: boolean;
        yes?: boolean;
        verbose?: boolean;
      };
      try {
        const registryUrl = opts.registryUrl ?? DEFAULT_ITS_REGISTRY_URL;
        const target: RegistryLocation = opts.projectScope
          ? { path: getProjectNpmrcPath(), scope: 'project' }
          : { path: getUserNpmrcPath(), scope: 'user' };

        const token = await resolveToken(opts.token);

        if (!opts.yes && process.stdout.isTTY) {
          const { confirmed } = await inquirer.prompt<{ confirmed: boolean }>([
            {
              type: 'confirm',
              name: 'confirmed',
              message: `Write auth for ${registryUrl} to ${target.path}?`,
              default: true,
            },
          ]);
          if (!confirmed) {
            getPrinter().warn('Login cancelled.');
            return;
          }
        }

        writeAuthLines({ target, registryUrl, token });
        getPrinter().success(`Saved auth for ${registryUrl} in ${target.path}.`);
        getPrinter().info(
          'Run `pnpm install` from a scaffolded project to verify (the project-level `.npmrc` points pnpm at the feed).',
        );
      } catch (error) {
        getPrinter().rawError(
          `${renderError(error, { verbose: opts.verbose === true })}\n`,
        );
        process.exitCode = 2;
      }
    });

  command
    .command('logout')
    .description('Remove ITS Azure Artifacts auth lines')
    .option(
      '--registry-url <url>',
      'Override the default ITS feed URL',
      DEFAULT_ITS_REGISTRY_URL,
    )
    .option('--project-scope', 'Operate on ./.npmrc instead of ~/.npmrc')
    .option('--yes', 'Skip confirmation prompt')
    .action(async function logoutAction(this: Command) {
      const opts = readOptionsWithGlobals(this) as {
        registryUrl?: string;
        projectScope?: boolean;
        yes?: boolean;
        verbose?: boolean;
      };
      try {
        const registryUrl = opts.registryUrl ?? DEFAULT_ITS_REGISTRY_URL;
        const target: RegistryLocation = opts.projectScope
          ? { path: getProjectNpmrcPath(), scope: 'project' }
          : { path: getUserNpmrcPath(), scope: 'user' };

        if (!existsSync(target.path)) {
          getPrinter().info(`Nothing to do — ${target.path} does not exist.`);
          return;
        }
        if (!opts.yes && process.stdout.isTTY) {
          const { confirmed } = await inquirer.prompt<{ confirmed: boolean }>([
            {
              type: 'confirm',
              name: 'confirmed',
              message: `Remove auth lines for ${registryUrl} from ${target.path}?`,
              default: false,
            },
          ]);
          if (!confirmed) {
            getPrinter().warn('Logout cancelled.');
            return;
          }
        }
        const removed = removeAuthLines(target.path, registryUrl);
        if (removed === 0) {
          getPrinter().info(
            `No matching entries found in ${target.path}.`,
          );
        } else {
          getPrinter().success(
            `Removed ${removed} line(s) from ${target.path}.`,
          );
        }
      } catch (error) {
        getPrinter().rawError(
          `${renderError(error, { verbose: opts.verbose === true })}\n`,
        );
        process.exitCode = 2;
      }
    });

  return command;
}

/** Path to the user-level ~/.npmrc. */
export function getUserNpmrcPath(): string {
  return join(homedir(), '.npmrc');
}

/** Path to ./.npmrc in the current working directory. */
export function getProjectNpmrcPath(): string {
  return join(process.cwd(), '.npmrc');
}

/**
 * Build an Azure Artifacts npm registry URL from org/project/feed names.
 * Supports both project-scoped feeds (`/<org>/<project>/_packaging/<feed>/...`)
 * and org-scoped feeds (omit `project`).
 */
export function buildAzureRegistryUrl(
  org: string,
  feed: string,
  project?: string,
): string {
  const middle = project ? `${org}/${project}` : org;
  return `https://${AZURE_DEVOPS_HOST}/${middle}/_packaging/${feed}/npm/registry/`;
}

/**
 * Inspect a `.npmrc` file and return what's relevant for one registry URL:
 * is there a matching `_authToken=` line, and (for project files) is the URL
 * configured as the default `registry=` (or scoped) entry.
 */
export function inspectFile(filePath: string, registryUrl: string): RegistryAuthSnapshot {
  const result: RegistryAuthSnapshot = {
    sourceFile: filePath,
    fileExists: existsSync(filePath),
    hasToken: false,
  };
  if (!result.fileExists) return result;

  const content = readFileSync(filePath, 'utf-8');
  const hostPath = stripScheme(registryUrl);
  const hostPathNoRegistry = hostPath.replace(/\/registry\/?$/, '');
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#') || line.startsWith(';')) continue;
    if (line.startsWith(`${hostPath}:_authToken=`)) result.hasToken = true;
    if (line.startsWith(`${hostPathNoRegistry}/:_authToken=`)) result.hasToken = true;
    if (line === `registry=${registryUrl}`) result.registryUrl = registryUrl;
    if (line.endsWith(`:registry=${registryUrl}`)) result.registryUrl = registryUrl;
  }
  return result;
}

/**
 * Check whether the user (or project) `.npmrc` has a token for `registryUrl`.
 * Used by scaffold preflight to decide whether `pnpm install` would succeed.
 */
export function isAuthConfigured(registryUrl: string = DEFAULT_ITS_REGISTRY_URL): boolean {
  const user = inspectFile(getUserNpmrcPath(), registryUrl);
  const project = inspectFile(getProjectNpmrcPath(), registryUrl);
  return user.hasToken || project.hasToken;
}

interface WriteAuthOptions {
  target: RegistryLocation;
  registryUrl: string;
  token: string;
}

/**
 * Write/replace the `_authToken` lines for `registryUrl` in the given file.
 * Other contents are preserved. Re-running with a new token replaces stale
 * lines — never duplicates.
 */
export function writeAuthLines(opts: WriteAuthOptions): void {
  const existing = existsSync(opts.target.path)
    ? readFileSync(opts.target.path, 'utf-8')
    : '';
  const filtered = filterOutAuthLines(existing, opts.registryUrl);

  // Azure Artifacts accepts a base64-encoded PAT. If the user pasted a raw
  // PAT we encode it; if it already looks base64-encoded we leave it alone.
  const encoded = encodeTokenForNpmrc(opts.token);
  const hostPath = stripScheme(opts.registryUrl);
  const hostPathNoRegistry = hostPath.replace(/\/registry\/?$/, '');
  const lines = [
    `${hostPath}:_authToken=${encoded}`,
    `${hostPathNoRegistry}/:_authToken=${encoded}`,
  ];

  const block = `${filtered.trimEnd()}\n${lines.join('\n')}\n`;
  writeFileSync(opts.target.path, block, { encoding: 'utf-8' });
}

/**
 * Remove all `_authToken` lines matching `registryUrl` from the given file.
 * Returns the count removed.
 */
export function removeAuthLines(filePath: string, registryUrl: string): number {
  if (!existsSync(filePath)) return 0;
  const content = readFileSync(filePath, 'utf-8');
  const before = content.split(/\r?\n/).length;
  const filtered = filterOutAuthLines(content, registryUrl);
  const after = filtered.split(/\r?\n/).length;
  if (before === after) return 0;
  writeFileSync(filePath, filtered, { encoding: 'utf-8' });
  return before - after;
}

function filterOutAuthLines(content: string, registryUrl: string): string {
  const hostPath = stripScheme(registryUrl);
  const hostPathNoRegistry = hostPath.replace(/\/registry\/?$/, '');
  const kept: string[] = [];
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (line.startsWith(`${hostPath}:_authToken=`)) continue;
    if (line.startsWith(`${hostPathNoRegistry}/:_authToken=`)) continue;
    kept.push(rawLine);
  }
  return kept.join('\n');
}

function stripScheme(url: string): string {
  return url.replace(/^https?:/, '');
}

async function resolveToken(provided?: string): Promise<string> {
  if (provided && provided.trim().length > 0) return provided.trim();
  if (!process.stdin.isTTY) {
    throw new CliError(
      'Token not provided and stdin is not a TTY.',
      {
        hint: 'Pass --token explicitly, e.g.: genesis registry login --token $env:AZURE_DEVOPS_PAT --yes',
      },
    );
  }
  const answers = await inquirer.prompt<{ token: string }>([
    {
      type: 'password',
      name: 'token',
      mask: '*',
      message: 'Azure DevOps PAT (scope=Packaging Read):',
      validate: (v: string): true | string =>
        v.trim().length > 0 ? true : 'Token is required.',
    },
  ]);
  return answers.token.trim();
}

function encodeTokenForNpmrc(token: string): string {
  if (/^[A-Za-z0-9+/=]{40,}$/.test(token)) return token;
  return Buffer.from(token, 'utf-8').toString('base64');
}

function readOptionsWithGlobals(command: Command): Record<string, unknown> {
  const withGlobals = command as Command & {
    optsWithGlobals?: () => Record<string, unknown>;
  };
  if (typeof withGlobals.optsWithGlobals === 'function') {
    return withGlobals.optsWithGlobals();
  }
  return command.opts();
}

function readStringOption(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

function renderStatus(
  registryUrl: string,
  user: RegistryAuthSnapshot,
  project: RegistryAuthSnapshot,
): void {
  const printer = getPrinter();
  const symbols = getSymbols();

  printer.header('Registry Status');
  printer.keyValue('Registry', c.bold(registryUrl));
  printer.blankLine();

  printer.sectionHeader('User (~/.npmrc)');
  printer.keyValue('File', user.sourceFile);
  printer.keyValue('Exists', user.fileExists ? 'yes' : 'no');
  printer.keyValue('Auth token', user.hasToken ? c.ok('present') : c.muted('absent'));
  printer.blankLine();

  printer.sectionHeader('Project (./.npmrc)');
  printer.keyValue('File', project.sourceFile);
  printer.keyValue('Exists', project.fileExists ? 'yes' : 'no');
  printer.keyValue('Registry ptr', project.registryUrl ? c.ok('configured') : c.muted('absent'));
  printer.keyValue('Auth token', project.hasToken ? c.ok('present') : c.muted('absent'));
  printer.blankLine();

  printer.divider();
  const authed = user.hasToken || project.hasToken;
  if (authed) {
    printer.line(`${c.ok(symbols.success)} Authenticated ${c.muted('—')} pnpm install will succeed.`);
  } else {
    printer.warn('No auth token found. Run `genesis registry login` to configure.');
  }
}
