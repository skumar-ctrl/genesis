# @genesis/engine

Core runtime for the Genesis platform — types, rule runner, config loader, plugin loader, formatter registry, AST helpers, and the fingerprint cache. Every other Genesis package (`standards-core`, `cli`, `mcp`, `projen-genesis`) depends on this.

## Install

```bash
pnpm add @genesis/engine
```

Internal workspace consumers reference it as `"@genesis/engine": "workspace:*"`.

## What's inside

```
src/
├── rule-engine/
│   ├── types.ts        – Rule, RuleContext, ValidationResult, Violation, Severity, ...
│   ├── registry.ts     – RuleRegistry
│   ├── runner.ts       – runRules(): parallel execution + score formula
│   ├── loader.ts       – loadPlugins(): standards-core + installed plugins
│   └── compatibility.ts – plugin peer-range checks
├── config/
│   ├── loader.ts       – loadConfig() with extends chain
│   └── resolver.ts     – resolveRuleConfig() with per-path overrides
├── output/
│   └── formatter-registry.ts – FormatterRegistry
├── ast/                – transformer / backup / rollback (used by `fix` commands)
├── cache/              – SQLite-backed fingerprint cache
└── migration/          – planner / scorer / reporter for `genesis migrate`
```

## Public API (top-level exports)

```ts
import {
  // Types
  Rule, RuleContext, ValidationResult, Violation, FixResult,
  Severity, ProjectType, GenesisConfig, GenesisPlugin, CommandPlugin,
  Formatter,
  // Runtime
  RuleRegistry, runRules,
  loadConfig, resolveRuleConfig, VALID_SEVERITIES,
  loadPlugins,
  FormatterRegistry,
  // AST helpers
  transform, diff, computeUnifiedDiff,
  backupFiles, listBackups, rollback, rollbackFrom, writeFileForce,
  // Cache
  openCache, CACHE_DB_PATH, hashFile, hashContent,
  // Migration
  buildMigrationPlanMarkdown,
  computeComplianceScore, scoreValidationResult,
  writeMigrationPlan, MIGRATION_PLAN_RELATIVE_PATH,
} from '@genesis/engine';
```

## Typical usage

```ts
import {
  loadConfig, loadPlugins,
  RuleRegistry, runRules,
} from '@genesis/engine';

const { config } = await loadConfig(projectRoot);
const plugins   = await loadPlugins(projectRoot);

const registry = new RuleRegistry();
registry.registerMany(plugins.rules ?? []);
registry.setConfig(config);

const result = await runRules(registry, context, config);
// result.violations / result.score / result.rulesRun / result.durationMs
```

`context: RuleContext` is constructed by the caller (CLI commands build this per-command before invoking `runRules`).

## Scoring

Current compliance scoring is weighted by enabled applicable rules:

- `penalty = (errors × 3) + (warnings × 1)`
- `maxPenalty = rulesRun × 3`
- `score = round(100 × (1 - penalty / maxPenalty))`, clamped to `[0, 100]`

`info` violations do not currently contribute to penalty.

## Tests

```bash
pnpm --filter @genesis/engine test
```

All tests are colocated next to source (`foo.ts` + `foo.test.ts`). Jest runs in ESM mode via the package's `test` script.
