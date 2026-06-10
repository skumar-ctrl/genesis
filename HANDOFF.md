# Genesis — Project Handoff

**Last updated:** 2026-06-09

This is the **short, current-state** handoff document. For overview and onboarding read [`README.md`](./README.md) and [`CONTRIBUTING.md`](./CONTRIBUTING.md). For deep design read [`docs/platform-spec.md`](./docs/platform-spec.md).

---

## Status snapshot

| Package | State | Tests |
|---|---|---|
| `@genesis/engine` | Stable. Types, runner, config, plugin loader, AST, cache, migration helpers. | green |
| `@genesis/standards-core` | All 68 rules implemented. | 360 ✅ |
| `@genesis/projen-genesis` | `GenesisAwsLambdaProject` + 6 components. Synth produces a zero-violation project. | 62 ✅ |
| `@genesis/cli` | All 9 commands shipped (config, validate, fix, scaffold, migrate, explain, search, doctor, completion). UI/UX overhaul complete — themed output, spinners, interactive flows, did-you-mean, shell completions, `--json` everywhere. | 91 ✅ |
| `@genesis/mcp` | Server + tool registry (validate / scaffold / explain / search / plugin-commands). | 4 ✅ |
| E2E suite | `tests/e2e/` — validate, fix, migrate, scaffold, config, plugins, mcp. | running |
| CI | `.github/workflows/ci.yml` — lint → typecheck → unit → e2e | running |

Everything described in the original T1–T19 plan is shipped. The repo is at a clean "ready for use and external contribution" point.

---

## What was completed in the most recent push

1. **CLI UI/UX overhaul** — `packages/cli/src/ui/` (theme, symbols, printer, spinner, table, box, errors, suggest) + global flags (`--no-color`, `-q`, `-v`, `--json`) + did-you-mean + sectioned explain layout + cli-table3 search/rules output + interactive `config init` + `doctor` + `completion`. JSON/ADO formatters frozen with regression guards.
2. **Repo cleanup** — removed ad-hoc `*-validate*.json` dumps, `.lint-report.json`, `.lint-nonparsing.txt`, and the duplicate UI/UX plan from the repo root. `.gitignore` updated to keep them out.
3. **Documentation pass** — root `README.md`, `CONTRIBUTING.md`, `docs/getting-started.md`, and per-package READMEs under each `packages/*/`. Long-form docs moved to `docs/` (standards, platform-spec, plugin-authoring).

---

## What is *not* here

- No `.git/` (this is a working directory, not yet a checked-in repo).
- No release automation — the previous Changesets setup was removed to keep the toolchain minimal. Bumps and CHANGELOG entries are manual until a replacement is chosen.
- No telemetry / analytics — out of scope.

## Known gaps (uncovered when global install was wired up)

Wiring `genesis` for global use (`scripts/install-local.ps1` / `.sh`) required fixing a plugin-loader fallback so `@genesis/standards-core` resolves when the CLI runs against an arbitrary cwd. With the fallback in place, `genesis scaffold` followed by `genesis validate` now actually runs the rules against the scaffolded project — and reveals that the scaffolder does **not** produce a 100/100 project today. Score is ≈ 86/100 with 8 violations:

| Rule | Severity | Gap |
|---|---|---|
| `ARCH-002` (×2) | error | `src/index.ts` template doesn't import `composeRoutes` / `buildRouter` from `@its/chassislibs` |
| `API-002` | error | `package.json` missing `docs:bundle` script |
| `API-005` (×2) | error | Handler stubs declare inline schemas instead of `$ref`-ing OpenAPI components |
| `INFRA-003` | error | `tsconfig.json` not in synth output (Projen writes it on `synth()` but not into the SampleFile set tests use) |
| `INFRA-006` | error | `.eslintrc.js` missing — Projen produces `.eslintrc.json` instead |
| `SETUP-004` | error | `package.json` missing `precommit` script |

The `packages/mcp/src/server.test.ts` "scaffold_service creates project that validates with zero violations" test was previously green because the loader returned 0 rules in that context — i.e. it passed vacuously. It now correctly fails. Either fix the six gaps in `@genesis/projen-genesis` components or relax the test to assert "0 *new* violations vs. baseline" rather than absolute zero. **None of this affects using `genesis` against existing services**, only the scaffolder's own output.

---

## Pointers for an incoming agent

| Want to… | Look at |
|---|---|
| Add a rule | [`CONTRIBUTING.md`](./CONTRIBUTING.md) §3, then `packages/standards-core/src/rules/<category>/` for the pattern |
| Touch the CLI UI | [`packages/cli/README.md`](./packages/cli/README.md) → "UI architecture", then `src/ui/*.ts` |
| Ship a third-party plugin | [`docs/plugin-authoring.md`](./docs/plugin-authoring.md) |
| Understand the standards | [`docs/standards.md`](./docs/standards.md) |
| Reproduce green tests | `pnpm install && pnpm build && pnpm test && pnpm test:e2e` |

---

## Invariants worth knowing

- **ESM everywhere** — relative imports end in `.js`. Test scripts use `cross-env NODE_OPTIONS=--experimental-vm-modules jest`.
- **Exact-pinned deps** — no `^`/`~` in `package.json`.
- **`src/output/json-formatter.ts` and `src/output/ado-formatter.ts` are byte-frozen** — they have regression tests asserting deep-equality and exact string. Don't touch unless changing the consumer contract.
- **Decoration auto-suppresses** for `--format json|ado`, non-TTY, `--no-color`, or `NO_COLOR=1`. Tests run with color OFF via `packages/cli/src/test/setup-no-color.ts`.
- **Exit codes:** `0` clean · `1` violations / validation failure · `2` exception.
