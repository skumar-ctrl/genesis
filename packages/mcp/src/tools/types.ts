/** JSON schema object used by MCP tool descriptors. */
export interface ToolJsonSchema {
  [key: string]: unknown;
  type: 'object';
  properties?: Record<string, object>;
  required?: string[];
}

/** Standard tool definition consumed by the MCP server dispatcher. */
export interface GenesisMcpTool {
  name: string;
  description: string;
  inputSchema: ToolJsonSchema;
  execute(args: Record<string, unknown>): Promise<Record<string, unknown>>;
}
