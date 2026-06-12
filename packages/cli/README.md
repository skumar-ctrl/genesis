# @genesis/cli

The `genesis` CLI — runs rules, applies fixes, scaffolds new projects, and explains the standards. Themed, TTY-aware UX layer with auto-suppression of all decoration when output is machine-bound.

## Install

```bash
# Global
pnpm add -g @genesis/cli

# Per-project (recommended)
pnpm add -D @genesis/cli
pnpm exec genesis --help
```

## Commands

```
genesis <command> [options]

  config <init|show|validate|rules>   Manage genesis.config.yml
  validate [path]                     Run all rules and report violations
  fix [path]                          Apply auto-fixes
  scaffold [serviceName]              Create a new compliant service
  sync [path]                         Generate and reconcile code from docs/openapi.yaml
  migrate [path]                      Plan and apply migration of a legacy project
  explain <ruleId>                    Show a rule's rationale, examples, and config
  search [query]                      Find rules by keyword or tag
  mcp [start|stop|status|config|stdio] Manage Genesis MCP HTTP daemon and stdio server
  registry <status|login|logout>      Configure Azure Artifacts auth for @its
  doctor                              Environment self-check
  completion <bash|zsh|fish>          Emit a shell completion script
```

### Global flags (every command)

| Flag | Effect |
|---|---|
| `--no-color` | Disable colored output |
| `-q, --quiet` | Suppress non-essential output |
| `-v, --verbose` | Verbose diagnostics |
| `--json` | Emit structured JSON when supported |

### Exit codes

| Code | Meaning |
|---|---|
| `0` | Success / no violations at-or-above `--fail-on` |
| `1` | Violations at-or-above `--fail-on` (or validation failure) |
| `2` | Exception (invalid arg, missing file, etc.) |

### Machine-safe by default

Decoration is automatically suppressed when output is machine-bound:

- `--format json` or `--format ado` selected, **or**
- stdout is not a TTY (piped / redirected / CI), **or**
- `--no-color` flag or `NO_COLOR=1` env

Pipelines, `| jq`, and CI parsers all read the same bytes they always have.

## Command reference

### `genesis validate [path]`

```
genesis validate [path]
  --format <text|json|ado>    default text
  --fail-on <error|warning|info|never>  default error
  --rule <RULE-ID>            repeatable
  --no-color
```

Example:
```bash
genesis validate . --format json | jq '.violations[].ruleId'
genesis validate . --rule ARCH-001 --rule SEC-002
```

### `genesis fix [path]`

```
genesis fix [path]
  --rule <RULE-ID>   repeatable
  --dry-run
  --no-backup
  --yes              skip confirmation prompt (also non-TTY)
```

A backup is written to `.genesis/backups/` unless `--no-backup`. On TTY, you'll be asked to confirm.
When a command writes Genesis runtime artifacts, the CLI ensures project `.gitignore` contains `.genesis/` so generated state is not accidentally committed.

### `genesis scaffold [serviceName]`

```
genesis scaffold [serviceName]
  --region <aws-region>   default eu-west-1
  --dir <path>            default ./<serviceName>
  --dry-run
  --no-sync               skip post-scaffold sync generation
```

Uses `@genesis/projen-genesis` to synth a service that passes `genesis validate` with zero violations. Prompts (TTY) for missing arguments; service names must be kebab-case, 3–40 chars.

### `genesis sync [path]`

```
genesis sync [path]
  --check
  --dry-run
  --force
  --sdk
  --yes
  --json
```

`sync` runs the OpenAPI-driven code generation pipeline. `--dry-run` previews, `--check` reports drift without writing and exits non-zero when drift exists, and `--sdk` emits the generated SDK package.

### `genesis migrate [path]`

```
genesis migrate [path]
  --plan-only    write a plan but apply nothing
  --apply        run the fixes
  --disable-rule <RULE_ID[:reason]>             repeatable
  --set-severity <RULE_ID:severity[:reason]>    repeatable (severity: error|warning|info)
  --yes          skip the confirmation prompt
```

Generates a Markdown plan (`.genesis/migration-plan.md`) and stores migration scoring history in `.genesis/cache.db` for score-delta reporting.
When `--disable-rule`/`--set-severity` are provided, migrate persists those overrides (including reasons) into config before validation and planning.

### `genesis explain <ruleId>`

```
genesis explain ARCH-001
genesis explain ARCH-001 --json
```

Sectioned doc output. Typos get a "did you mean?" suggestion (Levenshtein). Calling `explain` with no rule on a TTY opens an interactive fuzzy picker.

### `genesis search [query]`

```
genesis search logging
genesis search --tag observability
genesis search --json
```

Trigram + substring ranking. No query on a TTY opens a live fuzzy filter. Empty results give a friendly "try a broader term" hint.

### `genesis config`

```
genesis config init          # writes genesis.config.yml (use --interactive for wizard)
genesis config show          # prints resolved config (--json supported)
genesis config validate      # checks the config file for errors
genesis config rules         # table of rules (--tag, --disabled, --format json)
```

