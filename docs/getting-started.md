# Getting Started with Genesis

A 10-minute walkthrough — install, scaffold, validate, fix, explain. By the end you'll have a fully compliant AWS-Lambda TypeScript service on disk and know how to keep it compliant as it grows.

---

## 1. Install

### Prerequisites

- Node ≥ 20 — `node -v`
- pnpm ≥ 9 — `corepack enable && corepack prepare pnpm@9 --activate`
- Git

### Install the CLI

```bash
# Recommended: per-project devDep
mkdir my-service && cd my-service
pnpm init -y
pnpm add -D @genesis/cli
alias genesis="pnpm exec genesis"      # or use `pnpm exec genesis ...` directly

# Or global
pnpm add -g @genesis/cli
```

Verify:

```bash
genesis --help
genesis doctor    # environment self-check
```

---

## 2. Scaffold a brand-new service

```bash
cd ..
genesis scaffold orders-service --region eu-west-1
cd orders-service
pnpm install
pnpm build
genesis validate .
genesis sync --check
# → Score: 100/100  ✔ Compliant
```

What you got:

```
orders-service/
├── src/                  # chassis bootstrap + entry point
├── docs/openapi.yaml     # OpenAPI 3 contract
├── template.yaml         # SAM template (eu-west-1)
├── tests/{unit,integration,e2e}/
├── scripts/setup.cjs
├── genesis.config.yml    # projectType: service
├── package.json          # @its/orders-service with required deps + scripts
├── tsconfig.json         # strict + NodeNext + composite
└── .eslintrc.*           # ESLint with the standards rules
```

Every file exists because at least one rule requires it.

---

## 3. OpenAPI as source of truth workflow

Update `docs/openapi.yaml` first, then generate/reconcile code:

```bash
genesis sync .            # apply generated changes
genesis sync --dry-run    # preview without writing
genesis sync --check      # CI drift gate (exit 1 when out of sync)
```

When `sync.enabled: true` in `genesis.config.yml`, `genesis validate .` also runs `SYNC-*` drift rules.

---

## 4. Add Genesis to an existing service

```bash
cd path/to/legacy-service
pnpm add -D @genesis/cli
pnpm exec genesis config init      # writes a starter genesis.config.yml
pnpm exec genesis validate .
```

You'll usually see a non-100 score. Two paths forward:

### 3a. Auto-fix what you can

```bash
genesis fix .                      # interactive — prompts before applying
genesis fix . --rule TEST-001      # one rule at a time
genesis fix . --dry-run            # preview only
```

A backup is written under `.genesis/backups/`. Re-run `genesis validate .` to see the new score.

### 3b. Plan a full migration

```bash
genesis migrate . --plan-only       # writes .genesis/migration-plan.md
# Review the plan, then:
genesis migrate . --apply
```

The migration cache stores runs so you can compare score deltas (`▲` / `▼`) across attempts.

---

## 5. Understand a rule

```bash
genesis explain ARCH-001
# → Rule header, category badge, fix-availability,
#   then Description / Rationale / Example / Fix / Config sections
```

Typos get a "did you mean?" suggestion:

```bash
genesis explain ARC-001
# Unknown rule "ARC-001". Did you mean "ARCH-001"?
```

Find rules by topic:

```bash
genesis search logging
genesis search --tag observability
genesis search                         # interactive fuzzy filter on TTY
```

JSON output for tooling:

```bash
genesis explain ARCH-001 --json | jq .metadata.severity
genesis search logging --json
```

---

## 6. Day-to-day workflow

```bash
# While coding:
genesis validate .                # all rules, banner with score band

# Targeted:
genesis validate . --rule TEST-001 --rule TEST-002
genesis validate . --fix          # validate + auto-fix in one pass

# Before pushing:
genesis validate . --fail-on warning     # fail the script if any warning
```

### In CI (Azure DevOps)

```yaml
- script: pnpm exec genesis validate . --format ado --fail-on error
  displayName: Genesis standards
```

The `ado` formatter emits `##vso[task.logissue ...]` lines that surface as build issues. Exit codes: `0` clean, `1` violations, `2` exception.

### In CI (anything else)

```bash
genesis validate . --format json > violations.json
genesis validate . --format json | jq -e '.score >= 90'
```

JSON output is **byte-stable** — write tooling against it without fear.

---

## 7. Configure rules per-project

`genesis.config.yml`:

```yaml
projectType: service          # or library, production-service

rules:
  ARCH-001:
    enabled: true
    severity: error
  TEST-001:
    enabled: true
    severity: warning
    config:
      lines: 80               # branch threshold
      branches: 70

plugins:
  - my-team-plugin
```

Inspect resolved configuration:

```bash
genesis config show
genesis config show --json | jq .rules
genesis config rules --tag security    # filter
genesis config validate                # lint the config itself
```

---

## 8. Shell completions

```bash
# zsh
genesis completion zsh > ~/.zsh/completions/_genesis
# (ensure ~/.zsh/completions is on $fpath)

# bash
genesis completion bash >> ~/.bash_completion

# fish
genesis completion fish > ~/.config/fish/completions/genesis.fish
```

---

## 9. Next reading

- [`packages/cli/README.md`](../packages/cli/README.md) — full command + flag reference
- [`docs/standards.md`](./standards.md) — the standards Genesis enforces
- [`docs/plugin-authoring.md`](./plugin-authoring.md) — ship your own rules
- [`CONTRIBUTING.md`](../CONTRIBUTING.md) — work on Genesis itself
