import { spawn } from 'child_process';
import { Command } from 'commander';
import { existsSync } from 'fs';
import { mkdir, readFile, rm, writeFile } from 'fs/promises';
import { ensureGenesisGitignore } from '@genesis/engine';
import yaml from 'js-yaml';
import { connect } from 'net';
import { dirname, join, resolve } from 'path';
import { fileURLToPath, pathToFileURL } from 'url';
import { getPrinter } from '../ui/printer.js';
import { getSymbols } from '../ui/symbols.js';
import { c } from '../ui/theme.js';
import { renderError } from '../ui/errors.js';

interface McpToolLike {
  name: string;
}

interface McpServerLike {
  listTools(): McpToolLike[];
}

interface McpHttpServerLike {
  close(): Promise<void>;
}

interface McpModuleLike {
  createGenesisMcpServer(options?: { projectRoot?: string }): Promise<McpServerLike>;
  startServer(projectRoot?: string): Promise<void>;
  startHttpServer?(options?: {
    projectRoot?: string;
    host?: string;
    port?: number;
    endpointPath?: string;
  }): Promise<McpHttpServerLike>;
}

interface PersistedMcpConfig {
  host?: string;
  port?: number;
  endpointPath?: string;
}

interface McpRuntimeConfig {
  host: string;
  port: number;
  endpointPath: string;
}

interface McpServerState {
  pid: number;
  host: string;
  port: number;
  endpointPath: string;
  startedAt: string;
}

type McpModuleLoader = () => Promise<McpModuleLike>;

const DEFAULT_MCP_HOST = '127.0.0.1';
const DEFAULT_MCP_PORT = 6288;
const DEFAULT_MCP_ENDPOINT_PATH = '/mcp';
const STATUS_CONNECT_TIMEOUT_MS = 800;
const STARTUP_CONNECT_ATTEMPTS = 60;
const STARTUP_CONNECT_RETRY_MS = 200;
const STOP_WAIT_ATTEMPTS = 20;
const STOP_WAIT_INTERVAL_MS = 120;
const SERVER_STATE_DIR = join('.genesis', 'mcp');
const SERVER_STATE_FILE = 'server-state.json';

export interface McpStatusOptions {
  projectRoot: string;
  format: 'text' | 'json';
}

export interface McpStatusResult {
  healthy: boolean;
  running: boolean;
  reachable: boolean;
  projectRoot: string;
  transport: 'streamable-http';
  host: string;
  port: number;
  endpointPath: string;
  pid?: number;
  startedAt?: string;
  toolCount: number;
  toolNames: string[];
  error?: string;
  output: string;
  exitCode: 0 | 1;
}

export interface McpConfigOptions {
  projectRoot: string;
  format: 'text' | 'json';
}

export interface McpConfigResult {
  projectRoot: string;
  configPath: string;
  host: string;
  port: number;
  endpointPath: string;
  output: string;
}

export interface McpStartOptions {
  projectRoot: string;
  host?: string;
  port?: number;
  endpointPath?: string;
}

export interface McpStartResult {
  started: boolean;
  alreadyRunning: boolean;
  projectRoot: string;
  host: string;
  port: number;
  endpointPath: string;
  pid?: number;
  reachable: boolean;
  output: string;
  exitCode: 0 | 1;
  error?: string;
}

export interface McpStopResult {
  stopped: boolean;
  wasRunning: boolean;
  projectRoot: string;
  pid?: number;
  output: string;
  exitCode: 0 | 1;
  error?: string;
}

