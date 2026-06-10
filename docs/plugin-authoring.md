# Genesis Plugin Authoring
This guide defines the contract for `genesis-plugin-*` and `@genesis-plugin/*` packages.
## Plugin export shape
A plugin package must export a `GenesisPlugin` object as either:
- named export `plugin`
- default export
The object supports:
- `rules?: Rule[]`
- `formatters?: Formatter[]`
- `commands?: CommandPlugin[]`
- `configDefaults?: Partial<GenesisConfig>`
## Minimal example
```ts
import type { GenesisPlugin } from '@genesis/engine';
import { EXAMPLE001 } from './rules/EXAMPLE-001.js';
import { summaryFormatter } from './formatters/summary.js';
import { reportCommand } from './commands/report.js';
export const plugin: GenesisPlugin = {
  rules: [EXAMPLE001],
  formatters: [summaryFormatter],
  commands: [reportCommand],
  configDefaults: {
    rules: {
      'EXAMPLE-001': {
        enabled: true,
        severity: 'warning',
      },
    },
  },
};
export default plugin;
```
## Rule requirements
- Provide full `metadata` including `id`, `category`, `severity`, `tags`, `appliesTo`, and `standardsSection`.
- Implement `validate(context, resolvedConfig)`.
- Add `fix` only when `metadata.autoFixAvailable` is true.
- Implement `explain()` with actionable guidance.
## Formatter requirements
- Expose a unique `name`.
- Implement `format(result)` and return a string.
- Keep output deterministic for CI consumption.
## Command requirements
- Expose command `name` and `description`.
- Implement `handler(args, context)` and throw on failures.
- Avoid side effects outside requested scope.
## Config defaults
Use `configDefaults` to ship team defaults:
- default severities
- default rule config values
- validation/output defaults
These defaults are merged as low-priority config and shown by `genesis config init` in commented form.
## Packaging and compatibility
- Publish as `genesis-plugin-*` or `@genesis-plugin/*`.
- Include `peerDependencies` for `@genesis/engine`:
```json
{
  "peerDependencies": {
    "@genesis/engine": "^0.1.0"
  }
}
```
When the peer range is incompatible, Genesis logs a warning and continues loading the plugin.
## Validation checklist
- `loadPlugins()` discovers your package.
- Rule appears in `genesis config rules`.
- Formatter works with `genesis validate --format <name>`.
- Command is callable from CLI/MCP when registered.
- `configDefaults` appear in `genesis config init` output.
