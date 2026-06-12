<p align="center">
  <img src="assets/logo.png" alt="Genesis logo" width="200" />
</p>

# Genesis

> **TypeScript Standards Platform** — codify, enforce, scaffold, and migrate to the ITS engineering standards for AWS-Lambda microservices.

Genesis turns a written standards document into **executable rules**, a **scaffolder** that produces compliant projects, a **CLI** that enforces and auto-fixes violations, and an **MCP server** that exposes the same capabilities to agents.

```bash
# Validate the current project
genesis validate .

# Scaffold a new compliant service
genesis scaffold my-service
# Reconcile generated code from docs/openapi.yaml
genesis sync .

# Explain a rule
genesis explain ARCH-001

# Auto-fix violations
genesis fix . --rule TEST-001
```

### OpenAPI as source of truth

```bash
# Update docs/openapi.yaml first, then reconcile generated artifacts
genesis sync .
genesis sync --check              # CI-safe drift check
genesis validate .                # includes SYNC-* drift rules when enabled
```

---

## Why Genesis?

The [ITS Global Development Standards](./docs/standards.md) describe how every TypeScript + AWS-Lambda microservice should be structured: dependencies, IaC layout, logging, testing, security, CI, etc. Reading a Markdown doc is not enforcement. Genesis closes the loop:

| Capability | Component |
|---|---|
| **Encode** every standards section as a deterministic rule | `@genesis/standards-core` — 68 rules across 10 categories |
| **Run** rules against a project (single rule or all) | `@genesis/engine` — rule runner, AST tooling, cache |
| **Enforce** from CLI, CI, or pre-commit | `@genesis/cli` — `genesis validate / fix / migrate` |
| **Scaffold** a new project that passes every rule on day 0 | `@genesis/projen-genesis` — Projen project type |
| **Expose** the same actions to coding agents | `@genesis/mcp` — MCP server over stdio and streamable HTTP |

A new service generated with `genesis scaffold` passes `genesis validate` with **zero violations**.

---

## Monorepo layout

```
genesis/
├── packages/
│   ├── engine/             @genesis/engine          – rule runtime, config, AST, cache
│   ├── standards-core/     @genesis/standards-core  – 68 ITS rules
│   ├── projen-genesis/     @genesis/projen-genesis  – GenesisAwsLambdaProject (Projen)
│   ├── cli/                @genesis/cli             – `genesis` CLI binary
│   └── mcp/                @genesis/mcp             – MCP server
├── docs/
│   ├── standards.md             – the source standards document
│   ├── plugin-authoring.md      – how to publish a third-party rule plugin
│   └── genesis-architecture.drawio – component & integration diagram (draw.io)
├── tests/
│   ├── e2e/                – cross-package E2E suite (`pnpm test:e2e`)
│   └── fixtures/           – sample plugin, sample projects
└── .github/workflows/ci.yml
```

Each package ships its own `README.md` with a focused overview, public API, and usage examples.

---

## Quickstart

### Prerequisites

- **Node ≥ 20** (`node -v`)
- **pnpm ≥ 9** — `corepack enable && corepack prepare pnpm@9 --activate`
- **Git** (used by some rules to read branch/commit context)

### Install

```bash
pnpm install
```

### Build everything

```bash
pnpm build           # lint + typecheck + compile, in workspace dependency order
```

### Run all tests

```bash
pnpm test            # unit tests in every package
pnpm test:e2e        # cross-package E2E (compiles engine + cli + mcp first)
```

### Use the CLI locally

```bash
# After pnpm build:
node packages/cli/dist/index.js --help
node packages/cli/dist/index.js validate ./path/to/service

# Or invoke a single package's tests:
pnpm --filter @genesis/cli test
```

### Use `genesis` system-wide (before publishing)

Want to run `genesis {cmd}` from anywhere on your machine — to try the CLI against your other projects — without publishing to a registry first? Use the helper script:

```powershell
# Windows / PowerShell
pwsh -File scripts/install-local.ps1
```

```bash
# macOS / Linux / Git Bash
bash scripts/install-local.sh
```

What it does (also documented at the top of each script):

1. Compiles `@genesis/engine`, `@genesis/standards-core`, `@genesis/projen-genesis`, and `@genesis/cli`.
2. Runs `pnpm link --global` from `packages/cli` — adds a `genesis` binary to your pnpm global bin directory and symlinks it back into this workspace.

After it finishes:

```bash
genesis --version              # 0.1.0
genesis --help
genesis doctor
genesis validate ~/path/to/some/service
genesis explain ARCH-001
```

Edit code → `pnpm --filter @genesis/cli compile` → the next `genesis ...` invocation runs the new bits. No re-link needed.

**One-time setup (Windows):** `pnpm` needs a global bin directory on `PATH`. The install script handles this automatically — it adds `%LOCALAPPDATA%\pnpm` to your **persisted user `PATH`** and the **current session** so `genesis` is immediately discoverable. If you already ran the script and you're in a terminal that doesn't see `genesis`, just open a new terminal or run:

```powershell
$env:PATH = "$env:LOCALAPPDATA\pnpm;$env:PATH"
```

**Unlink later:** `pnpm rm -g @genesis/cli` (or `pnpm unlink -g @genesis/cli` from the same package directory).

---

## The CLI at a glance

```
genesis <command> [options]

Commands:
  validate [path]          Run all rules and report violations
  fix [path]               Apply auto-fixes
  scaffold [serviceName]   Create a new compliant service
  sync [path]              Generate and reconcile code from docs/openapi.yaml
  migrate [path]           Plan and apply migration of a legacy project
  explain <ruleId>         Show a rule's rationale, examples, and config
  search [query]           Find rules by keyword / tag
  mcp [subcommand]         Manage MCP daemon lifecycle/config or run stdio
  config <subcommand>      init | show | validate | rules
  registry <subcommand>    status | login | logout
  doctor                   Environment self-check
  completion <shell>       Emit shell completion script

Global flags (every command):
  --no-color   --quiet|-q   --verbose|-v   --json
```