/** Build the `genesis mcp` command group. */
export function buildMcpCommand(): Command {
  const command = new Command('mcp')
    .description('Manage Genesis MCP daemon lifecycle and configuration')
    .option('--path <path>', 'Project root used by MCP tools', process.cwd())
    .option('--host <host>', 'Host interface for MCP daemon')
    .option('--port <port>', 'Port for MCP daemon', parsePortOption)
    .option('--endpoint-path <path>', 'HTTP endpoint path for MCP daemon')
    .option('--foreground', 'Run in foreground instead of daemon mode', false)
    .action(async function startMcpDefaultAction(this: Command) {
      const options = readOptionsWithGlobals(this) as {
        path?: string;
        host?: string;
        port?: number;
        endpointPath?: string;
        foreground?: boolean;
        verbose?: boolean;
      };
      await runMcpStartAction({
        path: readStringOption(options.path) || process.cwd(),
        host: readOptionalString(options.host),
        port: readOptionalNumberOption(options.port),
        endpointPath: readOptionalString(options.endpointPath),
        foreground: options.foreground === true,
        verbose: options.verbose === true,
      });
    });

  command
    .command('start')
    .description('Start Genesis MCP daemon (streamable HTTP)')
    .option('--path <path>', 'Project root used by MCP tools', process.cwd())
    .option('--host <host>', 'Host interface for MCP daemon')
    .option('--port <port>', 'Port for MCP daemon', parsePortOption)
    .option('--endpoint-path <path>', 'HTTP endpoint path for MCP daemon')
    .option('--foreground', 'Run in foreground instead of daemon mode', false)
    .action(async function startMcpAction(this: Command) {
      const options = readOptionsWithGlobals(this) as {
        path?: string;
        host?: string;
        port?: number;
        endpointPath?: string;
        foreground?: boolean;
        verbose?: boolean;
      };
      await runMcpStartAction({
        path: readStringOption(options.path) || process.cwd(),
        host: readOptionalString(options.host),
        port: readOptionalNumberOption(options.port),
        endpointPath: readOptionalString(options.endpointPath),
        foreground: options.foreground === true,
        verbose: options.verbose === true,
      });
    });

  command
    .command('stop')
    .description('Stop Genesis MCP daemon')
    .option('--path <path>', 'Project root used by MCP tools', process.cwd())
    .action(async function stopMcpAction(this: Command) {
      const options = readOptionsWithGlobals(this) as {
        path?: string;
        verbose?: boolean;
      };
      const printer = getPrinter();
      try {
        const result = await stopMcpDaemon({
          projectRoot: readStringOption(options.path) || process.cwd(),
        });
        printer.raw(`${result.output}\n`);
        process.exitCode = result.exitCode;
      } catch (error) {
        printer.rawError(`${renderError(error, { verbose: options.verbose === true })}\n`);
        process.exitCode = 2;
      }
    });

  command
    .command('status')
    .description('Check Genesis MCP daemon health and registration status')
    .option('--path <path>', 'Project root used by MCP tools', process.cwd())
    .option('--json', 'Output structured JSON', false)
    .action(async function statusMcpAction(this: Command) {
      const options = readOptionsWithGlobals(this) as {
        path?: string;
        json?: boolean;
        verbose?: boolean;
      };
      const printer = getPrinter();
      try {
        const result = await runMcpStatus({
          projectRoot: readStringOption(options.path) || process.cwd(),
          format: options.json ? 'json' : 'text',
        });
        printer.raw(`${result.output}\n`);
        process.exitCode = result.exitCode;
      } catch (error) {
        printer.rawError(`${renderError(error, { verbose: options.verbose === true })}\n`);
        process.exitCode = 2;
      }
    });

  const configCommand = command
    .command('config')
    .description('Manage persisted MCP daemon config in genesis.config.yml');

  configCommand
    .command('show')
    .description('Show effective MCP daemon configuration')
    .option('--path <path>', 'Project root used by MCP tools', process.cwd())
    .option('--json', 'Output structured JSON', false)
    .action(async function showMcpConfigAction(this: Command) {
      const options = readOptionsWithGlobals(this) as {
        path?: string;
        json?: boolean;
        verbose?: boolean;
      };
      const printer = getPrinter();
      try {
        const result = await runMcpConfigShow({
          projectRoot: readStringOption(options.path) || process.cwd(),
          format: options.json ? 'json' : 'text',
        });
        printer.raw(`${result.output}\n`);
        process.exitCode = 0;
      } catch (error) {
        printer.rawError(`${renderError(error, { verbose: options.verbose === true })}\n`);
        process.exitCode = 2;
      }
    });

  configCommand
    .command('set')
    .description('Set MCP daemon config values (host, port, endpoint path)')
    .option('--path <path>', 'Project root used by MCP tools', process.cwd())
    .option('--host <host>', 'Host interface for MCP daemon')
    .option('--port <port>', 'Port for MCP daemon', parsePortOption)
    .option('--endpoint-path <path>', 'HTTP endpoint path for MCP daemon')
    .option('--json', 'Output structured JSON', false)
    .action(async function setMcpConfigAction(this: Command) {
      const options = readOptionsWithGlobals(this) as {
        path?: string;
        host?: string;
        port?: number;
        endpointPath?: string;
        json?: boolean;
        verbose?: boolean;
      };
      const printer = getPrinter();
      try {
        const result = await runMcpConfigSet({
          projectRoot: readStringOption(options.path) || process.cwd(),
          host: readOptionalString(options.host),
          port: readOptionalNumberOption(options.port),
          endpointPath: readOptionalString(options.endpointPath),
          format: options.json ? 'json' : 'text',
        });
        printer.raw(`${result.output}\n`);
        process.exitCode = 0;
      } catch (error) {
        printer.rawError(`${renderError(error, { verbose: options.verbose === true })}\n`);
        process.exitCode = 2;
      }
    });

  configCommand
    .command('reset')
    .description('Reset persisted MCP host/port/endpoint settings')
    .option('--path <path>', 'Project root used by MCP tools', process.cwd())
    .option('--json', 'Output structured JSON', false)
    .action(async function resetMcpConfigAction(this: Command) {
      const options = readOptionsWithGlobals(this) as {
        path?: string;
        json?: boolean;
        verbose?: boolean;
      };
      const printer = getPrinter();
      try {
        const result = await runMcpConfigReset({
          projectRoot: readStringOption(options.path) || process.cwd(),
          format: options.json ? 'json' : 'text',
        });
        printer.raw(`${result.output}\n`);
        process.exitCode = 0;
      } catch (error) {
        printer.rawError(`${renderError(error, { verbose: options.verbose === true })}\n`);
        process.exitCode = 2;
      }
    });

  command
    .command('stdio')
    .description('Start Genesis MCP server over stdio (foreground)')
    .option('--path <path>', 'Project root used by MCP tools', process.cwd())
    .action(async function stdioMcpAction(this: Command) {
      const options = readOptionsWithGlobals(this) as {
        path?: string;
        verbose?: boolean;
      };
      const printer = getPrinter();
      try {
        const projectRoot = resolveProjectRoot(readStringOption(options.path) || process.cwd());
        printer.info(`Starting Genesis MCP server over stdio for ${projectRoot}...`);
        await startMcpServer({ projectRoot });
        process.exitCode = 0;
      } catch (error) {
        printer.rawError(`${renderError(error, { verbose: options.verbose === true })}\n`);
        process.exitCode = 2;
      }
    });

  command
    .command('_serve')
    .description('Internal daemon entrypoint for Genesis MCP HTTP server')
    .requiredOption('--serve-path <path>', 'Project root used by MCP tools')
    .requiredOption('--serve-host <host>', 'Host interface for MCP daemon')
    .requiredOption('--serve-port <port>', 'Port for MCP daemon', parsePortOption)
    .requiredOption('--serve-endpoint-path <path>', 'HTTP endpoint path for MCP daemon')
    .action(async function mcpServeInternalAction(this: Command) {
      const options = readOptionsWithGlobals(this) as {
        servePath?: string;
        serveHost?: string;
        servePort?: number;
        serveEndpointPath?: string;
        verbose?: boolean;
      };
      const printer = getPrinter();
      try {
        const projectRoot = resolveProjectRoot(readStringOption(options.servePath));
        const host = normalizeHostOption(readOptionalString(options.serveHost));
        const port = normalizePortOption(readOptionalNumberOption(options.servePort));
        const endpointPath = normalizeEndpointPath(readOptionalString(options.serveEndpointPath));
        await serveMcpHttpForeground({
          projectRoot,
          host,
          port,
          endpointPath,
        });
        process.exitCode = 0;
      } catch (error) {
        printer.rawError(`${renderError(error, { verbose: options.verbose === true })}\n`);
        process.exitCode = 2;
      }
    });

  return command;
}

