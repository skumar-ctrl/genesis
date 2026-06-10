# @genesis/mcp

[Model Context Protocol](https://modelcontextprotocol.io/) server that exposes Genesis capabilities to coding agents over stdio or streamable HTTP. Same actions you can run from the CLI, callable by Claude / Cursor / any MCP-aware client.

## Tools exposed

| Tool | Equivalent CLI |
|---|---|
| `fix_repository` | `genesis fix` |
| `migrate_repository` | `genesis migrate` |
| `list_rules` | `genesis config rules` |
| `validate_repository` | `genesis validate` |
| `scaffold_service` | `genesis scaffold` |
| `explain_rule` | `genesis explain` |
| `search_standards` | `genesis search` |
| `get_compliance_score` | `genesis migrate` scoring output |
| `generate_openapi` | MCP-only helper (agent utility) |
| `add_health_endpoint` | MCP-only helper (agent utility) |
| Plugin-contributed commands | any `CommandPlugin` discovered via `loadPlugins()` |

The server registers everything dynamically — install a new rule plugin in the project and its `CommandPlugin`s automatically become callable tools.

## Run the server

```bash
pnpm --filter @genesis/mcp build

# stdio transport
node packages/mcp/dist/index.js

# streamable HTTP daemon (via CLI command group)
node packages/cli/dist/index.js mcp start --path .
```

Or wire it into a client config. For example, Claude Desktop's `claude_desktop_config.json`:

```json
{
  "mcpServers": {
    "genesis": {
      "command": "node",
      "args": ["/abs/path/to/genesis/packages/mcp/dist/index.js"]
    }
  }
}
```

## Embed programmatically

```ts
import { createGenesisMcpServer } from '@genesis/mcp';

const { server, listTools, invokeTool } = await createGenesisMcpServer({
  projectRoot: process.cwd(),
});

console.log(listTools());                                  // -> Tool[]
const result = await invokeTool('validate_repository', {}); // run a tool directly
```

## API

```ts
interface CreateGenesisMcpServerOptions {
  projectRoot?: string;                       // default: process.cwd()
  pluginCommandsOverride?: CommandPlugin[];   // bypass loadPlugins() in tests
}
interface StartGenesisMcpHttpServerOptions {
  projectRoot?: string;                       // default: process.cwd()
  host?: string;                              // default: 127.0.0.1
  port?: number;                              // default: 6288
  endpointPath?: string;                      // default: /mcp
}

interface GenesisMcpServer {
  server: import('@modelcontextprotocol/sdk').Server;
  listTools(): Tool[];
  invokeTool(name: string, args: Record<string, unknown>): Promise<Record<string, unknown>>;
}

createGenesisMcpServer(opts?: CreateGenesisMcpServerOptions): Promise<GenesisMcpServer>;
startServer(projectRoot?: string): Promise<void>; // stdio
startHttpServer(opts?: StartGenesisMcpHttpServerOptions): Promise<{ close(): Promise<void> }>; // streamable HTTP
```

## Tests

```bash
pnpm --filter @genesis/mcp test
```

`server.test.ts` covers:

- `validate_repository` output matches direct engine validation
- `scaffold_service` produces a project that validates with zero violations
- `explain_rule` returns full rule metadata + config schema
- plugin-contributed commands become registered MCP tools