**Exit codes:** `0` success · `1` violations or validation failure · `2` exception.
**Machine-safe by default:** `--format json|ado`, redirected output, or `NO_COLOR=1` automatically suppress decoration — pipe to `jq` or read in CI without surprises.

See [`packages/cli/README.md`](./packages/cli/README.md) for the full command reference.

---

## Common workflows

### Add Genesis to an existing service

```bash
cd path/to/service
pnpm add -D @genesis/cli
pnpm genesis config init          # writes genesis.config.yml
pnpm genesis validate .           # see where you stand
pnpm genesis migrate . --plan-only # generate a migration plan
```

### Start a brand-new service

```bash
genesis scaffold orders-service --region eu-west-1
cd orders-service
pnpm install && pnpm build
pnpm genesis validate .           # → 100/100
pnpm genesis sync --check         # verify generated artifacts are in sync
```

> **First-time scaffold tip.** Scaffolded services pull `@its/chassislibs` and other ITS packages from a fixed Azure Artifacts feed (URL is committed in each project's `.npmrc`). The only per-developer detail is your Azure DevOps PAT — `genesis registry login` asks for it once and writes the auth lines to `~/.npmrc`. On the first `genesis scaffold` with no auth configured, the CLI offers to do this for you inline. You can also do it ahead of time:
>
> ```bash
> genesis registry login                              # one prompt: paste the PAT
> # or non-interactively:
> genesis registry login --token $env:AZURE_DEVOPS_PAT --yes
>
> genesis registry status                             # see what's configured
> genesis registry logout                             # remove the entries
> ```
>
> With auth in place, `genesis scaffold` runs `pnpm install` to completion automatically. Without auth (and with `--yes` to suppress the prompt), it skips install with a clear "next steps" message — the scaffolded files on disk are still complete and usable. The default feed URL can be overridden via `--registry-url` if you need a different Azure Artifacts feed.

### Enforce in CI (Azure DevOps)

```yaml
- script: pnpm exec genesis validate . --format ado --fail-on error
  displayName: Genesis standards
```

The `ado` formatter emits `##vso[task.logissue ...]` lines that show up as build issues.

### Author a rule plugin

See [`docs/plugin-authoring.md`](./docs/plugin-authoring.md).

---

## Developer workflow

| Task | Command |
|---|---|
| Install deps | `pnpm install` |
| Build all packages | `pnpm build` |
| Build one package | `pnpm --filter @genesis/cli build` |
| Typecheck only | `pnpm typecheck` |
| Lint | `pnpm lint` &nbsp;·&nbsp; `pnpm lint:fix` |
| Format | `pnpm format` &nbsp;·&nbsp; `pnpm format:check` |
| Test all packages | `pnpm test` |
| Test one package | `pnpm --filter @genesis/cli test` |
| Run E2E suite | `pnpm test:e2e` |
| Clean build output | `pnpm clean` |

### Tech stack

- **TypeScript 5.5.4**, **ESM** (`"type":"module"` everywhere — relative imports use `.js`)
- **Node ≥ 20**, **pnpm 9 workspaces**
- **Jest 29 + ts-jest** ESM preset — every package script is `cross-env NODE_OPTIONS=--experimental-vm-modules jest`
- **commander 12** + **chalk 5** + **ora 8** + **cli-table3** + **@inquirer/\*** for the CLI
- **Projen 0.99** for the scaffolder
- **@modelcontextprotocol/sdk** for the MCP server

### Project-wide conventions

- Strict TS everywhere (`strict`, `noUncheckedIndexedAccess`).
- Relative imports **must** include the `.js` extension — required by Node ESM at runtime.
- Exact-pinned dependencies (no `^` / `~`) — see existing `package.json` files for the convention.
- Tests live next to source (`src/foo.ts` + `src/foo.test.ts`); fixtures under `__fixtures__/`.
- Machine-bound output (JSON/ADO formatters, redirected stdout) is **byte-stable** — see the regression tests in `packages/cli/src/output/`.

---

## Documentation map

| Where | What |
|---|---|
| [`README.md`](./README.md) (this file) | Overview, quickstart, repo map |
| [`docs/standards.md`](./docs/standards.md) | The ITS standards Genesis enforces |
| [`docs/plugin-authoring.md`](./docs/plugin-authoring.md) | How to author a third-party rule plugin |
| [`docs/genesis-architecture.drawio`](./docs/genesis-architecture.drawio) | Component and integration architecture diagram (draw.io source) |
| [`CONTRIBUTING.md`](./CONTRIBUTING.md) | Day-1 setup, coding standards, testing, releasing |
| [`packages/*/README.md`](./packages) | Focused per-package guides |

---

## Status

All five packages are functional and tested:

- **engine** — rule runtime, config loader, AST helpers, fingerprint cache
- **standards-core** — 68 rules implemented, all with fixtures + tests
- **projen-genesis** — `GenesisAwsLambdaProject` synthesizes a zero-violation project
- **cli** — command suite including `config`, `validate`, `fix`, `scaffold`, `migrate`, `explain`, `search`, `mcp`, `registry`, `doctor`, and `completion`, with a themed, TTY-aware UX layer (`src/ui/`)
- **mcp** — MCP server exposing 10 built-in Genesis tools plus plugin commands over stdio or streamable HTTP

CI: `.github/workflows/ci.yml` (lint → typecheck → unit → E2E).

---

## License

Internal. See repository metadata.