/** Start Genesis MCP server over stdio transport. */
export async function startMcpServer(
  options: { projectRoot: string },
  loadMcpModule: McpModuleLoader = loadGenesisMcpModule,
): Promise<void> {
  const mcp = await loadMcpModule();
  await mcp.startServer(resolveProjectRoot(options.projectRoot));
}

/** Start Genesis MCP daemon and persist process state for stop/status commands. */
export async function startMcpDaemon(
  options: McpStartOptions,
  loadMcpModule: McpModuleLoader = loadGenesisMcpModule,
): Promise<McpStartResult> {
  const projectRoot = resolveProjectRoot(options.projectRoot);
  const runtimeConfig = await resolveMcpRuntimeConfig(projectRoot, {
    host: options.host,
    port: options.port,
    endpointPath: options.endpointPath,
  });
  const existingState = await readMcpServerState(projectRoot);

  if (existingState && isProcessRunning(existingState.pid)) {
    const reachable = await isEndpointReachable(existingState.host, existingState.port, STATUS_CONNECT_TIMEOUT_MS);
    const result = {
      started: true,
      alreadyRunning: true,
      projectRoot,
      host: existingState.host,
      port: existingState.port,
      endpointPath: existingState.endpointPath,
      pid: existingState.pid,
      reachable,
      error: reachable ? undefined : 'MCP daemon process is running but endpoint is not reachable.',
      exitCode: reachable ? (0 as const) : (1 as const),
    };
    return {
      ...result,
      output: renderMcpStartText(result),
    };
  }

  if (existingState) {
    await removeMcpServerState(projectRoot);
  }

  const mcpModule = await loadMcpModule();
  if (!hasHttpServerStartup(mcpModule)) {
    throw new Error(
      'Installed @genesis/mcp module does not expose startHttpServer(). Rebuild packages/mcp and try again.',
    );
  }

  const entryScript = process.argv[1];
  if (!entryScript) {
    throw new Error('Unable to determine Genesis CLI entrypoint for MCP daemon spawn.');
  }

  const spawnArgs = [
    entryScript,
    'mcp',
    '_serve',
    '--serve-path',
    projectRoot,
    '--serve-host',
    runtimeConfig.host,
    '--serve-port',
    String(runtimeConfig.port),
    '--serve-endpoint-path',
    runtimeConfig.endpointPath,
  ];
  const child = spawn(process.execPath, spawnArgs, {
    detached: true,
    stdio: 'ignore',
    windowsHide: true,
  });
  const pid = await waitForSpawnPid(child);
  child.unref();

  const startedAt = new Date().toISOString();
  await writeMcpServerState(projectRoot, {
    pid,
    host: runtimeConfig.host,
    port: runtimeConfig.port,
    endpointPath: runtimeConfig.endpointPath,
    startedAt,
  });

  const reachable = await waitForEndpointReachable(runtimeConfig.host, runtimeConfig.port);
  const alive = isProcessRunning(pid);
  const started = reachable && alive;
  const result = {
    started,
    alreadyRunning: false,
    projectRoot,
    host: runtimeConfig.host,
    port: runtimeConfig.port,
    endpointPath: runtimeConfig.endpointPath,
    pid,
    reachable,
    error: started ? undefined : 'MCP daemon failed to become reachable after startup.',
    exitCode: started ? (0 as const) : (1 as const),
  };
  return {
    ...result,
    output: renderMcpStartText(result),
  };
}

