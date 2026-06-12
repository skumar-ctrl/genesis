import { Command } from 'commander';
import inquirer from 'inquirer';
import { sync as runCodegenSync } from '@genesis/codegen';
import { loadConfig, resolveSyncConfig } from '@genesis/engine';
import { GenesisAwsLambdaProject } from '@genesis/projen-genesis';
import { spawn } from 'child_process';
import { readdir, readFile } from 'fs/promises';
import { join, relative, resolve } from 'path';
import { getPrinter } from '../ui/printer.js';
import { withSpinner } from '../ui/spinner.js';
import { renderError } from '../ui/errors.js';
import { getSymbols } from '../ui/symbols.js';
import {
  DEFAULT_ITS_REGISTRY_URL,
  getUserNpmrcPath,
  isAuthConfigured,
  writeAuthLines,
} from './registry.js';

const SERVICE_NAME_MIN_LENGTH = 3;
const SERVICE_NAME_MAX_LENGTH = 40;
const SERVICE_NAME_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export interface ScaffoldServiceOptions {
  serviceName: string;
  targetDir: string;
  region: string;
  dryRun: boolean;
  runSync?: boolean;
}

export interface ScaffoldServiceResult {
  fileCount: number;
  files: string[];
  targetDir: string;
  syncApplied: boolean;
  /** Set when `pnpm install` ran and failed. Scaffold output is still valid. */
  installError?: string;
  /** Set when `pnpm install` was deliberately skipped (e.g. missing @its auth). */
  installSkipped?: boolean;
}

/** Validate service name against genesis scaffold rules. */
export function validateServiceName(serviceName: string): boolean {
  const length = serviceName.length;
  if (length < SERVICE_NAME_MIN_LENGTH || length > SERVICE_NAME_MAX_LENGTH) {
    return false;
  }

  return SERVICE_NAME_PATTERN.test(serviceName);
}

/** Synthesize a compliant service to target directory and optionally install dependencies. */
export async function scaffoldService(
  options: ScaffoldServiceOptions,
): Promise<ScaffoldServiceResult> {
  const project = new GenesisAwsLambdaProject({
    serviceName: options.serviceName,
    defaultReleaseBranch: 'main',
    outdir: options.targetDir,
    awsRegion: options.region,
  });

  const originalDisablePost = process.env.PROJEN_DISABLE_POST;
  process.env.PROJEN_DISABLE_POST = '1';
  try {
    project.synth();
  } finally {
    if (originalDisablePost === undefined) {
      delete process.env.PROJEN_DISABLE_POST;
    } else {
      process.env.PROJEN_DISABLE_POST = originalDisablePost;
    }
  }
  const syncApplied = !options.dryRun && options.runSync !== false;
  if (syncApplied) {
    await runInitialSync(options.targetDir);
  }
  const files = await listFiles(options.targetDir);

  let installError: string | undefined;
  let installSkipped = false;
  if (!options.dryRun) {
    const usesPrivateScope = await projectUsesPrivateScope(options.targetDir);
    if (usesPrivateScope && !isAuthConfigured()) {
      // Don't run pnpm install — we know it will fail without ITS feed auth.
      installSkipped = true;
    } else {
      try {
        await runPnpmInstall(options.targetDir);
      } catch (err) {
        installError = err instanceof Error ? err.message : String(err);
      }
    }
  }

  return {
    fileCount: files.length,
    files,
    targetDir: options.targetDir,
    syncApplied,
    installError,
    installSkipped,
  };
}

/** Read the scaffolded package.json and report whether it has any @its/* deps. */
async function projectUsesPrivateScope(targetDir: string): Promise<boolean> {
  try {
    const raw = await readFile(join(targetDir, 'package.json'), 'utf-8');
    const pkg = JSON.parse(raw) as {
      dependencies?: Record<string, string>;
      devDependencies?: Record<string, string>;
      peerDependencies?: Record<string, string>;
    };
    const all = {
      ...pkg.dependencies,
      ...pkg.devDependencies,
      ...pkg.peerDependencies,
    };
    return Object.keys(all).some((name) => name.startsWith('@its/'));
  } catch {
    return false;
  }
}

