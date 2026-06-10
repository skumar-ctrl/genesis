# @genesis/standards-core

The full set of ITS standards encoded as **68 deterministic rules**. Shipped as the default `GenesisPlugin` so every Genesis CLI invocation has these rules registered out of the box.

## Install

```bash
pnpm add @genesis/standards-core
```

Internal consumers reference it as `"@genesis/standards-core": "workspace:*"`.

## Rule index

| Category | Range | Count | Theme |
|---|---|---|---|
| `architecture` | ARCH-001 – ARCH-008 | 8 | ChassisLibs, layering, middleware |
| `api` | API-001 – API-014 | 14 | REST contract, OpenAPI, errors |
| `data` | DATA-001 – DATA-005 | 5 | DTOs, repository pattern |
| `observability` | OBS-001 – OBS-007 | 7 | Logging, tracing, metrics |
| `infrastructure` | INFRA-001 – INFRA-009 | 9 | tsconfig, ESLint, SAM template |
| `security` | SEC-001 – SEC-003 | 3 | Dep audit, secrets, exact versions |
| `testing` | TEST-001 – TEST-005 | 5 | Unit / integration / e2e coverage |
| `workflow` | FLOW-001 – FLOW-003 | 3 | Branching, commits, PRs |
| `setup` | SETUP-001 – SETUP-005 | 5 | Scripts, env examples, lint task |
| `production` | PROD-001 – PROD-009 | 9 | Deployability, runtime safety |

Browse the rules in `src/rules/<category>/`. Each rule is a single TS file with colocated fixtures under `__fixtures__/` and a `*.test.ts`.

## Each rule provides

```ts
import type { Rule } from '@genesis/engine';

export const ARCH001: Rule = {
  metadata: {
    id: 'ARCH-001',
    category: 'architecture',
    severity: 'error',
    tags: ['chassis', 'dependencies'],
    appliesTo: ['service', 'production-service'],
    standardsSection: '...',
    autoFixAvailable: true,
  },
  validate(context, resolved) { /* returns Violation[] */ },
  fix(context, violation)     { /* optional — returns FixResult */ },
  explain()                   { /* returns rationale, example, fix */ },
};
```

## Usage

```ts
import { rules, plugin } from '@genesis/standards-core';

// As a flat array
console.log(rules.length); // 68

// Or as a GenesisPlugin (what loadPlugins() returns by default)
import type { GenesisPlugin } from '@genesis/engine';
const p: GenesisPlugin = plugin;
```

## Inspecting from the CLI

```bash
genesis search dependencies          # full-text + tag search
genesis explain ARCH-001             # rationale + example + fix + config
genesis config rules --tag security  # table of all rules in a category
```

## Tests

```bash
pnpm --filter @genesis/standards-core test
```

Every rule has at least one fixture in `__fixtures__/` and a test that runs the rule + asserts both the violation shape and the fix outcome where applicable.