/** Stop Genesis MCP daemon process referenced in local server state. */
export async function stopMcpDaemon(options: { projectRoot: string }): Promise<McpStopResult> {
  const projectRoot = resolveProjectRoot(options.projectRoot);
  const state = await readMcpServerState(projectRoot);

  if (!state) {
    const result = {
      stopped: true,
      wasRunning: false,
      projectRoot,
      exitCode: 0 as const,
      error: undefined,
    };
    return {
      ...result,
      output: renderMcpStopText(result),
    };
  }

  const pid = state.pid;
  const running = isProcessRunning(pid);
  if (!running) {
    await removeMcpServerState(projectRoot);
    const result = {
      stopped: true,
      wasRunning: false,
      projectRoot,
      pid,
      exitCode: 0 as const,
      error: undefined,
    };
    return {
      ...result,
      output: renderMcpStopText(result),
    };
  }

  try {
    process.kill(pid, 'SIGTERM');
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : String(error);
    const result = {
      stopped: false,
      wasRunning: true,
      projectRoot,
      pid,
      exitCode: 1 as const,
      error: `Failed to signal MCP daemon: ${errorMessage}`,
    };
    return {
      ...result,
      output: renderMcpStopText(result),
    };
  }

  let stopped = await waitForProcessExit(pid, STOP_WAIT_ATTEMPTS, STOP_WAIT_INTERVAL_MS);
  if (!stopped && isProcessRunning(pid)) {
    try {
      process.kill(pid, 'SIGKILL');
    } catch {
      /* fall through to final status check */
    }
    stopped = await waitForProcessExit(pid, STOP_WAIT_ATTEMPTS, STOP_WAIT_INTERVAL_MS);
  }

  if (stopped) {
    await removeMcpServerState(projectRoot);
  }
  const result = {
    stopped,
    wasRunning: true,
    projectRoot,
    pid,
    exitCode: stopped ? (0 as const) : (1 as const),
    error: stopped ? undefined : 'MCP daemon is still running after stop attempt.',
  };
  return {
    ...result,
    output: renderMcpStopText(result),
  };
}

/** Check whether Genesis MCP daemon is running and reachable. */
export async function runMcpStatus(
  options: McpStatusOptions,
  loadMcpModule: McpModuleLoader = loadGenesisMcpModule,
): Promise<McpStatusResult> {
  const projectRoot = resolveProjectRoot(options.projectRoot);
  const persistedConfig = await resolveMcpRuntimeConfig(projectRoot);
  let state = await readMcpServerState(projectRoot);
  const running = state ? isProcessRunning(state.pid) : false;
  if (state && !running) {
    await removeMcpServerState(projectRoot);
    state = undefined;
  }

  const host = state?.host ?? persistedConfig.host;
  const port = state?.port ?? persistedConfig.port;
  const endpointPath = state?.endpointPath ?? persistedConfig.endpointPath;
  const reachable = running
    ? await isEndpointReachable(host, port, STATUS_CONNECT_TIMEOUT_MS)
    : false;

  let toolNames: string[] = [];
  let moduleError: string | undefined;
  try {
    const mcp = await loadMcpModule();
    const server = await mcp.createGenesisMcpServer({ projectRoot });
    toolNames = server
      .listTools()
      .map((tool) => tool.name)
      .sort((left, right) => left.localeCompare(right));
  } catch (error) {
    moduleError = error instanceof Error ? error.message : String(error);
  }

  const healthy = running && reachable;
  const payload = {
    healthy,
    running,
    reachable,
    projectRoot,
    transport: 'streamable-http' as const,
    host,
    port,
    endpointPath,
    pid: state?.pid,
    startedAt: state?.startedAt,
    toolCount: toolNames.length,
    toolNames,
    error: deriveMcpStatusError({ running, reachable, moduleError }),
    exitCode: healthy ? (0 as const) : (1 as const),
  };

  return {
    ...payload,
    output: options.format === 'json'
      ? JSON.stringify(payload, null, 2)
      : renderMcpStatusText(payload),
  };
}

