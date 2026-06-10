import { loadConfig, loadPlugins, type CommandPlugin } from '@genesis/engine';
import type { GenesisMcpTool } from './types.js';
import { createBuiltinTools } from './builtin.js';
import { resolveProjectRoot } from './shared.js';

export interface ToolRegistryOptions {
  projectRoot: string;
  pluginCommandsOverride?: CommandPlugin[];
}

/** Build final MCP tool list, applying config mcp.enabledTools whitelisting. */
export async function buildRegisteredTools(options: ToolRegistryOptions): Promise<GenesisMcpTool[]> {
  const builtinTools = createBuiltinTools();
  const pluginCommands = await resolvePluginCommands(options.projectRoot, options.pluginCommandsOverride);
  const pluginTools = pluginCommands.map((command) => createPluginCommandTool(command));

  const allTools = [...builtinTools, ...pluginTools];
  const enabledTools = await loadEnabledTools(options.projectRoot);
  if (!enabledTools || enabledTools.length === 0) {
    return allTools;
  }

  return allTools.filter((tool) => enabledTools.includes(tool.name));
}

/** Convert plugin command definitions into MCP-callable tools. */
function createPluginCommandTool(command: CommandPlugin): GenesisMcpTool {
  return {
    name: command.name,
    description: command.description,
    inputSchema: { type: 'object', properties: {} },
    async execute(args): Promise<Record<string, unknown>> {
      const targetRoot = resolveProjectRoot(
        typeof args.path === 'string' ? args.path : undefined,
        undefined,
      );
      const { config } = await loadConfig(targetRoot);
      const { createValidationRuntime } = await import('./shared.js');
      const runtime = await createValidationRuntime(targetRoot);
      const context = {
        ...runtime.context,
        genesisConfig: config,
      };
      await command.handler(args, context);
      return {
        ok: true,
        command: command.name,
      };
    },
  };
}

/** Resolve plugin commands from override or plugin loader. */
async function resolvePluginCommands(
  projectRoot: string,
  pluginCommandsOverride: CommandPlugin[] | undefined,
): Promise<CommandPlugin[]> {
  if (pluginCommandsOverride) {
    return pluginCommandsOverride;
  }

  const plugins = await loadPlugins(projectRoot);
  return plugins.commands;
}

/** Read mcp.enabledTools from Genesis config. */
async function loadEnabledTools(projectRoot: string): Promise<string[] | undefined> {
  const { config } = await loadConfig(projectRoot);
  return config.mcp?.enabledTools;
}