### `genesis mcp`

Manage the built-in MCP server in either daemonized streamable HTTP mode or stdio mode.

```
genesis mcp start [--path <path>] [--host <host>] [--port <port>] [--endpoint-path <path>] [--foreground]
genesis mcp stop [--path <path>]
genesis mcp status [--path <path>] [--json]
genesis mcp config show|set|reset [--path <path>] [--json]
genesis mcp stdio [--path <path>]
```

`start` runs a detached daemon by default and persists state to `.genesis/mcp/server-state.json`.  
`start --foreground` keeps the HTTP server attached to the current terminal.  
`stdio` starts the MCP server over stdio for direct MCP client integration.

### `genesis registry`

Configure Azure Artifacts auth for the ITS feed (consumed by every `genesis scaffold`-ed project).

The split:

- **Per-project `.npmrc`** — committed to the repo. Points all installs at `pkgs.dev.azure.com/ITS-Enterprise/ITSDev/_packaging/ITS.Chassislibs/npm/registry/`. Generated by `genesis scaffold`. Safe to commit because it contains zero credentials.
- **User-level `~/.npmrc`** — never committed. Holds your Azure DevOps PAT keyed by registry URL. Generated by `genesis registry login`.

That separation means a fresh clone of a scaffolded service "just works" with `pnpm install` once each developer has run `genesis registry login` once on their machine.

```
genesis registry status                Show ~/.npmrc + ./.npmrc state for the feed
genesis registry status --json         JSON output for tooling

genesis registry login                 Interactive — one prompt for the PAT
genesis registry login \
    --token $env:AZURE_DEVOPS_PAT \
    --yes                              Non-interactive (for scripts / CI)
genesis registry login --project-scope Write to ./.npmrc instead of ~/.npmrc
genesis registry login \
    --registry-url <url>               Override the default ITS feed URL

genesis registry logout                Remove the auth lines from ~/.npmrc
genesis registry logout --project-scope
```

The login command writes two lines to `~/.npmrc`:

```
//pkgs.dev.azure.com/ITS-Enterprise/ITSDev/_packaging/ITS.Chassislibs/npm/registry/:_authToken=<base64-PAT>
//pkgs.dev.azure.com/ITS-Enterprise/ITSDev/_packaging/ITS.Chassislibs/npm/:_authToken=<base64-PAT>
```

PATs are accepted in raw form — they're base64-encoded automatically. Re-running `login` replaces stale lines (no duplicates). Unrelated `.npmrc` lines are preserved.

`genesis scaffold` checks for auth before running `pnpm install`. On a TTY without `--yes`, it prompts for the PAT inline (one question) and saves it. With `--yes` (or off-TTY), it skips install cleanly and prints concrete next steps — the scaffolded files are still complete and usable on disk.

### `genesis doctor`

Read-only environment checklist: Node ≥ 20, pnpm, git, `genesis.config.yml` presence, `template.yaml` / `docs/openapi.yaml` presence, plugin load status, terminal color support. Exit `0` clean, `1` problems. `--json` supported.

### `genesis completion <bash|zsh|fish>`

```bash
# zsh
genesis completion zsh > ~/.zsh/completions/_genesis

# bash
genesis completion bash >> ~/.bash_completion
```

## UI architecture

All visual output flows through `src/ui/`:

| File | Responsibility |
|---|---|
| `theme.ts` | Color palette, TTY/`NO_COLOR`/`--no-color` resolution (called once in `index.ts`) |
| `symbols.ts` | Semantic glyphs with ASCII fallback for legacy Windows |
| `printer.ts` | Stdout/stderr chokepoint — honors `--quiet`/`--verbose`, bypassed for machine formats |
| `spinner.ts` | `ora` wrapper, auto no-op when non-TTY / `--quiet` / machine format |
| `table.ts` | `cli-table3` wrapper with auto plain-ASCII mode |
| `box.ts` | Summary banner |
| `errors.ts` | `CliError` + central `renderError()` |
| `suggest.ts` | Levenshtein "did you mean?" |

Three output formatters in `src/output/`:

- `text-formatter.ts` — human output (grouped by file, colored, banner)
- `json-formatter.ts` — `JSON.stringify(result, null, 2)` — **byte-identical guarantee, regression-tested**
- `ado-formatter.ts` — Azure DevOps `##vso[...]` lines — **byte-identical guarantee, regression-tested**

## Development

```bash
pnpm --filter @genesis/cli build
pnpm --filter @genesis/cli test
pnpm --filter @genesis/cli typecheck

# Run a local build
node packages/cli/dist/index.js validate ./tests/e2e/fixture-compliant
```

Tests run with `NO_COLOR=1` (via `src/test/setup-no-color.ts`) so assertions are on plain strings. Snapshot coverage in `src/commands/__snapshots__/` locks the text-formatter / explain / search layouts.
