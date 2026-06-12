import { resolve } from 'path';
import { Command } from 'commander';
import inquirer from 'inquirer';
import { sync, type SyncOptions, type SyncReport } from '@genesis/codegen';
import { loadConfig, resolveSyncConfig, type SyncConfig } from '@genesis/engine';
import { renderError } from '../ui/errors.js';
import { getPrinter } from '../ui/printer.js';
import { withSpinner } from '../ui/spinner.js';

export interface RunSyncProjectOptions {
  projectRoot: string;
  mode: SyncOptions['mode'];
  force: boolean;
  emitSdk: boolean;
  config: SyncConfig;
}

function shouldPromptForSyncConfirmation(options: SyncPromptOptions): boolean {
  if (options.yes) {
    return false;
  }
  if (options.mode !== 'apply') {
    return false;
  }
  return options.isTTY ?? false;
}

async function confirmSyncApply(report: SyncReport, force: boolean): Promise<boolean> {
  const reasons: string[] = [];
  if (force) {
    reasons.push('--force');
  }
  if (report.plan.delete.length > 0) {
    reasons.push(`${report.plan.delete.length} delete(s)`);
  }
  if (report.plan.conflicts.length > 0) {
    reasons.push(`${report.plan.conflicts.length} conflict overwrite(s)`);
  }
  const reasonSuffix = reasons.length > 0 ? ` (${reasons.join(', ')})` : '';
  const answers = await inquirer.prompt<{ confirmed: boolean }>([
    {
      type: 'confirm',
      name: 'confirmed',
      message: `Apply sync changes${reasonSuffix}?`,
      default: false,
    },
  ]);
  return answers.confirmed;
}

export interface RunSyncProjectResult {
  report: SyncReport;
  exitCode: 0 | 1;
}

interface SyncPromptOptions {
  yes: boolean;
  mode: SyncOptions['mode'];
  isTTY?: boolean;
}

export async function runSyncProject(options: RunSyncProjectOptions): Promise<RunSyncProjectResult> {
  const report = await sync({
    projectRoot: options.projectRoot,
    mode: options.mode,
    config: options.config,
    force: options.force,
    emitSdk: options.emitSdk,
  });

  const hasErrors = report.diagnostics.some((diagnostic) => diagnostic.severity === 'error');
  const hasDrift =
    report.plan.create.length > 0 ||
    report.plan.update.length > 0 ||
    report.plan.delete.length > 0 ||
    report.plan.conflicts.length > 0;
  const exitCode: 0 | 1 = options.mode === 'check' && (hasErrors || hasDrift) ? 1 : hasErrors ? 1 : 0;

  return { report, exitCode };
}

export function buildSyncCommand(): Command {
  return new Command('sync')
    .description('Generate and reconcile code from docs/openapi.yaml')
    .argument('[path]', 'Project path', process.cwd())
    .option('--check', 'Report drift and exit non-zero without writing files', false)
    .option('--dry-run', 'Show planned changes without writing files', false)
    .option('--force', 'Overwrite managed files that were edited by hand', false)
    .option('--sdk', 'Also emit SDK artifacts when supported', false)
    .option('--yes', 'Reserved for non-interactive confirmations', false)
    .option('--json', 'Emit structured JSON output')
    .action(
      async (
        inputPath: string,
        options: {
          check: boolean;
          dryRun: boolean;
          force: boolean;
          sdk: boolean;
          yes: boolean;
          json?: boolean;
          quiet?: boolean;
          noColor?: boolean;
          verbose?: boolean;
        },
      ) => {
        const printer = getPrinter();
        try {
          const projectRoot = resolve(inputPath);
          const loadedConfig = await loadConfig(projectRoot);
          const syncConfig = resolveSyncConfig(loadedConfig.config);
          if (!syncConfig.enabled && options.json !== true) {
            printer.info('sync is disabled (set sync.enabled: true in genesis.config.yml)');
            process.exitCode = 0;
            return;
          }
          const mode = resolveSyncMode(options.check, options.dryRun);
          const machineOutput = options.json === true || options.noColor === true || !process.stdout.isTTY;
          const shouldPrompt = shouldPromptForSyncConfirmation({
            yes: options.yes,
            mode,
            isTTY: process.stdin.isTTY && process.stdout.isTTY,
          });

          if (shouldPrompt && mode === 'apply') {
            const preview = await runSyncProject({
              projectRoot,
              mode: 'dry-run',
              force: options.force,
              emitSdk: options.sdk,
              config: syncConfig,
            });
            const requiresConfirmation =
              options.force ||
              preview.report.plan.delete.length > 0 ||
              preview.report.plan.conflicts.length > 0;
            if (requiresConfirmation) {
              const confirmed = await confirmSyncApply(preview.report, options.force);
              if (!confirmed) {
                printer.warn('Sync cancelled.');
                process.exitCode = 0;
                return;
              }
            }
          }

          const outcome = await withSpinner(
            'Running genesis sync...',
            async () =>
              await runSyncProject({
                projectRoot,
                mode,
                force: options.force,
                emitSdk: options.sdk,
                config: syncConfig,
              }),
            {
              quiet: options.quiet,
              machineOutput,
              format: options.json === true ? 'json' : 'text',
            },
          );

          if (options.json === true) {
            printer.raw(`${JSON.stringify(outcome.report, null, 2)}\n`);
          } else {
            renderHumanSyncReport(outcome.report);
          }
          process.exitCode = outcome.exitCode;
        } catch (error) {
          printer.rawError(`${renderError(error, { verbose: options.verbose })}\n`);
          process.exitCode = 2;
        }
      },
    );
}

function resolveSyncMode(check: boolean, dryRun: boolean): SyncOptions['mode'] {
  if (check) {
    return 'check';
  }
  if (dryRun) {
    return 'dry-run';
  }
  return 'apply';
}

function renderHumanSyncReport(report: SyncReport): void {
  const printer = getPrinter();
  printer.sectionHeader('Sync summary');
  printer.keyValue('create', String(report.plan.create.length));
  printer.keyValue('update', String(report.plan.update.length));
  printer.keyValue('delete', String(report.plan.delete.length));
  printer.keyValue('unchanged', String(report.plan.unchanged.length));
  printer.keyValue('conflicts', String(report.plan.conflicts.length));
  printer.keyValue('inSync', String(report.inSync));
  printer.keyValue('durationMs', String(report.durationMs));

  if (report.plan.create.length > 0) {
    printer.info('Create:');
    printer.list(report.plan.create);
  }
  if (report.plan.update.length > 0) {
    printer.info('Update:');
    printer.list(report.plan.update);
  }
  if (report.plan.delete.length > 0) {
    printer.warn('Delete:');
    printer.list(report.plan.delete);
  }

  if (report.plan.conflicts.length > 0) {
    printer.warn('Managed file conflicts detected:');
    printer.list(report.plan.conflicts);
  }

  const errorDiagnostics = report.diagnostics.filter((diagnostic) => diagnostic.severity === 'error');
  const warningDiagnostics = report.diagnostics.filter((diagnostic) => diagnostic.severity === 'warning');

  if (errorDiagnostics.length > 0) {
    printer.error('Error diagnostics:');
    printer.list(errorDiagnostics.map((diagnostic) => `${diagnostic.jsonPointer}: ${diagnostic.message}`));
  }
  if (warningDiagnostics.length > 0) {
    printer.warn('Warning diagnostics:');
    printer.list(warningDiagnostics.map((diagnostic) => `${diagnostic.jsonPointer}: ${diagnostic.message}`));
  }
}