/** Show effective MCP daemon configuration. */
export async function runMcpConfigShow(options: McpConfigOptions): Promise<McpConfigResult> {
  const projectRoot = resolveProjectRoot(options.projectRoot);
  const configPath = getGenesisConfigPath(projectRoot);
  const config = await resolveMcpRuntimeConfig(projectRoot);
  const payload = {
    projectRoot,
    configPath,
    host: config.host,
    port: config.port,
    endpointPath: config.endpointPath,
  };
  return {
    ...payload,
    output: options.format === 'json'
      ? JSON.stringify(payload, null, 2)
      : renderMcpConfigText(payload),
  };
}

/** Persist selected MCP daemon configuration values into genesis.config.yml. */
export async function runMcpConfigSet(
  options: {
    projectRoot: string;
    host?: string;
    port?: number;
    endpointPath?: string;
    format: 'text' | 'json';
  },
): Promise<McpConfigResult> {
  if (options.host === undefined && options.port === undefined && options.endpointPath === undefined) {
    throw new Error('Provide at least one of --host, --port, or --endpoint-path.');
  }

  const projectRoot = resolveProjectRoot(options.projectRoot);
  const patch: PersistedMcpConfig = {};
  if (options.host !== undefined) {
    patch.host = normalizeHostOption(options.host);
  }
  if (options.port !== undefined) {
    patch.port = normalizePortOption(options.port);
  }
  if (options.endpointPath !== undefined) {
    patch.endpointPath = normalizeEndpointPath(options.endpointPath);
  }
  await writePersistedMcpConfig(projectRoot, patch);
  return await runMcpConfigShow({
    projectRoot,
    format: options.format,
  });
}

/** Reset persisted MCP daemon host/port/endpoint overrides in genesis.config.yml. */
export async function runMcpConfigReset(options: McpConfigOptions): Promise<McpConfigResult> {
  const projectRoot = resolveProjectRoot(options.projectRoot);
  await resetPersistedMcpConfig(projectRoot);
  return await runMcpConfigShow({
    projectRoot,
    format: options.format,
  });
}

/** Render human-readable MCP status output with grouped sections. */
export function renderMcpStatusText(result: {
  healthy: boolean;
  running: boolean;
  reachable: boolean;
  projectRoot: string;
  host: string;
  port: number;
  endpointPath: string;
  pid?: number;
  startedAt?: string;
  toolCount: number;
  error?: string;
}): string {
  const divider = getSymbols().divider.repeat(50);
  const status = result.healthy ? c.ok('ready') : c.error('unavailable');
  const processText = result.running
    ? `running${result.pid ? ` (pid ${result.pid})` : ''}`
    : 'stopped';

  const lines = [
    `Genesis MCP Status: ${status}`,
    '',
    c.bold('Server'),
    c.muted(divider),
    `  ${'Project root:'.padEnd(16)} ${result.projectRoot}`,
    `  ${'Transport:'.padEnd(16)} streamable-http`,
    `  ${'Endpoint:'.padEnd(16)} http://${result.host}:${result.port}${result.endpointPath}`,
    '',
    c.bold('Connection'),
    c.muted(divider),
    `  ${'Process:'.padEnd(16)} ${processText}`,
    `  ${'Reachability:'.padEnd(16)} ${result.reachable ? c.ok('reachable') : c.error('unreachable')}`,
  ];
  if (result.startedAt) {
    lines.push(`  ${'Started at:'.padEnd(16)} ${result.startedAt}`);
  }
  lines.push('');
  lines.push(c.bold('Tools'));
  lines.push(c.muted(divider));
  lines.push(`  ${'Registered:'.padEnd(16)} ${result.toolCount}`);
  if (result.error) {
    lines.push('');
    lines.push(`${c.error(getSymbols().error)} ${result.error}`);
  }
  return lines.join('\n');
}

/** Render MCP daemon configuration in text mode with aligned key-value layout. */
export function renderMcpConfigText(result: {
  projectRoot: string;
  configPath: string;
  host: string;
  port: number;
  endpointPath: string;
}): string {
  const divider = getSymbols().divider.repeat(50);
  return [
    c.bold('Genesis MCP Config'),
    c.muted(divider),
    `  ${'Project root:'.padEnd(16)} ${result.projectRoot}`,
    `  ${'Config file:'.padEnd(16)} ${result.configPath}`,
    `  ${'Host:'.padEnd(16)} ${result.host}`,
    `  ${'Port:'.padEnd(16)} ${result.port}`,
    `  ${'Endpoint path:'.padEnd(16)} ${result.endpointPath}`,
  ].join('\n');
}

