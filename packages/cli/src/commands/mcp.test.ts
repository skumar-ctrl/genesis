import { afterEach, beforeEach, describe, expect, test } from '@jest/globals';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'fs/promises';
import { createServer } from 'net';
import type { AddressInfo } from 'net';
import { tmpdir } from 'os';
import { join, resolve } from 'path';
import {
  buildMcpCommand,
  renderMcpStatusText,
  runMcpConfigReset,
  runMcpConfigSet,
  runMcpConfigShow,
  runMcpStatus,
  startMcpServer,
} from './mcp.js';

describe('buildMcpCommand', () => {
  test('registers daemon lifecycle and configuration subcommands', () => {
    const command = buildMcpCommand();
    expect(command.name()).toBe('mcp');
    const subcommandNames = command.commands.map((child) => child.name());
    expect(subcommandNames).toContain('start');
    expect(subcommandNames).toContain('stop');
    expect(subcommandNames).toContain('status');
    expect(subcommandNames).toContain('config');
    expect(subcommandNames).toContain('stdio');
  });
});

describe('startMcpServer', () => {
  test('resolves path and forwards it to startServer', async () => {
    let receivedPath = '';
    const loader = (): Promise<{
      createGenesisMcpServer: () => Promise<{ listTools: () => Array<{ name: string }> }>;
      startServer: (projectRoot?: string) => Promise<void>;
    }> => Promise.resolve({
      createGenesisMcpServer: (): Promise<{ listTools: () => Array<{ name: string }> }> => Promise.resolve({
        listTools: (): Array<{ name: string }> => [],
      }),
      startServer: (projectRoot?: string): Promise<void> => {
        receivedPath = projectRoot ?? '';
        return Promise.resolve();
      },
    });
    await startMcpServer(
      { projectRoot: '.' },
      loader,
    );
    expect(receivedPath).toBe(resolve('.'));
  });
});

describe('MCP config commands', () => {
  let tempRoot = '';

  beforeEach(async () => {
    tempRoot = await mkdtemp(join(tmpdir(), 'genesis-mcp-config-'));
  });

  afterEach(async () => {
    if (tempRoot) {
      await rm(tempRoot, { recursive: true, force: true });
    }
  });

  test('persists host, port, and endpoint path in genesis.config.yml', async () => {
    const updated = await runMcpConfigSet({
      projectRoot: tempRoot,
      host: '0.0.0.0',
      port: 6399,
      endpointPath: '/gateway/mcp',
      format: 'json',
    });

    expect(updated.host).toBe('0.0.0.0');
    expect(updated.port).toBe(6399);
    expect(updated.endpointPath).toBe('/gateway/mcp');
    const configPath = join(tempRoot, 'genesis.config.yml');
    const content = await readFile(configPath, 'utf-8');
    expect(content).toContain('host: 0.0.0.0');
    expect(content).toContain('port: 6399');
    expect(content).toContain('endpointPath: /gateway/mcp');
  });

  test('reset clears host/port/endpoint overrides while preserving other mcp keys', async () => {
    await writeFile(
      join(tempRoot, 'genesis.config.yml'),
      [
        'version: "1.0"',
        'mcp:',
        '  host: 0.0.0.0',
        '  port: 6123',
        '  endpointPath: /custom',
        '  enabledTools:',
        '    - validate_repository',
        '',
      ].join('\n'),
      'utf-8',
    );

    const reset = await runMcpConfigReset({
      projectRoot: tempRoot,
      format: 'text',
    });

    expect(reset.host).toBe('127.0.0.1');
    expect(reset.port).toBe(6288);
    expect(reset.endpointPath).toBe('/mcp');
    const content = await readFile(join(tempRoot, 'genesis.config.yml'), 'utf-8');
    expect(content).not.toContain('host:');
    expect(content).not.toContain('port:');
    expect(content).not.toContain('endpointPath:');
    expect(content).toContain('enabledTools:');
    expect(content).toContain('validate_repository');
  });

  test('show returns effective defaults when config file is absent', async () => {
    const shown = await runMcpConfigShow({
      projectRoot: tempRoot,
      format: 'json',
    });

    expect(shown.host).toBe('127.0.0.1');
    expect(shown.port).toBe(6288);
    expect(shown.endpointPath).toBe('/mcp');
  });
});

