#!/usr/bin/env node
import { createMcpExpressApp } from '@modelcontextprotocol/sdk/server/express.js';
import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { CallToolRequestSchema, ListToolsRequestSchema, type Tool } from '@modelcontextprotocol/sdk/types.js';
import { buildRegisteredTools } from './tools/index.js';
import type { GenesisMcpTool } from './tools/types.js';
import type { CommandPlugin } from '@genesis/engine';
import { realpathSync } from 'fs';
import type { AddressInfo } from 'net';
import { pathToFileURL } from 'url';

export interface CreateGenesisMcpServerOptions {
  projectRoot?: string;
  pluginCommandsOverride?: CommandPlugin[];
}

export interface GenesisMcpServer {
  server: Server;
  listTools(): Tool[];
  invokeTool(name: string, args: Record<string, unknown>): Promise<Record<string, unknown>>;
}

export interface StartGenesisMcpHttpServerOptions {
  projectRoot?: string;
  host?: string;
  port?: number;
  endpointPath?: string;
}

export interface GenesisMcpHttpServer {
  host: string;
  port: number;
  endpointPath: string;
  close(): Promise<void>;
}

type TransportRequest = Parameters<StreamableHTTPServerTransport['handleRequest']>[0];
type TransportResponse = Parameters<StreamableHTTPServerTransport['handleRequest']>[1];
type McpHttpRequest = TransportRequest & { body?: unknown };
type HttpRouteHandler = (request: McpHttpRequest, response: McpHttpResponseLike) => void | Promise<void>;
type McpHttpResponseLike = TransportResponse & {
  status(code: number): {
    json(payload: unknown): void;
  };
  writeHead(statusCode: number): TransportResponse;
  end(payload?: string): void;
  on(event: 'close', listener: () => void): void;
  headersSent: boolean;
};
type McpExpressAppLike = {
  post(path: string, handler: HttpRouteHandler): void;
  get(path: string, handler: HttpRouteHandler): void;
  delete(path: string, handler: HttpRouteHandler): void;
  listen(port: number, host: string): McpHttpListener;
};
type McpHttpListener = {
  address(): string | AddressInfo | null;
  close(callback: (error?: Error) => void): void;
  once(event: 'listening', listener: () => void): void;
  once(event: 'error', listener: (error: Error) => void): void;
};

const DEFAULT_HTTP_HOST = '127.0.0.1';
const DEFAULT_HTTP_PORT = 6288;
const DEFAULT_HTTP_ENDPOINT = '/mcp';

/** Create configured MCP server instance with built-in and plugin-contributed tools. */
export async function createGenesisMcpServer(
  options: CreateGenesisMcpServerOptions = {},
): Promise<GenesisMcpServer> {
  const projectRoot = options.projectRoot ?? process.cwd();
  const tools = await buildRegisteredTools({
    projectRoot,
    pluginCommandsOverride: options.pluginCommandsOverride,
  });
  const toolMap = new Map<string, GenesisMcpTool>(tools.map((tool) => [tool.name, tool]));

  const server = new Server(
    { name: 'genesis-mcp', version: '0.1.0' },
    { capabilities: { tools: {} } },
  );

  server.setRequestHandler(ListToolsRequestSchema, () => ({
    tools: tools.map(toMcpTool),
  }));

  server.setRequestHandler(CallToolRequestSchema, async (request) => {
    try {
      const payload = await invokeToolInternal(
        toolMap,
        request.params.name,
        normalizeToolArguments(request.params.arguments),
      );
      return {
        content: [{ type: 'text', text: JSON.stringify(payload, null, 2) }],
        structuredContent: payload,
      };
    } catch (error) {
      return {
        isError: true,
        content: [{ type: 'text', text: String(error) }],
      };
    }
  });

  return {
    server,
    listTools: () => tools.map(toMcpTool),
    invokeTool: async (name: string, args: Record<string, unknown>) =>
      await invokeToolInternal(toolMap, name, args),
  };
}

/** Start Genesis MCP server over stdio transport. */
export async function startServer(projectRoot = process.cwd()): Promise<void> {
  const mcpServer = await createGenesisMcpServer({ projectRoot });
  const transport = new StdioServerTransport();
  await mcpServer.server.connect(transport);
}

