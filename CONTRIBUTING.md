# Contributing to Genesis

This document is the **day-1 onboarding** for anyone working on Genesis itself — adding a rule, fixing a bug, polishing the CLI UX. If you're consuming Genesis (running `genesis validate` in your service), start with the root [`README.md`](./README.md) instead.

---

## 1. Setup

### Prerequisites

| Tool | Version | Check |
|---|---|---|
| Node.js | ≥ 20 | `node -v` |
| pnpm | ≥ 9 | `pnpm -v` (`corepack enable && corepack prepare pnpm@9 --activate` if missing) |
| Git | any modern | `git --version` |

### First-time install

```bash
git clone <repo>
cd genesis
pnpm install      # installs all five workspaces
pnpm build        # lint + typecheck + compile, in dependency order
pnpm test         # unit tests for every package
```

If `pnpm build` is green and `pnpm test` is green, you're set up correctly.

### Expose `genesis` system-wide for local testing

To try the CLI against your other projects without publishing first:

```powershell
pwsh -File scripts/install-local.ps1    # Windows
```

```bash
bash scripts/install-local.sh           # macOS / Linux / Git Bash
```

This compiles the dependent packages and runs `pnpm link --global` from `packages/cli` — the `genesis` binary is then available from any directory. Edits picked up after `pnpm --filter @genesis/cli compile`; no re-link needed. See the root README's *"Use `genesis` system-wide (before publishing)"* section for details.

---

## 2. Repo layout — what lives where

```
packages/
├── engine/             core runtime — types, runner, config, AST, cache
├── standards-core/     the 68 ITS rules
├── projen-genesis/     scaffolder
├── cli/                `genesis` binary
└── mcp/                MCP server

docs/
├── standards.md        the ITS standards Genesis enforces (read this first)
├── platform-spec.md    the original Genesis platform spec
└── plugin-authoring.md how to publish third-party rule plugins

tests/
├── e2e/                cross-package E2E suite
└── fixtures/           sample plugin, sample projects
```

Read the README in each package — they explain the public API and conventions.

---

## 3. Common tasks

### Add a new rule

1. Pick the next ID in the right category (`packages/standards-core/src/rules/<category>/`).
2. Create `RULE-XXX.ts`:
   ```ts
   import type { Rule } from '@genesis/engine';

   export const NEW001: Rule = {
     metadata: {
       id: 'NEW-001',
       category: 'observability',
       severity: 'warning',
       tags: [],
       appliesTo: ['service'],
       standardsSection: '...',
       autoFixAvailable: false,
     },
     validate(context, resolved) { /* return Violation[] */ },
     // fix?:    only when autoFixAvailable: true
     explain() { /* return text */ },
   };
   ```
3. Add fixtures under `__fixtures__/NEW-001/`.
4. Write `RULE-XXX.test.ts` next to the rule.
5. Register it in `packages/standards-core/src/index.ts`.
6. `pnpm --filter @genesis/standards-core test` — must be green.

### Add a CLI command

1. Create `packages/cli/src/commands/<name>.ts` exporting `build<Name>Command(): Command`.
2. Register it in `packages/cli/src/index.ts`.
3. Route output through `getPrinter()` / `c` (theme) / `withSpinner` from `src/ui/`. Don't write raw `process.stdout` for human output — that bypasses the printer/quiet/no-color logic.
4. Add `<name>.test.ts` next to the source.
5. If the command emits structured output, support `--json`.
6. Add real examples via `.addHelpText('after', ...)`.

### Touch the CLI UX

- Decoration is gated by `configureTheme(...)` in `src/index.ts`. Read [`packages/cli/README.md`](./packages/cli/README.md#ui-architecture) first.
- **Hard rule:** `src/output/json-formatter.ts` and `src/output/ado-formatter.ts` are **byte-frozen** and have regression tests. Changes there break consumers — don't touch them unless that's explicitly the goal.
- Update / extend the snapshots in `src/commands/__snapshots__/` with `pnpm --filter @genesis/cli test -- -u`.

### Author an external plugin

See [`docs/plugin-authoring.md`](./docs/plugin-authoring.md).

---

## 4. Coding standards

- **ESM everywhere.** `"type": "module"` in every package; relative imports **must** end in `.js` (this is a Node ESM requirement, not optional).
- **Strict TS.** `strict`, `noUncheckedIndexedAccess`. No `any`.
- **Exact-pinned dependencies.** No `^` / `~` in `package.json`. Match existing pins.
- **Tests next to source.** `foo.ts` + `foo.test.ts`. Fixtures under `__fixtures__/`.
- **Use `@jest/globals`** for `describe / test / expect` imports in CLI/engine packages. Projen-genesis uses ambient `@types/jest`.
- **Lint passes with `--max-warnings 0`.**

### Pre-commit checklist

```bash
pnpm lint                              # or `pnpm lint:fix`
pnpm typecheck
pnpm test                              # unit tests
pnpm test:e2e                          # only if you touched cross-package behavior
```

---

## 5. Testing

### Unit

```bash
pnpm test                                              # all packages
pnpm --filter @genesis/cli test                        # one package
pnpm --filter @genesis/cli test -- validate.test.ts    # one file
pnpm --filter @genesis/cli test -- -u                  # update snapshots
```

ESM Jest requires `cross-env NODE_OPTIONS=--experimental-vm-modules jest` — this is baked into every package's `test` script. Don't run bare `jest` directly.

### E2E

```bash
pnpm test:e2e
```

This compiles `engine`, `cli`, and `mcp` first, then runs `tests/e2e/*.e2e.test.ts` which spawn the built CLI against the fixture projects under `tests/e2e/fixture-*`. The suite covers `validate`, `fix`, `migrate`, `scaffold`, `config`, plugins, and MCP.

### CLI test convention

Tests run with `NO_COLOR=1` via `packages/cli/src/test/setup-no-color.ts` so assertions match plain strings. Snapshot coverage in `packages/cli/src/commands/__snapshots__/` locks the layout of text-formatter, explain, and search output.

---

## 6. Release

Releases are managed manually for now — bump the affected package `version` field, update [`CHANGELOG.md`](./CHANGELOG.md), tag, and publish via `pnpm --filter <pkg> publish`. A release-automation tool can be re-introduced later; the previous Changesets setup was removed to keep the toolchain minimal.

---

## 7. CI

`.github/workflows/ci.yml` runs `pnpm lint` → `pnpm typecheck` → `pnpm test` → `pnpm test:e2e` on `main` and PR triggers. Keep it green.

---

## 8. Where to ask

- Look at [`HANDOFF.md`](./HANDOFF.md) — that's the running state of in-flight work.
- Read [`docs/platform-spec.md`](./docs/platform-spec.md) for original design intent.
- Read [`docs/standards.md`](./docs/standards.md) for what the rules are encoding.
