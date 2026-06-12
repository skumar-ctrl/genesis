# Spec — OpenAPI as the Source of Truth (`genesis sync`)

| | |
|---|---|
| **Status** | Draft for implementation |
| **Owner** | Platform Team |
| **Audience** | The developer implementing the feature (junior-friendly) |
| **Methodology** | [Spec-driven development](https://github.com/owainlewis/youtube-tutorials/tree/main/tutorials/spec-driven-development) — Spec → Task → Review → Commit, fresh context per task |
| **Task list** | [`tasks.md`](./tasks.md) — do the tasks in order |
| **References** | [`reference/openapi-extensions.md`](./reference/openapi-extensions.md) · [`reference/type-mapping.md`](./reference/type-mapping.md) · [`reference/naming-conventions.md`](./reference/naming-conventions.md) · [`reference/example-openapi.yaml`](./reference/example-openapi.yaml) |

---

## Feature Name

**OpenAPI as the Source of Truth** — a configuration-driven workflow where
`docs/openapi.yaml` is the single source of truth for a microservice's data
models and HTTP routes, and `genesis sync` generates and wires all the
corresponding TypeScript code.

## Why

Today the API document and the implementation drift apart: a developer can add a
route in `src/routes/router.ts` that no one documented, or document an endpoint
that was never built. This feature makes the document **authoritative** —
developers spend their time writing configuration (the OpenAPI file), and Genesis
deterministically generates standards-compliant models, repositories, services,
handlers, routes, and DTOs from it, then continuously proves the code still
matches the document.

## What

A concrete, verifiable deliverable in three parts:

1. **A new package `@genesis/codegen`** that turns an OpenAPI 3.1 document
   (annotated with `x-its-*` extensions) into an in-memory model and a set of
   generated files: DynamoDB table resources, entity models, repositories with
   CRUD, services with CRUD, handlers, routes, request/response/error DTOs — all
   wired together and all passing `genesis validate` with **zero** violations.
2. **A new CLI command `genesis sync`** that applies the generation to a project
   (`genesis sync`), previews it (`--dry-run`), checks for drift without writing
   (`--check`, for CI), and optionally emits a typed SDK (`--sdk`).
3. **A `SYNC-*` rule family** in `@genesis/standards-core` so that `genesis
   validate` reports any route, entity, type, or generated artifact that is out
   of sync with the document as a violation.

Done = a developer can: scaffold a service → add an entity and an endpoint to
`docs/openapi.yaml` → run `genesis sync` → get compiling, tested, wired,
zero-violation code → and `genesis validate` stays green only while the document
and code agree.

## Constraints

### Must

- **Be additive and off by default.** The feature is gated by a config flag
  (`sync.enabled`, default `false`). Existing projects, the existing scaffolder
  output, and every current test must behave **identically** when the flag is
  unset. New CLI command and new rules only.
- **Reuse the existing toolchain and conventions** (see *Current State*): TS
  5.5.4, ESM with `.js` import specifiers, Node ≥ 20, pnpm 9 workspaces, Jest 29 +
  ts-jest ESM preset, exact-pinned dependencies (no `^`/`~`), tests next to source
  with `__fixtures__/`, strict TS (`noUncheckedIndexedAccess`, no `any`).
- **Generated code passes all existing rules.** Every generator's output must
  satisfy ARCH/API/DATA/OBS/INFRA/SEC/TEST rules. In particular: ULID ids
  (DATA-001), `createdAt`/`updatedAt` (DATA-002), one table per entity (DATA-003),
  repository pattern / no ORM (DATA-004), conditional writes (DATA-005), the
  chassis router shape (`ExtendedRoute`, `composeRoutes`, `buildRouter`).
- **Be idempotent.** Running `genesis sync` twice with no document change writes
  nothing and reports "in sync". Hand edits to non-generated regions are preserved.
- **Use the existing UI layer** (`packages/cli/src/ui/`): printer, theme,
  spinner, symbols — never raw `process.stdout` for human output.
- **Use `writeFileForce`** (`@genesis/engine`, `ast/writable.ts`) for all writes,
  so Projen-managed read-only files don't cause `EPERM` on Windows.
- **Cover every new line** with unit tests; cover the data/API layers with
  integration tests (DynamoDB Local) and the full flow with an E2E test.

### Must Not

- **Must not** change the byte output of `src/output/json-formatter.ts` or
  `src/output/ado-formatter.ts` (regression-tested, machine-consumed).
- **Must not** change existing command names, args, flags, or exit codes
  (`0` ok / `1` violations / `2` exception). New flags are additive only.
- **Must not** introduce an ORM, single-table design, or `uuid` (violates
  DATA-001/003/004).
- **Must not** silently overwrite hand-written code. A managed file that was
  edited by hand is reported as drift (SYNC-004), not clobbered without consent.
- **Must not** add heavy/unpinned dependencies. Prefer the libraries already in
  the repo; any new dependency is exact-pinned and justified in its task.

### Out of Scope (this spec)

- Persistence backends other than DynamoDB (the design leaves a `PersistenceStrategy`
  seam; only the DynamoDB strategy is implemented).
- GraphQL / event schemas / async APIs.
- Generating IaC for anything beyond the DynamoDB table + API events already in
  `template.yaml`.
- Publishing the generated SDK to a registry (we generate it; publishing is the
  existing `registry`/release flow's concern).
- Auto-editing business logic inside `custom` operations (we generate a typed
  stub; the developer fills it).

## Current State

> This section saves you from exploring. All paths are relative to the repo root.

**Monorepo (pnpm 9 workspaces).** Packages:

| Package | Path | Role |
|---|---|---|
| `@genesis/engine` | `packages/engine` | Rule types, runner, config, AST helpers, cache. Exports `Rule`, `Violation`, `RuleContext`, `GenesisConfig`, `writeFileForce`, etc. (`packages/engine/src/index.ts`). |
| `@genesis/standards-core` | `packages/standards-core` | 68 rules in `src/rules/<category>/RULE-XXX.ts`, registered in `src/index.ts`. Fixtures under `__fixtures__/`. |
| `@genesis/projen-genesis` | `packages/projen-genesis` | `GenesisAwsLambdaProject` + components in `src/components/` synth a zero-violation service. |
| `@genesis/cli` | `packages/cli` | `genesis` binary. Commands in `src/commands/<name>.ts` export `build<Name>Command(): Command`, registered in `src/index.ts`. UI in `src/ui/`. |
| `@genesis/mcp` | `packages/mcp` | MCP server exposing the same actions. |

**What a scaffolded service looks like today** (from
`packages/projen-genesis/src/components/`):

```
service/
├── docs/openapi.yaml          # OpenApiComponent — health + warmup only
├── template.yaml              # SamTemplateComponent — fn + Api events, no tables
├── src/
│   ├── index.ts               # composeRoutes([routes]); buildRouter(...)
│   ├── routes/router.ts       # ExtendedRoute[] { method, path, handler, responseSchema }
│   ├── handlers/getHealth.ts  # async fn → { statusCode, body }
│   ├── handlers/getWarmup.ts
│   ├── schemas/health-response.json
│   ├── adapters/ .gitkeep
│   └── lib/ .gitkeep
└── genesis.config.yml
```

Key existing facts the generators must match:

- **Router contract** (`@its/chassislibs`): `composeRoutes(...)` + `buildRouter(...)`;
  each route is an `ExtendedRoute` `{ method, path, handler, responseSchema?, pathParams?, queryParams? }`. The handler is an `async` function. See `ChassisLibsComponent.ts`.
- **OpenAPI** lives at `docs/openapi.yaml`, JSON Schemas at `src/schemas/*.json`,
  and `openapi-typescript` already generates `src/schemas/generated.d.ts` (npm
  script `generate`). The generator can reuse this for response/request types.
- **SAM** `template.yaml` has a `Resources:` block with the function and `Events:`
  of `Type: Api`. DynamoDB tables are added here (logical id `<Table>Table`).
- **Rule shape** (`packages/engine/src/rule-engine/types.ts`): a `Rule` has
  `metadata`, optional `configSchema`/`defaultConfig`, `validate(context, config)`
  → `Violation[]`, optional `fix(...)`, and `explain()`. `RuleContext` already
  carries `openApiPath`, `samTemplatePath`, `genesisConfig`, `projectRoot`.
- **`RuleCategory`** is a fixed union in `types.ts` — adding a `'sync'` category is
  a one-line, additive change (Task T1b).
- **Config** (`GenesisConfig` in `types.ts`) has no `sync` block yet — adding one
  is additive.
- **Route parsing helpers** already exist for rules:
  `packages/standards-core/src/rules/api/helpers.ts` (`readRouteSources`,
  `extractRoutes`, `normalizeRoutePath`). The SYNC rules reuse these.
- **`writeFileForce`** (`packages/engine/src/ast/writable.ts`, exported from the
  engine index) writes through read-only attributes — use it for every file write.

---

## Technical Design

### 1. Architecture at a glance

A one-directional pipeline. Each stage has one responsibility and a typed
input/output, so stages are independently testable and replaceable (SOLID).

```
docs/openapi.yaml
   │ Loader            parse YAML, resolve $ref, structural OpenAPI checks
   ▼
OpenApiDocument (typed)
   │ IR Builder        read x-its-* + standard keys → domain model
   ▼
ServiceModel  { entities[], endpoints[], dtos[] }   ← the Intermediate Representation
   │ Validator         semantic + naming + type-compliance checks → Diagnostics
   ▼
ValidatedServiceModel
   │ Planner           compute desired artifacts; diff vs disk + manifest
   ▼
GenerationPlan  { create[], update[], delete[], unchanged[] }
   │ Generators        Strategy registry: one generator per artifact kind
   ▼
GeneratedFile[]  (in memory)
   │ Writer + Wirer    idempotent writes (markers/hashes) + merge wiring regions
   ▼
disk + .genesis/sync-manifest.json
```

The **CLI** (`genesis sync`) and the **rules** (`SYNC-*`) are two thin consumers
of this pipeline:
- `genesis sync` runs Loader→…→Writer.
- `genesis sync --check` and the SYNC rules run Loader→…→Planner and report the
  plan's `create`/`update`/`delete` sets as drift **without writing**.

### 2. The `@genesis/codegen` package

New workspace package `packages/codegen` (`@genesis/codegen`), depending on
`@genesis/engine` (for `writeFileForce`, config types) and the existing YAML lib
(`js-yaml`, already in the tree). Public surface (barrel `src/index.ts`):

```ts
export interface SyncOptions {
  projectRoot: string;
  openApiPath?: string;          // default <root>/docs/openapi.yaml
  mode: 'apply' | 'check' | 'dry-run';
  emitSdk?: boolean;
  config: SyncConfig;            // from genesis.config.yml > sync
}
export interface SyncReport {
  plan: GenerationPlan;          // create/update/delete/unchanged
  diagnostics: Diagnostic[];     // validator findings (errors/warnings)
  wrote: string[];               // files written (empty in check/dry-run)
  inSync: boolean;
  durationMs: number;
}
export function sync(options: SyncOptions): Promise<SyncReport>;     // the one entry point
export function buildServiceModel(doc: OpenApiDocument): ServiceModel; // exposed for rules/tests
export { /* IR types, type-map, names, generator registry */ };
```

Internal layout (one folder per pipeline stage — see `tasks.md` for the exact files):

```
packages/codegen/src/
├── index.ts
├── loader/            openapi-loader.ts        (parse + $ref + structural)
├── ir/                model.ts (types)  extensions.ts  names.ts  type-map.ts
│                      build-entities.ts  build-endpoints.ts  validate.ts
├── plan/              planner.ts  manifest.ts  hash.ts
├── generators/        registry.ts  generator.ts (interface)
│                      entity-model.generator.ts  dynamo-table.generator.ts
│                      repository.generator.ts  dto.generator.ts
│                      handler.generator.ts  service.generator.ts
│                      route.generator.ts  test.generator.ts  sdk.generator.ts
├── write/             writer.ts  markers.ts  wirer.ts
└── sync.ts            orchestrates the stages
```

### 3. Intermediate Representation (the `ServiceModel`)

The IR is the contract between "reading the document" and "writing code". It is a
plain, serialisable data structure (no behaviour), which makes it trivial to
snapshot-test and to diff.

```ts
interface ServiceModel {
  service: { name: string; persistence: 'dynamodb'; generateSdk: boolean };
  entities: EntityModel[];
  endpoints: EndpointModel[];
  dtos: DtoModel[];              // request/response/error shapes (non-entity schemas)
  sourceHash: string;           // sha256 of the canonicalised document
}

interface EntityModel {
  name: string;                 // PascalCase, e.g. 'Order'
  table: { logicalName: string; physicalNameEnvVar: string; keyPrefix: string };
  keys: { partition: string; sort?: string };
  indexes: IndexModel[];
  ttlField?: string;
  fields: FieldModel[];
  jsonPointer: string;          // for diagnostics, e.g. components.schemas.Order
}

interface FieldModel {
  name: string;                 // camelCase
  tsType: string;               // resolved by type-map
  jsonSchema: unknown;          // the field's JSON Schema fragment
  dynamoAttr: 'S' | 'N' | 'BOOL' | 'L' | 'M' | 'NULL';
  required: boolean;
  nullable: boolean;
  description?: string;
  immutable: boolean;
  generated?: 'ulid' | 'timestamp:create' | 'timestamp:update' | 'version';
}

interface IndexModel { name: string; type: 'gsi' | 'lsi'; partition: string; sort?: string; projection: 'all' | 'keys_only' | 'include'; attributes?: string[]; }

interface EndpointModel {
  operationId: string;          // camelCase, unique
  method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  path: string;                 // as written, e.g. /orders/{orderId}
  summary: string;
  description?: string;
  tags: string[];
  auth: 'none' | 'jwt' | 'apiKey' | 'iam';
  entity?: string;              // links to EntityModel.name
  operation: 'create' | 'get' | 'list' | 'update' | 'delete' | 'custom';
  idempotent: boolean;
  pathParams: ParamModel[];
  queryParams: ParamModel[];
  requestDto?: string;          // DtoModel.name
  responses: ResponseModel[];   // status → dto/entity ref
  jsonPointer: string;
}
```

`buildServiceModel(doc)` is **pure** (no I/O) so it can be unit-tested with inline
documents and reused by the SYNC rules.

### 4. Pipeline stages (responsibilities & key decisions)

- **Loader** (`loader/openapi-loader.ts`): read the file, `js-yaml` parse, resolve
  internal `$ref`, and run a minimal structural validation (it *is* an OpenAPI
  3.1 object with `info`, `paths`, `components`). External `$ref` and remote refs
  are **errors** with a clear message (out of scope). Returns a typed
  `OpenApiDocument`. No `x-its-*` interpretation here.
- **IR Builder** (`ir/build-entities.ts`, `ir/build-endpoints.ts`): pure
  transforms. Uses `extensions.ts` (typed readers for every `x-its-*` key, with
  defaults) + `type-map.ts` + `names.ts`. Produces the `ServiceModel`.
- **Validator** (`ir/validate.ts`): runs the rules listed in
  [extensions §5](./reference/openapi-extensions.md#5-quick-validity-rules-enforced-by-the-ir-validator-task-t11)
  and [type-mapping §5](./reference/type-mapping.md#5-unmappable-inputs-hard-errors-in-t11).
  Emits `Diagnostic[]` (`{ severity, message, jsonPointer, fix }`). Errors abort
  generation; warnings don't.
- **Planner** (`plan/planner.ts`): asks every registered generator for its target
  files (path + intended content), hashes them, and diffs against (a) what's on
  disk and (b) the `.genesis/sync-manifest.json`. Produces `GenerationPlan` with
  `create`/`update`/`delete`/`unchanged`. **Deletes** are only proposed for files
  the manifest says Genesis previously generated and the document no longer needs
  (e.g. a removed endpoint) — never for hand-written files.
- **Generators**: see §5.
- **Writer + Wirer** (`write/`): see §7.

### 5. Generators — Strategy pattern + registry

One small interface, many implementations, registered in a list. This is the
**extensibility seam**: adding a new artifact kind (or a new persistence backend)
means adding a generator, not editing a switch statement (Open/Closed).

```ts
interface Generator {
  readonly kind: string;                       // 'entity-model', 'repository', …
  /** Pure: model in, files out. No disk I/O. */
  generate(model: ServiceModel, ctx: GeneratorContext): GeneratedFile[];
}
interface GeneratedFile {
  path: string;                                // relative to projectRoot
  contents: string;
  ownership: 'full' | 'region';               // full file vs marker region
  regionId?: string;                           // for 'region' (e.g. 'routes')
  sourcePointer: string;                       // json pointer it came from
}
```

Generators to implement (each its own task, each with snapshot + rule-compliance tests):

| Generator | Emits | Must satisfy |
|---|---|---|
| `entity-model` | `src/models/<e>.model.ts` (`interface`) | strict TS, no `any` |
| `dynamo-table` | `template.yaml` table resource + IAM + env (region merge) | DATA-003 (one table/entity), ARCH-007/008 |
| `repository` | `src/repositories/<e>.repository.ts` + port + test | DATA-001/002/004/005 |
| `dto` | `src/dtos/<op>.dto.ts` | type-map, no `any` |
| `service` | `src/services/<e>.service.ts` + port + test | ARCH layering |
| `handler` | `src/handlers/<op>.ts` + test | API-004..007, OBS-001 |
| `route` | `src/routes/router.ts` entries (region) | API-003 (pathParams/queryParams), chassis shape |
| `json-schema` | `src/schemas/<e>.json` | API-001/002 |
| `test` | unit tests for generated code | TEST-001..005 |
| `sdk` | `sdk/` typed client package (opt-in) | compiles standalone |

`GeneratorContext` carries the naming module, type-map, and config so generators
stay dependency-injected and pure (Dependency Inversion).

### 6. Code generation technique

Generators build TypeScript **as text** from small, well-tested template
functions — not string-concatenation soup. Two acceptable techniques, pick per
artifact:
1. **Template functions** returning strings (preferred for whole-file artifacts;
   easiest to snapshot-test). Keep templates in the generator file; no external
   template engine dependency.
2. **`ts-morph`** (already a dependency, used by `packages/engine/src/ast/`) for
   **surgical edits** to existing files where AST precision matters (e.g.
   inserting a route into an array, adding an import). Use this in the Wirer.

All generated TS must be prettier-clean and eslint-clean (`--max-warnings 0`) to
satisfy INFRA-006/007 — generators emit already-formatted output; an
integration test runs the project's own `pnpm lint` over generated code.

### 7. Idempotency & code ownership

Two ownership modes (carried on every `GeneratedFile`):

- **`full`** — Genesis owns the entire file. It carries the managed header from
  [naming §6](./reference/naming-conventions.md#6-generated-file-header-every-fully-managed-file)
  with a `genesis:managed sha256:<hash>` line. On sync, the Writer compares the
  on-disk hash to the manifest:
  - file absent → **create**;
  - present and hash matches manifest → **unchanged** (skip);
  - present and content equals new content → **unchanged**;
  - present, differs from new content, but on-disk hash == manifest hash (i.e.
    only the document changed) → **update** (safe overwrite);
  - present, and on-disk hash != manifest hash (**hand-edited**) → **conflict**:
    in `apply` mode require `--force` (else skip + warn); in `check` mode emit
    SYNC-004 drift.
- **`region`** — Genesis owns only the span between
  `// genesis:<id>:start` and `// genesis:<id>:end`. The Wirer replaces only that
  span, preserving everything outside it. Used for `src/routes/router.ts`
  (imports region + routes array region) and any future DI container.

The **manifest** `.genesis/sync-manifest.json`:

```jsonc
{
  "version": 1,
  "openApiHash": "sha256:…",
  "generatedAt": "2026-06-11T…Z",
  "artifacts": [
    { "path": "src/handlers/createOrder.ts", "kind": "handler",
      "ownership": "full", "sha256": "sha256:…", "source": "#/paths/~1orders/post" }
  ]
}
```

`.genesis/` is already git-ignored by the scaffolder, and `genesis fix` already
ensures `.genesis/` is in `.gitignore` — reuse that.

### 8. Drift detection — the `SYNC-*` rule family

These run inside the normal `genesis validate` and make "out of sync = violation"
real. Each is a standard `Rule` in `packages/standards-core/src/rules/sync/`,
registered in `src/index.ts`, **skipped when `sync.enabled` is false** (guard at
the top of `validate`, reading `context.genesisConfig`).

| Rule | Checks | Severity |
|---|---|---|
| `SYNC-001` | Every route in `src/routes/router.ts` corresponds to an operation in `docs/openapi.yaml` (no undocumented routes). | error |
| `SYNC-002` | Every operation in the document has its generated artifacts present and registered (route + handler + service method + DTOs). | error |
| `SYNC-003` | Every `x-its-entity` has a matching model + repository + table resource, and the fields agree. | error |
| `SYNC-004` | No `full`-ownership generated file has been hand-edited (on-disk hash == manifest hash). | warning (configurable) |
| `SYNC-005` | Type compliance: request/response DTOs match the document's schemas (cross-checked via the regenerated `ServiceModel`, not by re-reading TS). | error |

Implementation reuse: SYNC-001/002 use `readRouteSources` from
`api/helpers.ts` and `buildServiceModel` from `@genesis/codegen`; the rules
depend on `@genesis/codegen` (allowed — standards-core already depends on engine).

### 9. The `genesis sync` command

`packages/cli/src/commands/sync.ts`, `buildSyncCommand(): Command`, registered in
`packages/cli/src/index.ts` (alphabetically, between `scaffold` and `search`).

```
genesis sync [path]
  --check         Report drift and exit non-zero; write nothing (CI mode)
  --dry-run       Print the plan; write nothing
  --force         Overwrite hand-edited managed files (with confirmation)
  --sdk           Also generate the typed client SDK
  --yes           Skip confirmation prompts (non-TTY safe)
  --json          Structured SyncReport for tooling
  # plus the global --no-color / --quiet / --verbose
```

Behaviour & UX (uses `src/ui/`):
- Spinner while the pipeline runs (`withSpinner`).
- Grouped, colored plan output: `+ create`, `~ update`, `- delete`, `= unchanged`
  counts; a tree of touched files; a summary banner.
- `--dry-run`/`--check` never write; `--check` exits `1` if the plan is non-empty
  or any error diagnostic exists, `0` if in sync (CI gate).
- On conflicts (hand-edited managed files) without `--force`: skip them, list
  them, and print a "next steps" block (mirrors the scaffold command's style).
- Exit codes: `0` ok/in-sync, `1` drift in `--check` / validation errors,
  `2` exception.

### 10. Feature flag & config

Additive `sync` block on `GenesisConfig` (`packages/engine/src/rule-engine/types.ts`):

```yaml
# genesis.config.yml
sync:
  enabled: true            # default false — feature is opt-in
  persistence: dynamodb    # only dynamodb today
  generateSdk: false
  drift: error             # severity for SYNC-001/002/003/005 (SYNC-004 separate)
  managedDirs:             # safety fence for deletes
    - src/models
    - src/repositories
    - src/services
    - src/handlers
    - src/dtos
    - src/schemas
```

`loadConfig` passes the block through unchanged; `resolveRuleConfig` is untouched.
`genesis sync` reads `sync` directly; SYNC rules read `context.genesisConfig.sync`.
When `enabled` is false: `genesis sync` prints "sync is disabled (set
`sync.enabled: true`)" and exits `0`; SYNC rules return `[]`.

### 11. Scaffold integration (openapi-first)

The scaffolder flips to "document first":
1. `OpenApiComponent` writes a **richer** starter `docs/openapi.yaml` (health +
   warmup, the `x-its-service` block, and a commented example entity/endpoint so
   the developer sees the shape) — still zero-violation.
2. `GenesisConfigComponent` writes `sync.enabled: true` in the scaffolded
   `genesis.config.yml` (new services opt in; the global default stays `false`).
3. After synth, `genesis scaffold` invokes the codegen pipeline once (equivalent
   to `genesis sync --yes`) so the day-0 project already contains generated code
   for whatever is in the starter document, and **passes `genesis validate` with
   zero violations** (existing guarantee preserved).

### 12. SDK / API client generation

`sdk.generator.ts`, behind `--sdk` / `x-its-service.generateSdk`. Emits a small,
standalone typed client package under `sdk/`:
- Types come from the document via the existing `openapi-typescript` script
  output (`generated.d.ts`) — reused, not reinvented.
- A thin `fetch`-based client with one method per `operationId`, typed request &
  response, base-URL + auth-header injection. No heavy generator dependency.
- The SDK package has its own `package.json` + build + a smoke test that it
  type-checks. Publishing is out of scope.

---

## Non-Functional Requirements

### Performance (must be "extremely performant")

- **Hash-gated**: skip the entire pipeline when the document's `sourceHash`
  equals the manifest's `openApiHash` and all artifact hashes match — `genesis
  sync` on an unchanged project does **zero** file writes and returns in
  single-digit ms (assert in a test).
- **Pure core, single I/O pass**: Loader reads once; generators are pure and run
  in memory; the Writer performs one batched write pass. No generator touches disk.
- **Incremental**: the Planner only marks artifacts whose source pointer changed.
- **Parallelisable**: independent generators run via `Promise.all`; ordering only
  matters at the Wirer (which runs last).
- **Benchmark task** (T40): a fixture document with 25 entities × 5 operations
  generates in a budgeted time; the budget is asserted to catch regressions.

### Extensibility & SOLID

| Principle | How the design honours it |
|---|---|
| **S**ingle responsibility | One stage per concern (Loader/IR/Validator/Planner/Generators/Writer); one generator per artifact kind. |
| **O**pen/closed | New artifact kinds & backends add a `Generator`/`PersistenceStrategy`; the registry and pipeline don't change. |
| **L**iskov | Every generator honours the `Generator` contract (pure, files-out); swappable in tests with fakes. |
| **I**nterface segregation | Small interfaces (`Generator`, `PersistenceStrategy`, `NameStrategy`, `TypeMapper`) instead of one god object. |
| **D**ependency inversion | Generators depend on `GeneratorContext` abstractions; the CLI depends on the `sync()` facade, not internals. |

Patterns used (name them in code comments): **Pipeline** (stages), **Strategy**
(generators, persistence), **Registry** (generator list), **Template Method**
(shared generator scaffolding), **Facade** (`sync()`), **Builder** (`ServiceModel`).

### UI/UX

- Human output is grouped, colored, and scannable (plan summary + tree + banner),
  honouring `--no-color`/`--quiet`/non-TTY auto-suppression (reuse `src/ui/`).
- Every error/diagnostic prints the **JSON pointer** into `openapi.yaml` and a
  one-line, copy-pasteable fix.
- `--dry-run` and `--check` give a confident "here's exactly what would happen".
- Destructive actions (deletes, overwriting hand-edits) require confirmation
  unless `--yes`/`--force`, mirroring `genesis fix`/`scaffold`.
- `genesis explain SYNC-001` works like any other rule (the `explain()` returns
  rationale + example).

## Edge Cases & Boundary Conditions (must be tested)

| # | Case | Required behaviour |
|---|---|---|
| 1 | Empty document / no `paths` / no entities | No-op plan; "in sync"; exit 0. |
| 2 | `format: uuid` on a field | Validator error (DATA-001), names pointer + ULID fix. Abort. |
| 3 | Duplicate `operationId` | Validator error, lists both pointers. Abort. |
| 4 | Route in `router.ts` not in document | SYNC-001 error on validate; `sync` leaves it but warns. |
| 5 | Operation in document with no generated artifact | SYNC-002 error; `sync` creates it. |
| 6 | Entity key references a missing/optional field | Validator error. |
| 7 | Key/index field is non-scalar (array/object) | Validator error (keys must be S/N). |
| 8 | Hand-edited managed file | Conflict: skip + SYNC-004 unless `--force`. |
| 9 | Renamed entity/field | Old artifacts become `delete` (manifest-tracked); new ones `create`; deletes confined to `managedDirs` and require confirmation. |
| 10 | Reserved TS / DynamoDB word as field name | Quoted property / `ExpressionAttributeNames` mapping (naming §7). |
| 11 | `nullable` + optional + `default` combinations | Type-map rows; tested matrix. |
| 12 | Unknown `x-its-*` key (typo) | Validator warning. |
| 13 | Read-only (Projen) target file on Windows | `writeFileForce` clears/restores the read-only bit; no `EPERM`. |
| 14 | `sync.enabled: false` | `sync` no-ops with a hint; SYNC rules return `[]`. |
| 15 | External/remote `$ref` | Loader error (out of scope), clear message. |
| 16 | `custom` operation | Typed stub generated; compiles; handler returns a clearly-marked not-implemented until filled. |
| 17 | Running `sync` twice | Second run writes nothing ("in sync"). |
| 18 | Large document (25×5) | Within performance budget (T40). |

## Testing Strategy

Every task in [`tasks.md`](./tasks.md) lists its own tests. The standards:

- **Unit** (Jest, next to source): every pure module (loader, extensions,
  type-map, names, IR builders, validator, planner, each generator, markers,
  manifest, wirer). Generators use **snapshot tests** on emitted text. The
  type-map and naming modules are exhaustively table-tested.
- **Integration**: (a) run the **project's own** `pnpm lint`/`tsc`/`jest` over a
  generated fixture project to prove generated code compiles, lints, and its
  generated tests pass; (b) repository tests run against **DynamoDB Local**
  (testcontainers or the `amazon/dynamodb-local` image) to prove CRUD + indices +
  conditional writes actually work.
- **Rule-compliance**: for representative generated output, run the real
  `@genesis/engine` runner with `@genesis/standards-core` and assert **zero**
  violations (this is the teeth behind "scaffolded code never has violations").
- **E2E** (`tests/e2e/*.e2e.test.ts`, the existing harness): scaffold → edit
  `docs/openapi.yaml` (add entity + endpoint) → `genesis sync` → `genesis
  validate` (0 violations) → `pnpm build`/`pnpm test` in the generated project →
  `genesis sync --check` (in sync). Also: introduce drift (hand-add a route) →
  `genesis validate` reports SYNC-001 → exit 1.
- **Regression guards**: assert `json-formatter`/`ado-formatter` bytes unchanged;
  assert that with `sync.enabled` unset, `genesis validate` output on existing
  fixtures is byte-identical to before.

## Acceptance Criteria

The feature is **done** when all of the following are objectively true:

1. `pnpm -r build && pnpm -r test && pnpm test:e2e` are green, including the new
   `@genesis/codegen` package and the new E2E flow.
2. With `sync.enabled: true`, on the reference document
   ([`example-openapi.yaml`](./reference/example-openapi.yaml)) `genesis sync`
   generates models, repositories (CRUD), services (CRUD), handlers, routes,
   DTOs, JSON Schemas, and the DynamoDB table — all wired — and the project then
   passes `genesis validate` with **0 violations**.
3. `genesis sync` is **idempotent** (second run writes nothing; "in sync").
4. `genesis sync --check` exits `1` on drift and `0` when in sync; SYNC-001..005
   appear in `genesis validate` output when out of sync.
5. Generated DynamoDB repository code uses ULID ids, `createdAt`/`updatedAt`,
   one table per entity, the repository pattern, and `ConditionExpression`
   (DATA-001..005), proven by both rule-compliance tests and DynamoDB-Local
   integration tests.
6. With `sync.enabled` unset/false, **all** prior behavior and test output is
   unchanged; `json`/`ado` formatter bytes are unchanged.
7. The generated SDK (`--sdk`) type-checks standalone.
8. Performance budget (T40) holds; an unchanged project syncs with zero writes.
9. Docs updated: root `README.md` command table, `packages/cli/README.md`,
   `docs/getting-started.md`, and a new `packages/codegen/README.md`.

## Validation (run after the last task)

```bash
# 1. Everything builds & tests, including codegen + e2e
pnpm -r build && pnpm -r test && pnpm test:e2e

# 2. End-to-end on a real service
genesis scaffold demo-orders --yes
cd demo-orders
#   (replace docs/openapi.yaml with the reference example, or add an entity+endpoint)
genesis sync                       # generates + wires everything
genesis validate .                 # → 100/100, 0 violations
pnpm build && pnpm test            # generated code + generated tests pass
genesis sync                       # → "in sync", writes nothing (idempotent)
genesis sync --check               # → exit 0

# 3. Prove drift is caught
#   (hand-add a route to src/routes/router.ts that isn't in openapi.yaml)
genesis validate .                 # → SYNC-001 violation, exit 1
genesis sync --check               # → exit 1, lists the drift

# 4. Prove the flag is a real off-switch
#   (set sync.enabled: false in genesis.config.yml)
genesis sync                       # → "sync is disabled", exit 0
genesis validate .                 # → SYNC-* rules silent
```

## Glossary

- **IR / ServiceModel** — the in-memory domain model built from the document; the
  contract between reading and generating.
- **Managed file** — a file Genesis owns end-to-end (carries the managed header +
  hash).
- **Managed region** — a marker-delimited span Genesis owns inside an otherwise
  hand-written file (e.g. the routes array).
- **Drift** — any difference between what the document implies and what's on disk.
- **Manifest** — `.genesis/sync-manifest.json`, the record of what Genesis
  generated, used for safe updates/deletes and drift detection.