/** Build the `genesis scaffold` command. */
export function buildScaffoldCommand(): Command {
  const command = new Command('scaffold')
    .description('Scaffold a new Genesis-compliant service')
    .argument('[serviceName]', 'Service name in kebab-case')
    .option('--region <region>', 'AWS region for generated template', 'eu-west-1')
    .option('--dir <dir>', 'Output directory (default: <cwd>/<serviceName>)')
    .option('--dry-run', 'Synthesize files only; skip pnpm install', false)
    .option('--no-sync', 'Skip post-scaffold sync generation', false)
    .option('--yes', 'Skip interactive confirmation before writing files', false)
    .action(
      async (
        providedServiceName: string | undefined,
        options: {
          region: string;
          dir?: string;
          dryRun: boolean;
          sync: boolean;
          yes: boolean;
          quiet?: boolean;
          verbose?: boolean;
        },
      ) => {
        const printer = getPrinter();
        try {
          const serviceName = await resolveServiceName(providedServiceName);
          if (!validateServiceName(serviceName)) {
            printer.error('Invalid serviceName. Use kebab-case, lowercase only, 3-40 chars.');
            process.exitCode = 1;
            return;
          }

          const targetDir = resolve(options.dir ?? join(process.cwd(), serviceName));
          if (shouldPromptForScaffoldConfirmation({ yes: options.yes })) {
            const confirmed = await confirmScaffoldOperation(serviceName, targetDir);
            if (!confirmed) {
              printer.warn('Scaffold cancelled.');
              process.exitCode = 0;
              return;
            }
          }

          // Pre-flight: scaffolded projects pull `@its/chassislibs` from the
          // private Azure Artifacts feed. If we know the user has no auth set
          // up, offer to run the registry login flow now, before the install
          // step inside scaffoldService() can silently skip.
          if (!options.dryRun) {
            await maybeRunRegistryLoginPreflight({ yes: options.yes });
          }

          const result = await withSpinner(
            'Scaffolding Genesis service...',
            async () =>
              await scaffoldService({
                serviceName,
                targetDir,
                region: options.region,
                dryRun: options.dryRun,
                runSync: options.sync,
              }),
            { quiet: options.quiet },
          );

          printer.success(`Scaffolded @its/${serviceName} at ${result.targetDir}`);
          if (options.dryRun) {
            printer.info('Dry-run enabled: skipped dependency install.');
          }
          printer.info(`Created ${result.fileCount} files.`);
          if (!options.quiet) {
            for (const file of result.files) {
              printer.line(`${getSymbols().bullet} ${file}`);
            }
          }
          if (result.installSkipped) {
            printer.warn(
              'Skipped `pnpm install` — no Azure Artifacts auth configured for the @its scope.',
            );
            printer.blankLine();
            printer.sectionHeader('Next Steps');
            printer.numberedList([
              'genesis registry login         # configure once, persists in ~/.npmrc',
              `cd ${result.targetDir}`,
              'pnpm install',
              'pnpm build',
              'genesis validate .',
              'genesis sync --check',
            ]);
            process.exitCode = 0;
          } else if (result.installError) {
            printer.warn('Dependency install failed (files were still scaffolded successfully):');
            printer.indent(result.installError, 1);
            printer.blankLine();
            printer.sectionHeader('Next Steps');
            printer.numberedList([
              `cd ${result.targetDir}`,
              'genesis registry login    # if failure was missing @its/* auth',
              'pnpm install',
            ]);
            process.exitCode = 0;
          } else {
            if (!options.dryRun) {
              printer.blankLine();
              printer.sectionHeader('Next Steps');
              printer.numberedList([
                `cd ${result.targetDir}`,
                'pnpm build',
                'genesis validate .',
                'genesis sync --check',
              ]);
            }
            process.exitCode = 0;
          }
        } catch (error) {
          printer.rawError(`${renderError(error, { verbose: options.verbose })}\n`);
          process.exitCode = 2;
        }
      },
    );

  return command;
}

async function runInitialSync(projectRoot: string): Promise<void> {
  const loadedConfig = await loadConfig(projectRoot);
  const syncConfig = {
    ...resolveSyncConfig(loadedConfig.config),
    enabled: true,
  };

  const report = await runCodegenSync({
    projectRoot,
    mode: 'apply',
    config: syncConfig,
    force: true,
  });
  const errorDiagnostics = report.diagnostics.filter((diagnostic) => diagnostic.severity === 'error');
  if (errorDiagnostics.length > 0) {
    throw new Error(`Post-scaffold sync failed: ${errorDiagnostics[0]!.message}`);
  }
}
/**
 * If scaffolded projects pull `@its/*` deps and the user has no Azure
 * Artifacts auth set up, prompt for a PAT and write it to `~/.npmrc`. The
 * registry URL itself is fixed (the canonical ITS feed) — the user only ever
 * needs to provide their personal token. On non-TTY (or with --yes) we skip
 * the prompt entirely; scaffoldService() will then skip pnpm install with a
 * clear next-steps message.
 */