function renderMcpStartText(result: {
  started: boolean;
  alreadyRunning: boolean;
  host: string;
  port: number;
  endpointPath: string;
  pid?: number;
  reachable: boolean;
  error?: string;
}): string {
  const symbols = getSymbols();
  const statusIcon = result.started ? c.ok(symbols.check) : c.error(symbols.cross);
  const statusMsg = result.alreadyRunning
    ? `Already running${result.pid ? ` (pid ${result.pid})` : ''}`
    : result.started
      ? `Started${result.pid ? ` (pid ${result.pid})` : ''}`
      : 'Failed to start';
  const lines = [
    `${statusIcon} Genesis MCP daemon: ${statusMsg}`,
    `  ${'Endpoint:'.padEnd(16)} http://${result.host}:${result.port}${result.endpointPath}`,
    `  ${'Reachability:'.padEnd(16)} ${result.reachable ? c.ok('reachable') : c.error('unreachable')}`,
  ];
  if (result.error) {
    lines.push(`  ${c.error(symbols.error)} ${result.error}`);
  }
  return lines.join('\n');
}

function renderMcpStopText(result: {
  stopped: boolean;
  wasRunning: boolean;
  pid?: number;
  error?: string;
}): string {
  const symbols = getSymbols();
  const icon = result.stopped || !result.wasRunning ? c.ok(symbols.check) : c.error(symbols.cross);
  const msg = result.wasRunning
    ? result.stopped
      ? `Stopped Genesis MCP daemon${result.pid ? ` (pid ${result.pid})` : ''}.`
      : `Genesis MCP daemon is still running${result.pid ? ` (pid ${result.pid})` : ''}.`
    : 'Genesis MCP daemon is not running.';
  const lines = [`${icon} ${msg}`];
  if (result.error) {
    lines.push(`  ${c.error(symbols.error)} ${result.error}`);
  }
  return lines.join('\n');
}

async function runMcpStartAction(options: {
  path: string;
  host?: string;
  port?: number;
  endpointPath?: string;
  foreground: boolean;
  verbose: boolean;
}): Promise<void> {
  const printer = getPrinter();
  try {
    const projectRoot = resolveProjectRoot(options.path);
    if (options.foreground) {
      const runtimeConfig = await resolveMcpRuntimeConfig(projectRoot, {
        host: options.host,
        port: options.port,
        endpointPath: options.endpointPath,
      });
      printer.info(`Starting Genesis MCP in foreground at http://${runtimeConfig.host}:${runtimeConfig.port}${runtimeConfig.endpointPath}`);
      await serveMcpHttpForeground({
        projectRoot,
        host: runtimeConfig.host,
        port: runtimeConfig.port,
        endpointPath: runtimeConfig.endpointPath,
      });
      process.exitCode = 0;
      return;
    }

    const result = await startMcpDaemon({
      projectRoot,
      host: options.host,
      port: options.port,
      endpointPath: options.endpointPath,
    });
    printer.raw(`${result.output}\n`);
    process.exitCode = result.exitCode;
  } catch (error) {
    printer.rawError(`${renderError(error, { verbose: options.verbose })}\n`);
    process.exitCode = 2;
  }
}

async function serveMcpHttpForeground(
  options: {
    projectRoot: string;
    host: string;
    port: number;
    endpointPath: string;
  },
  loadMcpModule: McpModuleLoader = loadGenesisMcpModule,
): Promise<void> {
  const mcp = await loadMcpModule();
  if (!hasHttpServerStartup(mcp)) {
    throw new Error(
      'Installed @genesis/mcp module does not expose startHttpServer(). Rebuild packages/mcp and try again.',
    );
  }

  const runningServer = await mcp.startHttpServer({
    projectRoot: options.projectRoot,
    host: options.host,
    port: options.port,
    endpointPath: options.endpointPath,
  });

  const handleShutdown = async (): Promise<void> => {
    await runningServer.close();
    process.exit(0);
  };
  process.once('SIGINT', () => {
    void handleShutdown();
  });
  process.once('SIGTERM', () => {
    void handleShutdown();
  });
}

async function resolveMcpRuntimeConfig(
  projectRoot: string,
  overrides: PersistedMcpConfig = {},
): Promise<McpRuntimeConfig> {
  const persistedConfig = await readPersistedMcpConfig(projectRoot);
  return {
    host: normalizeHostOption(overrides.host ?? persistedConfig.host),
    port: normalizePortOption(overrides.port ?? persistedConfig.port),
    endpointPath: normalizeEndpointPath(overrides.endpointPath ?? persistedConfig.endpointPath),
  };
}

async function readPersistedMcpConfig(projectRoot: string): Promise<PersistedMcpConfig> {
  const configPath = getGenesisConfigPath(projectRoot);
  const document = await readYamlDocument(configPath);
  const mcpNode = document['mcp'];
  if (!isRecord(mcpNode)) {
    return {};
  }

  const host = readOptionalString(mcpNode['host']);
  const port = readOptionalNumberOption(mcpNode['port']);
  const endpointPath = readOptionalString(mcpNode['endpointPath']);
  return { host, port, endpointPath };
}

