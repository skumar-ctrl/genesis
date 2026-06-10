# Changelog

All notable changes to this project will be documented in this file.

## Unreleased

### Added

- **`genesis registry` command suite** (`packages/cli/src/commands/registry.ts`) — `status`, `login`, `logout` for managing Azure Artifacts auth on the ITS feed. Default registry URL is hardcoded to the canonical ITS feed (`pkgs.dev.azure.com/ITS-Enterprise/ITSDev/_packaging/ITS.Chassislibs/npm/registry/`); the only per-developer input is the Azure DevOps PAT. Override via `--registry-url` for non-ITS feeds. Interactive prompt (single question) on TTY, non-interactive flags (`--token`, `--yes`) for scripts. Writes to `~/.npmrc` by default; `--project-scope` switches to `./.npmrc`. PATs auto base64-encoded; re-running replaces stale entries; unrelated `.npmrc` lines preserved.
- **Committed project-level `.npmrc`** (`packages/projen-genesis/src/components/GenesisConfigComponent.ts`): scaffolded services now ship with a committed `.npmrc` containing the canonical ITS feed URL + `always-auth=true` + a helpful comment header. `.npmrc.example` is now a reference for what the user-level `~/.npmrc` needs (auth-line template with `<TOKEN>` placeholder). This is the standard ITS split: project-level config is committable, credentials are per-developer.
- **`genesis scaffold` auth preflight**: before running `pnpm install`, the scaffolder checks whether `~/.npmrc` has a token for the canonical ITS registry. On a TTY without `--yes`, it offers a single PAT prompt inline. With `--yes` (or off-TTY), it skips install cleanly and surfaces concrete next-steps — the scaffolded files on disk are still complete and usable.
- **Documentation pass**: top-level `README.md`, `CONTRIBUTING.md`, `docs/getting-started.md`, `docs/README.md`, and focused per-package READMEs (`engine`, `standards-core`, `cli`, `projen-genesis`, `mcp`).
- Long-form docs moved under `docs/` (`standards.md`, `platform-spec.md`, `plugin-authoring.md`).
- `.gitignore` patterns for local validation / lint dumps.

### Changed

- `HANDOFF.md` rewritten as a short current-state snapshot — historical T1–T19 walkthrough retired now that the work is shipped.
- **CI migrated from Azure Pipelines to GitHub Actions** — replaced `azure-pipelines.yml` with `.github/workflows/ci.yml`; the workflow runs the same gate (`lint → typecheck → unit → e2e`) on pushes to `main`/`workitem/**`/`story/**` and PRs into `main`.

### Removed

- Ad-hoc dev artifacts from the repo root: `controlAccess-validate*.json`, `group-validate-*.json`, `user-validate*.json`, `.lint-report.json`, `.lint-nonparsing.txt`, and the duplicate UI/UX plan `genesis-design.md`.
- Tooling/config directories that aren't needed for current development: `.changeset/`, `.ai/`, `.serena/`. Removed the Changesets tooling (`@changesets/cli` devDep, `changeset` / `version-packages` / `publish-packages` scripts, the `Publish` stage in `azure-pipelines.yml`). Release is manual until a replacement is chosen.

### Fixed

- **CLI entrypoint detection through symlinks** (`packages/cli/src/index.ts`): `isEntrypoint()` now resolves `process.argv[1]` via `realpathSync` before comparing to `import.meta.url`. Required so `genesis` runs correctly when installed via `pnpm link --global` / `npm link -g`, where the binary is reached through a symlink and the two paths would otherwise mismatch.
- **Plugin loader fallback for globally-installed CLI** (`packages/engine/src/rule-engine/loader.ts`): when `@genesis/standards-core` isn't resolvable from the user's cwd (the common case for a global `genesis` install used against arbitrary projects), the loader now walks up `node_modules` ancestors from the CLI entrypoint's real path and loads the package via its manifest. This bypasses the CJS `createRequire().resolve()` ESM-exports quirk and means `genesis explain`, `genesis search`, `genesis doctor`, etc. work from any directory.
- **`pnpm install` spawn fails on Windows** (`packages/cli/src/commands/scaffold.ts`): `genesis scaffold` now uses `spawn('pnpm', …, { shell: true })` instead of `execFile('pnpm', …)` so Windows' `pnpm.CMD` / `pnpm.ps1` shim resolves via `PATHEXT`. Previously failed with `spawn pnpm ENOENT` on every Windows scaffold.
- **`pnpm install` failure during scaffold no longer destroys the scaffold output** (`packages/cli/src/commands/scaffold.ts`): when `pnpm install` exits non-zero (typically because the scaffold pulls private `@its/*` deps the user has no registry auth for), the scaffold now reports it as a soft warning, prints the actual error, gives explicit next-steps (`cd …; pnpm install` after configuring `.npmrc`), and exits `0` since the project files on disk are still valid. Previously it threw and made the whole command look like a hard failure.
- **Install-script PowerShell flow** (`scripts/install-local.ps1`): the script now also exports `PNPM_HOME` into the current process — previously only set `PATH`, which left `pnpm link --global` failing with `ERR_PNPM_NO_GLOBAL_BIN_DIR` on first run.

### Added

- `scripts/install-local.ps1` and `scripts/install-local.sh` — one-shot helpers that compile the CLI's dependencies and run `pnpm link --global` so `genesis` is available system-wide for local testing before any registry publish. Documented in the root README and CONTRIBUTING.

### Known regression (intentional)

- The `@genesis/mcp` test `scaffold_service creates project that validates with zero violations` now fails. It was previously passing because the loader returned 0 rules when the CLI ran against an arbitrary cwd (a real bug), so any scaffolded project trivially had "0 violations". With the loader fix above, the rules now run against the scaffolded project and surface 8 real gaps in the projen-genesis scaffolder (missing `precommit`/`docs:bundle` scripts, `.eslintrc.js` vs `.eslintrc.json`, inline route schemas, etc.). See `HANDOFF.md` for the full list. The CLI itself works correctly against real services; the gap is only in what the *scaffolder* produces.

## 0.1.0

Initial implementation:

- `@genesis/engine` — rule runtime, config loader, plugin loader, AST helpers, fingerprint cache, migration planner.
- `@genesis/standards-core` — 68 ITS rules across 10 categories.
- `@genesis/projen-genesis` — `GenesisAwsLambdaProject` synthesizes a zero-violation service.
- `@genesis/cli` — 9 commands (`config`, `validate`, `fix`, `scaffold`, `migrate`, `explain`, `search`, `doctor`, `completion`) with a themed, TTY-aware UX layer.
- `@genesis/mcp` — MCP server exposing the same actions to coding agents.
- E2E suite under `tests/e2e/`, CI via `azure-pipelines.yml`.