async function maybeRunRegistryLoginPreflight(options: { yes: boolean }): Promise<void> {
  if (isAuthConfigured()) return;
  if (options.yes || !process.stdout.isTTY || !process.stdin.isTTY) return;

  const printer = getPrinter();
  printer.info('Scaffolded projects pull packages from the ITS Azure Artifacts feed:');
  printer.line(`  ${DEFAULT_ITS_REGISTRY_URL}`);

  const { setupNow } = await inquirer.prompt<{ setupNow: boolean }>([
    {
      type: 'confirm',
      name: 'setupNow',
      message:
        'No auth token found in ~/.npmrc. Save one now (one prompt — your Azure DevOps PAT)?',
      default: true,
    },
  ]);
  if (!setupNow) {
    printer.info(
      'Skipping. `pnpm install` will be skipped — re-run later with `genesis registry login`.',
    );
    return;
  }

  const { token } = await inquirer.prompt<{ token: string }>([
    {
      type: 'password',
      name: 'token',
      mask: '*',
      message: 'Azure DevOps PAT (scope=Packaging Read):',
      validate: (v: string): true | string =>
        v.trim().length > 0 ? true : 'Token is required.',
    },
  ]);

  writeAuthLines({
    target: { path: getUserNpmrcPath(), scope: 'user' },
    registryUrl: DEFAULT_ITS_REGISTRY_URL,
    token: token.trim(),
  });
  printer.success(`Saved auth in ${getUserNpmrcPath()}.`);
}

async function resolveServiceName(providedServiceName: string | undefined): Promise<string> {
  if (providedServiceName) {
    return providedServiceName;
  }

  const answers = await inquirer.prompt<{ serviceName: string }>([
    {
      type: 'input',
      name: 'serviceName',
      message: 'Service name (kebab-case):',
      validate: (value: string): true | string =>
        validateServiceName(value)
          ? true
          : 'Use kebab-case, lowercase only, 3-40 chars.',
    },
  ]);

  return answers.serviceName;
}

/** Determine whether scaffold execution should ask for interactive confirmation. */
export function shouldPromptForScaffoldConfirmation(options: {
  yes: boolean;
  isTTY?: boolean;
}): boolean {
  if (options.yes) {
    return false;
  }
  return options.isTTY ?? isInteractiveTTY();
}

/** Prompt user confirmation before writing scaffold output files. */
async function confirmScaffoldOperation(serviceName: string, targetDir: string): Promise<boolean> {
  const answers = await inquirer.prompt<{ confirmed: boolean }>([
    {
      type: 'confirm',
      name: 'confirmed',
      message: `Scaffold @its/${serviceName} into ${targetDir}?`,
      default: false,
    },
  ]);
  return answers.confirmed;
}

/** Check whether the current terminal can support interactive prompts. */
function isInteractiveTTY(): boolean {
  return Boolean(process.stdin.isTTY) && Boolean(process.stdout.isTTY);
}

/**
 * Run `pnpm install` in the target directory.
 *
 * Uses `spawn` with `shell: true` so the OS resolves the command via PATHEXT
 * on Windows (where pnpm ships as `pnpm.CMD` / `pnpm.ps1`, not `pnpm.exe`).
 * Without `shell: true`, `child_process` would look for a literal `pnpm`
 * binary and fail with `ENOENT`.
 */
function runPnpmInstall(cwd: string): Promise<void> {
  return new Promise((resolvePromise, reject) => {
    const child = spawn('pnpm', ['install', '--ignore-workspace'], {
      cwd,
      shell: true,
      // Capture rather than inherit — the surrounding spinner already shows
      // progress and we don't want pnpm's output to clobber it.
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let stderr = '';
    child.stderr?.on('data', (chunk: Buffer) => {
      stderr += chunk.toString('utf-8');
    });
    child.on('error', (err: NodeJS.ErrnoException) => {
      if (err.code === 'ENOENT') {
        reject(
          new Error(
            'pnpm not found on PATH. Install pnpm 9+ (https://pnpm.io/installation) or re-run scaffold with --dry-run to skip dependency install.',
          ),
        );
        return;
      }
      reject(err);
    });
    child.on('exit', (code) => {
      if (code === 0) {
        resolvePromise();
      } else {
        reject(new Error(`pnpm install exited with code ${code ?? 'unknown'}: ${stderr.trim()}`));
      }
    });
  });
}

async function listFiles(rootDir: string): Promise<string[]> {
  const files: string[] = [];

  async function walk(dir: string): Promise<void> {
    const entries = await readdir(dir, { withFileTypes: true });
    for (const entry of entries) {
      const fullPath = join(dir, entry.name);
      if (entry.isDirectory()) {
        await walk(fullPath);
      } else if (entry.isFile()) {
        files.push(relative(rootDir, fullPath).replaceAll('\\', '/'));
      }
    }
  }

  await walk(rootDir);
  files.sort();
  return files;
}