async function writePersistedMcpConfig(projectRoot: string, patch: PersistedMcpConfig): Promise<void> {
  const configPath = getGenesisConfigPath(projectRoot);
  const document = await readYamlDocument(configPath);
  if (!readOptionalString(document['version'])) {
    document['version'] = '1.0';
  }

  const existingMcp = isRecord(document['mcp']) ? { ...document['mcp'] } : {};
  if (patch.host !== undefined) {
    existingMcp['host'] = patch.host;
  }
  if (patch.port !== undefined) {
    existingMcp['port'] = patch.port;
  }
  if (patch.endpointPath !== undefined) {
    existingMcp['endpointPath'] = patch.endpointPath;
  }
  document['mcp'] = existingMcp;
  await writeYamlDocument(configPath, document);
}

async function resetPersistedMcpConfig(projectRoot: string): Promise<void> {
  const configPath = getGenesisConfigPath(projectRoot);
  if (!existsSync(configPath)) {
    return;
  }
  const document = await readYamlDocument(configPath);
  const existingMcp = isRecord(document['mcp']) ? { ...document['mcp'] } : undefined;
  if (!existingMcp) {
    return;
  }

  delete existingMcp['host'];
  delete existingMcp['port'];
  delete existingMcp['endpointPath'];
  if (Object.keys(existingMcp).length === 0) {
    delete document['mcp'];
  } else {
    document['mcp'] = existingMcp;
  }
  await writeYamlDocument(configPath, document);
}

async function readYamlDocument(path: string): Promise<Record<string, unknown>> {
  if (!existsSync(path)) {
    return {};
  }
  const content = await readFile(path, 'utf-8');
  const parsed = yaml.load(content);
  if (!parsed) {
    return {};
  }
  if (!isRecord(parsed)) {
    throw new Error(`Invalid YAML object in ${path}.`);
  }
  return parsed;
}

async function writeYamlDocument(path: string, document: Record<string, unknown>): Promise<void> {
  await mkdir(dirname(path), { recursive: true });
  const content = yaml.dump(document, { lineWidth: 120, noRefs: true }).trimEnd();
  await writeFile(path, `${content}\n`, 'utf-8');
}

async function readMcpServerState(projectRoot: string): Promise<McpServerState | undefined> {
  const statePath = getMcpServerStatePath(projectRoot);
  if (!existsSync(statePath)) {
    return undefined;
  }
  try {
    const content = await readFile(statePath, 'utf-8');
    const parsed = JSON.parse(content) as Record<string, unknown>;
    const pid = readOptionalNumberOption(parsed['pid']);
    const host = readOptionalString(parsed['host']);
    const port = readOptionalNumberOption(parsed['port']);
    const endpointPath = readOptionalString(parsed['endpointPath']);
    const startedAt = readOptionalString(parsed['startedAt']);
    if (!pid || !host || !port || !endpointPath || !startedAt) {
      return undefined;
    }
    return {
      pid,
      host,
      port,
      endpointPath,
      startedAt,
    };
  } catch {
    return undefined;
  }
}

async function writeMcpServerState(projectRoot: string, state: McpServerState): Promise<void> {
  await ensureGenesisGitignore(projectRoot);
  const stateDir = getMcpServerStateDir(projectRoot);
  const statePath = getMcpServerStatePath(projectRoot);
  await mkdir(stateDir, { recursive: true });
  await writeFile(statePath, `${JSON.stringify(state, null, 2)}\n`, 'utf-8');
}

async function removeMcpServerState(projectRoot: string): Promise<void> {
  await rm(getMcpServerStatePath(projectRoot), { force: true });
}

function resolveProjectRoot(path: string): string {
  return resolve(path);
}

function getGenesisConfigPath(projectRoot: string): string {
  return join(projectRoot, 'genesis.config.yml');
}

function getMcpServerStateDir(projectRoot: string): string {
  return join(projectRoot, SERVER_STATE_DIR);
}

function getMcpServerStatePath(projectRoot: string): string {
  return join(getMcpServerStateDir(projectRoot), SERVER_STATE_FILE);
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

function readOptionalString(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim().length > 0 ? value : undefined;
}

function readOptionalNumberOption(value: unknown): number | undefined {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return value;
  }
  if (typeof value === 'string' && value.trim().length > 0) {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : undefined;
  }
  return undefined;
}

function parsePortOption(value: string): number {
  const parsed = Number.parseInt(value, 10);
  if (!Number.isFinite(parsed)) {
    throw new Error(`Invalid port "${value}".`);
  }
  return parsed;
}