/** Start Genesis MCP server over streamable HTTP transport. */
export async function startHttpServer(
  options: StartGenesisMcpHttpServerOptions = {},
): Promise<GenesisMcpHttpServer> {
  const projectRoot = options.projectRoot ?? process.cwd();
  const host = options.host ?? DEFAULT_HTTP_HOST;
  const port = options.port ?? DEFAULT_HTTP_PORT;
  const endpointPath = normalizeEndpointPath(options.endpointPath);
  const app = createTypedMcpExpressApp({ host });
  app.post(endpointPath, async (request: McpHttpRequest, response: McpHttpResponseLike) => {
    const mcpServer = await createGenesisMcpServer({ projectRoot });
    const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined });
    try {
      await mcpServer.server.connect(transport);
      await transport.handleRequest(request, response, request.body);
      response.on('close', () => {
        void transport.close();
      });
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : String(error);
      if (!response.headersSent) {
        response.status(500).json({
          jsonrpc: '2.0',
          error: {
            code: -32603,
            message: 'Internal server error',
            data: errorMessage,
          },
          id: null,
        });
      }
      void transport.close();
    }
  });
  app.get(endpointPath, (_request: McpHttpRequest, response: McpHttpResponseLike) => {
    response.writeHead(405).end(JSON.stringify({
      jsonrpc: '2.0',
      error: {
        code: -32000,
        message: 'Method not allowed.',
      },
      id: null,
    }));
  });
  app.delete(endpointPath, (_request: McpHttpRequest, response: McpHttpResponseLike) => {
    response.writeHead(405).end(JSON.stringify({
      jsonrpc: '2.0',
      error: {
        code: -32000,
        message: 'Method not allowed.',
      },
      id: null,
    }));
  });
  app.get('/healthz', (_request: McpHttpRequest, response: McpHttpResponseLike) => {
    response.status(200).json({ ok: true });
  });

  const listener = app.listen(port, host);
  await waitForListenerToListen(listener);
  const resolvedPort = getBoundPort(listener.address(), port);

  let closed = false;
  return {
    host,
    port: resolvedPort,
    endpointPath,
    close: async (): Promise<void> => {
      if (closed) {
        return;
      }
      closed = true;
      await closeHttpServer(listener);
    },
  };
}

/** Convert internal tool definition to SDK tool descriptor. */
function toMcpTool(tool: GenesisMcpTool): Tool {
  return {
    name: tool.name,
    description: tool.description,
    inputSchema: tool.inputSchema,
  };
}

/** Execute tool and return structured JSON payload. */
async function invokeToolInternal(
  toolMap: Map<string, GenesisMcpTool>,
  name: string,
  args: Record<string, unknown>,
): Promise<Record<string, unknown>> {
  const tool = toolMap.get(name);
  if (!tool) {
    throw new Error(`Unknown tool: ${name}`);
  }
  return await tool.execute(args);
}

/** Normalize optional MCP tool arguments to an object payload. */
function normalizeToolArguments(args: unknown): Record<string, unknown> {
  if (!args || typeof args !== 'object' || Array.isArray(args)) {
    return {};
  }
  return args as Record<string, unknown>;
}

/** Normalize endpoint path so Express route declarations are always valid. */
function normalizeEndpointPath(pathValue: string | undefined): string {
  if (!pathValue || pathValue.trim().length === 0) {
    return DEFAULT_HTTP_ENDPOINT;
  }
  return pathValue.startsWith('/') ? pathValue : `/${pathValue}`;
}

/** Resolve a bound TCP port from the Node listener address payload. */
function getBoundPort(address: string | AddressInfo | null, fallback: number): number {
  if (!address || typeof address === 'string') {
    return fallback;
  }
  return address.port;
}

/** Close an HTTP listener while treating already-closed state as success. */
async function closeHttpServer(
  listener: McpHttpListener,
): Promise<void> {
  await new Promise<void>((resolveClose, rejectClose) => {
    listener.close((error) => {
      const err = error as NodeJS.ErrnoException | undefined;
      if (err && err.code !== 'ERR_SERVER_NOT_RUNNING') {
        rejectClose(error);
        return;
      }
      resolveClose();
    });
  });
}

/** Create a typed Express-like MCP app from SDK factory output. */
function createTypedMcpExpressApp(options: { host: string }): McpExpressAppLike {
  const app = createMcpExpressApp(options) as unknown;
  if (!isMcpExpressAppLike(app)) {
    throw new Error('SDK createMcpExpressApp returned an unexpected app shape.');
  }
  return app;
}

/** Runtime guard ensuring MCP app has expected route and listen methods. */
function isMcpExpressAppLike(value: unknown): value is McpExpressAppLike {
  if (!value || (typeof value !== 'object' && typeof value !== 'function')) {
    return false;
  }

  const app = value as Partial<McpExpressAppLike>;
  return (
    typeof app.post === 'function' &&
    typeof app.get === 'function' &&
    typeof app.delete === 'function' &&
    typeof app.listen === 'function'
  );
}

/** Await TCP listener bind completion or reject when startup emits an error. */
async function waitForListenerToListen(listener: McpHttpListener): Promise<void> {
  await new Promise<void>((resolveListening, rejectListening) => {
    listener.once('listening', () => {
      resolveListening();
    });
    listener.once('error', (error) => {
      rejectListening(error);
    });
  });
}

/** Determine whether this module is being executed directly as the process entrypoint. */
function isEntrypoint(): boolean {
  const argvPath = process.argv[1];
  if (!argvPath) {
    return false;
  }

  let resolvedArgv = argvPath;
  try {
    resolvedArgv = realpathSync(argvPath);
  } catch {
    /* path can be unavailable in some harnesses; fall back to raw argv */
  }
  return import.meta.url === pathToFileURL(resolvedArgv).href;
}

if (isEntrypoint()) {
  startServer().catch((error) => {
    process.stderr.write(`${String(error)}\n`);
    process.exitCode = 1;
  });
}