describe('runMcpStatus', () => {
  let tempRoot = '';

  beforeEach(async () => {
    tempRoot = await mkdtemp(join(tmpdir(), 'genesis-mcp-status-'));
  });

  afterEach(async () => {
    if (tempRoot) {
      await rm(tempRoot, { recursive: true, force: true });
    }
  });

  test('returns healthy status when daemon pid is alive and endpoint is reachable', async () => {
    const server = createServer();
    await new Promise<void>((resolveListen) => {
      server.listen(0, '127.0.0.1', () => {
        resolveListen();
      });
    });

    try {
      const address = server.address() as AddressInfo;
      const statePath = join(tempRoot, '.genesis', 'mcp', 'server-state.json');
      await mkdir(join(tempRoot, '.genesis', 'mcp'), { recursive: true });
      await writeFile(
        statePath,
        `${JSON.stringify({
          pid: process.pid,
          host: '127.0.0.1',
          port: address.port,
          endpointPath: '/mcp',
          startedAt: '2026-01-01T00:00:00.000Z',
        }, null, 2)}\n`,
        'utf-8',
      );

      const healthyLoader = (): Promise<{
        createGenesisMcpServer: () => Promise<{ listTools: () => Array<{ name: string }> }>;
        startServer: () => Promise<void>;
      }> => Promise.resolve({
        createGenesisMcpServer: (): Promise<{ listTools: () => Array<{ name: string }> }> => Promise.resolve({
          listTools: (): Array<{ name: string }> => [{ name: 'validate_repository' }, { name: 'explain_rule' }],
        }),
        startServer: (): Promise<void> => Promise.resolve(),
      });
      const result = await runMcpStatus(
        { projectRoot: tempRoot, format: 'json' },
        healthyLoader,
      );

      expect(result.healthy).toBe(true);
      expect(result.running).toBe(true);
      expect(result.reachable).toBe(true);
      expect(result.exitCode).toBe(0);
      expect(result.toolCount).toBe(2);
      expect(result.toolNames).toEqual(['explain_rule', 'validate_repository']);
      const parsed = JSON.parse(result.output) as { healthy: boolean; running: boolean };
      expect(parsed.healthy).toBe(true);
      expect(parsed.running).toBe(true);
    } finally {
      await new Promise<void>((resolveClose) => {
        server.close(() => {
          resolveClose();
        });
      });
    }
  });

  test('returns unhealthy status when daemon is not running', async () => {
    const failingLoader = (): Promise<{
      createGenesisMcpServer: () => Promise<{ listTools: () => Array<{ name: string }> }>;
      startServer: () => Promise<void>;
    }> => Promise.reject(new Error('module unavailable'));
    const result = await runMcpStatus(
      { projectRoot: tempRoot, format: 'text' },
      failingLoader,
    );

    expect(result.healthy).toBe(false);
    expect(result.running).toBe(false);
    expect(result.exitCode).toBe(1);
    expect(result.error).toContain('MCP daemon is not running');
    expect(result.output).toContain('Genesis MCP Status');
    expect(result.output).toContain('unavailable');
  });
});

describe('renderMcpStatusText', () => {
  test('includes error details when unhealthy', () => {
    const output = renderMcpStatusText({
      healthy: false,
      running: false,
      reachable: false,
      projectRoot: '/tmp/project',
      host: '127.0.0.1',
      port: 6288,
      endpointPath: '/mcp',
      toolCount: 0,
      error: 'MCP daemon is not running.',
    });

    expect(output).toContain('Genesis MCP Status');
    expect(output).toContain('Registered:');
    expect(output).toContain('MCP daemon is not running.');
  });
});