function normalizeHostOption(host: string | undefined): string {
  if (host === undefined) {
    return DEFAULT_MCP_HOST;
  }
  const trimmed = host.trim();
  if (trimmed.length === 0) {
    throw new Error('MCP host cannot be empty.');
  }
  return trimmed;
}

function normalizePortOption(port: number | undefined): number {
  const resolvedPort = port ?? DEFAULT_MCP_PORT;
  if (!Number.isInteger(resolvedPort) || resolvedPort < 1 || resolvedPort > 65535) {
    throw new Error(`MCP port must be an integer between 1 and 65535 (received: ${String(port)}).`);
  }
  return resolvedPort;
}

function normalizeEndpointPath(pathValue: string | undefined): string {
  if (!pathValue || pathValue.trim().length === 0) {
    return DEFAULT_MCP_ENDPOINT_PATH;
  }
  const trimmed = pathValue.trim();
  return trimmed.startsWith('/') ? trimmed : `/${trimmed}`;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function isProcessRunning(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

async function waitForSpawnPid(child: ReturnType<typeof spawn>): Promise<number> {
  return await new Promise<number>((resolvePid, rejectPid) => {
    child.once('error', (error) => {
      rejectPid(error);
    });
    child.once('spawn', () => {
      if (child.pid) {
        resolvePid(child.pid);
      } else {
        rejectPid(new Error('MCP daemon process did not provide a PID.'));
      }
    });
  });
}

async function waitForEndpointReachable(host: string, port: number): Promise<boolean> {
  for (let attempt = 0; attempt < STARTUP_CONNECT_ATTEMPTS; attempt += 1) {
    const reachable = await isEndpointReachable(host, port, STATUS_CONNECT_TIMEOUT_MS);
    if (reachable) {
      return true;
    }
    await sleep(STARTUP_CONNECT_RETRY_MS);
  }
  return false;
}

async function isEndpointReachable(host: string, port: number, timeoutMs: number): Promise<boolean> {
  return await new Promise<boolean>((resolveConnection) => {
    const socket = connect({ host, port });
    let settled = false;

    const finish = (value: boolean): void => {
      if (settled) {
        return;
      }
      settled = true;
      socket.removeAllListeners();
      socket.destroy();
      resolveConnection(value);
    };

    socket.once('connect', () => {
      finish(true);
    });
    socket.once('error', () => {
      finish(false);
    });
    socket.setTimeout(timeoutMs, () => {
      finish(false);
    });
  });
}

async function waitForProcessExit(
  pid: number,
  attempts: number,
  intervalMs: number,
): Promise<boolean> {
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    if (!isProcessRunning(pid)) {
      return true;
    }
    await sleep(intervalMs);
  }
  return !isProcessRunning(pid);
}

async function sleep(ms: number): Promise<void> {
  await new Promise<void>((resolveSleep) => {
    setTimeout(resolveSleep, ms);
  });
}

function deriveMcpStatusError(options: {
  running: boolean;
  reachable: boolean;
  moduleError?: string;
}): string | undefined {
  const errors: string[] = [];
  if (!options.running) {
    errors.push('MCP daemon is not running.');
  } else if (!options.reachable) {
    errors.push('MCP daemon process is running but endpoint is not reachable.');
  }
  if (options.moduleError) {
    errors.push(`Tool discovery failed: ${options.moduleError}`);
  }
  if (errors.length === 0) {
    return undefined;
  }
  return errors.join(' ');
}

function isMcpModuleLike(value: unknown): value is McpModuleLike {
  if (!isRecord(value)) {
    return false;
  }
  return (
    typeof value['createGenesisMcpServer'] === 'function' &&
    typeof value['startServer'] === 'function'
  );
}

function hasHttpServerStartup(value: McpModuleLike): value is McpModuleLike & {
  startHttpServer: NonNullable<McpModuleLike['startHttpServer']>;
} {
  return typeof value.startHttpServer === 'function';
}

async function loadGenesisMcpModule(): Promise<McpModuleLike> {
  const moduleName = '@genesis/mcp';
  try {
    const loadedModule: unknown = await import(moduleName);
    if (!isMcpModuleLike(loadedModule)) {
      throw new Error('Invalid @genesis/mcp module: missing createGenesisMcpServer/startServer exports.');
    }
    return loadedModule;
  } catch (moduleError) {
    const fallbackPath = resolve(
      dirname(fileURLToPath(import.meta.url)),
      '../../../mcp/dist/server.js',
    );
    if (existsSync(fallbackPath)) {
      const fallbackModule: unknown = await import(pathToFileURL(fallbackPath).href);
      if (isMcpModuleLike(fallbackModule)) {
        return fallbackModule;
      }
      throw new Error(`Invalid MCP fallback module at ${fallbackPath}.`);
    }
    const errorMessage = moduleError instanceof Error ? moduleError.message : String(moduleError);
    throw new Error(
      `Unable to load Genesis MCP module. Install @genesis/mcp or build packages/mcp. ${errorMessage}`,
    );
  }
}