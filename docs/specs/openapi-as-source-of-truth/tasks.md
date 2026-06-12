# Tasks — OpenAPI as the Source of Truth

> Read [`spec.md`](./spec.md) first. Do these tasks **in order**, one per fresh
> session: implement → run **Verify** → run **Tests** → commit → move on. Each
> task touches ≤ 3 source files (fixtures/`__fixtures__` data don't count) and is
> independently committable. A suggested commit message is given for each.
>
> Conventions for every task (don't repeat them in your head — they always apply):
> ESM with `.js` import specifiers · strict TS, no `any` · exact-pinned deps ·
> tests next to source · `pnpm --filter <pkg> build && … test` must be green
> before you commit · never touch `json-formatter.ts`/`ado-formatter.ts`.

**Legend:** 🟢 = pure/no-I/O (easiest to test) · 🔌 = wires into existing code ·
🧪 = ships generated tests.

---

## Milestone M0 — Feature flag & config plumbing

### T1 — Add the `sync` config block and `sync` rule category 🟢
- **What:** Extend `GenesisConfig` with an optional `sync` block (shape in
  [spec §10](./spec.md#10-feature-flag--config)) and add `'sync'` to the
  `RuleCategory` union. Default behaviour unchanged when absent.
- **Files:** `packages/engine/src/rule-engine/types.ts`;
  `packages/engine/src/config/loader.ts` (only if it allowlists keys — pass
  `sync` through untouched); `packages/engine/src/config/loader.test.ts`.
- **Verify:** `pnpm --filter @genesis/engine build`.
- **Tests:** a `genesis.config.yml` with a `sync:` block round-trips through
  `loadConfig` with no warnings; a config without it is byte-identical to today.
- **Commit:** `feat(engine): add sync config block and sync rule category`

### T1b — Default `sync.enabled` to false in the resolver 🟢
- **What:** Ensure anything reading `config.sync` gets `enabled: false` by default
  (helper `resolveSyncConfig(config): SyncConfig`). This is the off-switch.
- **Files:** `packages/engine/src/config/resolver.ts` (add helper + export);
  `packages/engine/src/config/resolver.test.ts`.
- **Verify:** `pnpm --filter @genesis/engine test`.
- **Tests:** absent block → `{ enabled: false, persistence: 'dynamodb', … }`;
  partial block → merged with defaults.
- **Commit:** `feat(engine): resolve sync config with safe defaults`

---

## Milestone M1 — `@genesis/codegen` package skeleton

### T2 — Create the package 🟢
- **What:** New workspace package `@genesis/codegen`. Mirror `packages/engine`'s
  `package.json`/`tsconfig.json`/jest setup exactly (ESM, ts-jest preset, same
  pinned versions). Depend on `@genesis/engine` and `js-yaml` (already pinned in
  the repo — reuse the same version).
- **Files:** `packages/codegen/package.json`; `packages/codegen/tsconfig.json`;
  `packages/codegen/jest.config.*` (match the sibling packages' filename/format).
- **Verify:** `pnpm install` resolves the workspace; `pnpm --filter
  @genesis/codegen build` (compiles an empty `src`).
- **Tests:** none yet.
- **Commit:** `chore(codegen): scaffold @genesis/codegen package`

### T3 — Barrel + `sync()` placeholder + build order 🟢
- **What:** `src/index.ts` barrel; `src/sync.ts` exporting `sync()` that throws
  `Not implemented`. Confirm `@genesis/codegen` builds before `@genesis/cli`/
  `@genesis/standards-core` in the workspace build order.
- **Files:** `packages/codegen/src/index.ts`; `packages/codegen/src/sync.ts`;
  `packages/codegen/src/sync.test.ts`.
- **Verify:** `pnpm --filter @genesis/codegen build && pnpm --filter
  @genesis/codegen test`.
- **Tests:** `import { sync } from '../index.js'` works; calling it rejects with
  `Not implemented` (placeholder, replaced in T26).
- **Commit:** `chore(codegen): add barrel and sync() placeholder`

---

## Milestone M2 — Loader & IR foundations (all 🟢 pure)

### T4 — IR types (`ServiceModel` and friends)
- **What:** Define every IR type from [spec §3](./spec.md#3-intermediate-representation-the-servicemodel):
  `ServiceModel`, `EntityModel`, `FieldModel`, `IndexModel`, `EndpointModel`,
  `ParamModel`, `ResponseModel`, `DtoModel`, plus `Diagnostic`, `GeneratedFile`,
  `GenerationPlan`. Types only.
- **Files:** `packages/codegen/src/ir/model.ts`; export from `src/index.ts`;
  `packages/codegen/src/ir/model.test.ts` (compile + a factory helper).
- **Verify / Tests:** a small `makeEmptyServiceModel()` factory type-checks and
  round-trips through `JSON.stringify`.
- **Commit:** `feat(codegen): define ServiceModel IR types`

### T5 — OpenAPI loader
- **What:** `loadOpenApi(path): OpenApiDocument` — read file, `js-yaml` parse,
  resolve **internal** `$ref`, minimal structural validation (has `openapi`,
  `info`, `paths`). External/remote `$ref` and unreadable files → thrown
  `CodegenError` with a clear message + JSON pointer.
- **Files:** `packages/codegen/src/loader/openapi-loader.ts`;
  `packages/codegen/src/loader/openapi-document.ts` (document types);
  `packages/codegen/src/loader/openapi-loader.test.ts`.
- **Fixtures:** copy [`reference/example-openapi.yaml`](./reference/example-openapi.yaml)
  into `packages/codegen/src/loader/__fixtures__/orders.yaml`.
- **Verify:** loads the fixture; resolves `$ref: '#/components/schemas/Order'`.
- **Tests:** happy path; missing file; external `$ref` rejected; non-OpenAPI doc
  rejected.
- **Commit:** `feat(codegen): add OpenAPI 3.1 loader with $ref resolution`

### T6 — Extension readers (`x-its-*`)
- **What:** Typed getters for every key in
  [openapi-extensions.md](./reference/openapi-extensions.md), with defaults and an
  `unknownExtensions(node)` collector for typo warnings. No model building yet.
- **Files:** `packages/codegen/src/ir/extensions.ts`;
  `packages/codegen/src/ir/extensions.test.ts`.
- **Verify / Tests:** each key parsed from the fixture; defaults applied;
  `x-its-persistence: postgres` → error; `x-its-typo` → collected as unknown.
- **Commit:** `feat(codegen): typed readers for x-its-* extensions`

### T7 — Naming module
- **What:** Case transforms (`kebab/pascal/camel/screamingSnake/pluralKebab`) and
  the per-entity/per-operation derivations + reserved-word handling from
  [naming-conventions.md](./reference/naming-conventions.md).
- **Files:** `packages/codegen/src/ir/names.ts`;
  `packages/codegen/src/ir/names.test.ts`.
- **Verify / Tests:** exhaustive table — `Order` → all artifact names;
  `order_item` → `OrderItem`; reserved words (`default`, `class`) handled;
  irregular plural (`category` → `categories`).
- **Commit:** `feat(codegen): centralised ITS naming module`

### T8 — Type-mapping module
- **What:** Pure `mapType(schema): { tsType, dynamoAttr, jsonSchema }` covering
  every row in [type-mapping.md](./reference/type-mapping.md); unmappable inputs
  return a `Diagnostic` (or throw `CodegenError`) naming the pointer + fix.
- **Files:** `packages/codegen/src/ir/type-map.ts`;
  `packages/codegen/src/ir/type-map.test.ts`.
- **Verify / Tests:** one assertion per mapping row; `format: uuid` → error with
  ULID fix; enum → union; array/object/$ref/nullable/additionalProperties.
- **Commit:** `feat(codegen): OpenAPI→TS→DynamoDB type mapping`

---

## Milestone M3 — IR builders & validator (all 🟢 pure)

### T9 — Build entities
- **What:** `buildEntities(doc): { entities, dtos }` — turn `x-its-entity`
  schemas into `EntityModel[]` (keys, indexes, fields via T7/T8) and non-entity
  schemas into `DtoModel[]`.
- **Files:** `packages/codegen/src/ir/build-entities.ts`;
  `packages/codegen/src/ir/build-entities.test.ts`.
- **Verify / Tests:** from the fixture, `Order` becomes an entity with key `id`,
  GSI `byCustomer`, ULID/timestamp/version fields flagged; `OrderItem`,
  `CreateOrderRequest`, `ErrorResponse` become DTOs.
- **Commit:** `feat(codegen): build entity + DTO models from the document`

### T10 — Build endpoints
- **What:** `buildEndpoints(doc): EndpointModel[]` — operations → endpoint models
  (method/path/auth/entity/operation/params/requestDto/responses).
- **Files:** `packages/codegen/src/ir/build-endpoints.ts`;
  `packages/codegen/src/ir/build-endpoints.test.ts`.
- **Verify / Tests:** all 6 fixture operations; path/query params; `x-its-auth`,
  `x-its-operation`, `x-its-entity`; response status→ref mapping; default auth
  inherited from document `security`.
- **Commit:** `feat(codegen): build endpoint models from the document`

### T11 — Validator + `buildServiceModel()`
- **What:** `validateServiceModel(model): Diagnostic[]` enforcing
  [extensions §5](./reference/openapi-extensions.md#5-quick-validity-rules-enforced-by-the-ir-validator-task-t11)
  + [type-map §5](./reference/type-mapping.md#5-unmappable-inputs-hard-errors-in-t11);
  and the public `buildServiceModel(doc)` that runs T9+T10+validate and computes
  `sourceHash`. Export both.
- **Files:** `packages/codegen/src/ir/validate.ts`;
  `packages/codegen/src/ir/build.ts`; `packages/codegen/src/ir/validate.test.ts`.
- **Verify / Tests:** clean fixture → no error diagnostics; mutated fixtures →
  duplicate `operationId`, `format: uuid`, missing key field, non-scalar key,
  entity without `createdAt`/`updatedAt`, unknown extension (warning). Edge cases
  1–7, 11, 12, 15 from [spec](./spec.md#edge-cases--boundary-conditions-must-be-tested).
- **Commit:** `feat(codegen): semantic validator and buildServiceModel facade`

---

## Milestone M4 — Generator framework & data-layer generators

### T12 — Generator interface + registry 🟢
- **What:** `Generator` interface, `GeneratedFile`, `GeneratorContext` (carries
  names, type-map, config) and a `GeneratorRegistry` (ordered list, `runAll`).
  [spec §5](./spec.md#5-generators--strategy-pattern--registry).
- **Files:** `packages/codegen/src/generators/generator.ts`;
  `packages/codegen/src/generators/registry.ts`;
  `packages/codegen/src/generators/registry.test.ts`.
- **Verify / Tests:** a fake generator registers and runs; `runAll` returns its
  files; ordering preserved.
- **Commit:** `feat(codegen): generator interface and registry`

### T13 — Entity-model generator 🟢
- **What:** Emit `src/models/<e>.model.ts` (`export interface <Entity>`), strict,
  no `any`, doc-commented from field descriptions.
- **Files:** `packages/codegen/src/generators/entity-model.generator.ts`;
  `…/entity-model.generator.test.ts`.
- **Verify / Tests:** snapshot of the `Order` interface; nested `OrderItem`
  imported; optional/nullable/enum rendered per type-map.
- **Commit:** `feat(codegen): entity model generator`

### T14 — JSON-Schema generator 🟢
- **What:** Emit `src/schemas/<e>.json` (draft-07) for each entity + response
  schema, matching the document (feeds API-001/002 + chassis `responseSchema`).
- **Files:** `packages/codegen/src/generators/json-schema.generator.ts`;
  `…/json-schema.generator.test.ts`.
- **Verify / Tests:** snapshot; ULID pattern (not `uuid`); `required` array
  correct; `additionalProperties:false`.
- **Commit:** `feat(codegen): JSON schema generator`

### T15 — DynamoDB table generator 🔌
- **What:** Emit a **region** fragment for `template.yaml` `Resources:` — one
  `AWS::DynamoDB::Table` per entity (PK/SK, GSIs, TTL, PAY_PER_REQUEST), the IAM
  policy on the function, and the `<ENTITY>_TABLE_NAME` env var. One table per
  entity (DATA-003).
- **Files:** `packages/codegen/src/generators/dynamo-table.generator.ts`;
  `…/dynamo-table.generator.test.ts`.
- **Verify / Tests:** snapshot of the `OrdersTable` resource + `byCustomer` GSI +
  TTL on `expiresAt`; env var `ORDERS_TABLE_NAME`; region marker ids stable.
- **Commit:** `feat(codegen): DynamoDB table resource generator`

### T16 — Repository generator 🧪
- **What:** Emit `src/repositories/<e>.repository.ts` — a `Port` interface +
  `class <Entity>Repository` using `@aws-sdk/lib-dynamodb` (`DynamoDBDocumentClient`,
  `PutCommand`/`GetCommand`/`UpdateCommand`/`DeleteCommand`/`QueryCommand`) with:
  `create` (ULID id, `createdAt`/`updatedAt`, `version=1`, `ConditionExpression:
  attribute_not_exists(<pk>)`), `getById`, `update` (sets `updatedAt`, bumps
  `version`, `ConditionExpression` on prior version), `delete`, and `queryBy<Index>`
  per GSI. Plus a colocated `*.repository.test.ts` (the generated project test).
- **Files:** `packages/codegen/src/generators/repository.generator.ts`;
  `…/repository.generator.test.ts`.
- **Verify / Tests:** snapshot proves DATA-001/002/005 patterns are present
  (`ulid()`, `createdAt`/`updatedAt`, `ConditionExpression`); one table only
  (DATA-003); no ORM import (DATA-004); the emitted test references DynamoDB Local.
- **Commit:** `feat(codegen): DynamoDB repository generator with CRUD`

---

## Milestone M5 — API-layer generators

### T17 — DTO generator 🟢
- **What:** Emit `src/dtos/<op>.dto.ts` — `<Op>Request`/`<Op>Response` types per
  operation, omitting `x-its-generated`/immutable fields from requests, aliasing
  the entity when a response body is the entity (naming §4).
- **Files:** `packages/codegen/src/generators/dto.generator.ts`;
  `…/dto.generator.test.ts`.
- **Verify / Tests:** `CreateOrderRequest` excludes `id/createdAt/version`;
  `UpdateOrderRequest` excludes immutables; `OrderPage` shape.
- **Commit:** `feat(codegen): request/response DTO generator`

### T18 — Service generator 🧪
- **What:** Emit `src/services/<e>.service.ts` — `Port` + `class <Entity>Service`
  with a method per linked operation. CRUD operations get a real body delegating
  to the repository; `custom` gets a typed stub with `// TODO`. Colocated test.
- **Files:** `packages/codegen/src/generators/service.generator.ts`;
  `…/service.generator.test.ts`.
- **Verify / Tests:** snapshot; `createOrder` calls `repository.create`; `custom`
  compiles and throws `NotImplemented`; constructor takes the repo port (DI).
- **Commit:** `feat(codegen): service generator with CRUD presets`

### T19 — Handler generator 🧪🔌
- **What:** Emit `src/handlers/<operationId>.ts` — thin async handler matching the
  existing chassis handler shape: parse/validate input, call the service, map
  errors to the chassis error envelope, return typed response. Colocated test.
- **Files:** `packages/codegen/src/generators/handler.generator.ts`;
  `…/handler.generator.test.ts`.
- **Verify / Tests:** snapshot matches `ChassisLibsComponent` style (returns
  `{ statusCode, body }`), no DynamoDB import in handler (ARCH layering), auth
  per `x-its-auth`.
- **Commit:** `feat(codegen): Lambda handler generator`

### T20 — Route generator 🔌
- **What:** Emit the **region** content for `src/routes/router.ts` — the import
  lines and the `ExtendedRoute[]` entries (method/path/handler/responseSchema/
  pathParams/queryParams) for every endpoint. Satisfies API-003.
- **Files:** `packages/codegen/src/generators/route.generator.ts`;
  `…/route.generator.test.ts`.
- **Verify / Tests:** snapshot of the routes region for the 6 fixture endpoints;
  `pathParams`/`queryParams` present with `format` (API-003); paths exactly match
  the document.
- **Commit:** `feat(codegen): route + router-wiring generator`

---

## Milestone M6 — Writer, manifest, planner, wirer

### T21 — Markers & hashing helpers 🟢
- **What:** Build/parse the managed-file header and `genesis:<id>:start/end`
  region markers; `contentHash(text)` (sha256, normalised line endings).
- **Files:** `packages/codegen/src/write/markers.ts`;
  `packages/codegen/src/write/markers.test.ts`.
- **Verify / Tests:** header round-trips (extract hash back out); region extract/
  replace preserves surrounding text; hash stable across CRLF/LF.
- **Commit:** `feat(codegen): managed-file markers and hashing`

### T22 — Sync manifest 🟢
- **What:** Read/write `.genesis/sync-manifest.json` (shape in
  [spec §7](./spec.md#7-idempotency--code-ownership)); helpers to look up an
  artifact's prior hash by path.
- **Files:** `packages/codegen/src/plan/hash.ts` (thin re-export/util);
  `packages/codegen/src/plan/manifest.ts`;
  `packages/codegen/src/plan/manifest.test.ts`.
- **Verify / Tests:** write then read returns the same manifest; missing file →
  empty manifest; corrupt file → clear error.
- **Commit:** `feat(codegen): sync manifest read/write`

### T23 — Writer (full-file, ownership-aware) 🔌
- **What:** `writeFullFiles(files, manifest, { force })` — apply the
  create/update/unchanged/conflict logic from [spec §7](./spec.md#7-idempotency--code-ownership)
  using **`writeFileForce`** from `@genesis/engine`. Returns written paths +
  conflicts. No region logic here.
- **Files:** `packages/codegen/src/write/writer.ts`;
  `packages/codegen/src/write/writer.test.ts`.
- **Verify / Tests (use a temp dir):** create new file; unchanged skip; doc-only
  change updates; hand-edited file → conflict unless `force`; read-only file
  (chmod `0o444`) is written without `EPERM` (edge case 13).
- **Commit:** `feat(codegen): ownership-aware file writer`

### T24 — Wirer (region merge) 🔌
- **What:** `mergeRegions(files)` — for `region`-ownership files (router.ts,
  template.yaml), replace only the marked span, preserving the rest. Use
  `ts-morph` for `router.ts` array insertion and text-region replace for YAML.
  Create the host file from a template if absent.
- **Files:** `packages/codegen/src/write/wirer.ts`;
  `packages/codegen/src/write/wirer.test.ts`.
- **Verify / Tests:** insert routes into an existing router with hand-written code
  outside the markers → hand code preserved; second merge is idempotent; YAML
  `Resources` region merged without disturbing the function.
- **Commit:** `feat(codegen): marker-region wiring engine`

### T25 — Planner (diff) 🟢
- **What:** `plan(model, registry, { projectRoot, manifest }): GenerationPlan` —
  run generators in memory, hash outputs, diff vs disk + manifest → `create`/
  `update`/`delete`/`unchanged`/`conflict`. Deletes confined to `managedDirs`.
- **Files:** `packages/codegen/src/plan/planner.ts`;
  `packages/codegen/src/plan/planner.test.ts`.
- **Verify / Tests:** fresh project → all `create`; unchanged → all `unchanged`;
  removed endpoint → its artifacts in `delete`; hand-edit → `conflict`; delete
  outside `managedDirs` is never proposed (edge cases 9, 17).
- **Commit:** `feat(codegen): generation planner and diff`

---

## Milestone M7 — `sync()` facade & the CLI command

### T26 — `sync()` facade 🔌
- **What:** Replace the T3 placeholder: orchestrate Loader → `buildServiceModel`
  → validate → `plan` → (apply: `writeFullFiles` + `mergeRegions` + manifest
  write) per `mode` (`apply`/`check`/`dry-run`). Return `SyncReport`. Abort on
  error diagnostics. Honour `sync.enabled` (no-op + message when false).
- **Files:** `packages/codegen/src/sync.ts`;
  `packages/codegen/src/sync.test.ts`.
- **Verify / Tests (temp project):** `apply` writes the expected set; `check`/
  `dry-run` write nothing; second `apply` → `inSync: true`, zero writes
  (performance + idempotency); disabled flag → no-op.
- **Commit:** `feat(codegen): implement the sync() pipeline facade`

### T27 — Project dependency wiring 🔌
- **What:** Ensure a synced project has the runtime deps the generated code needs
  (`@aws-sdk/client-dynamodb`, `@aws-sdk/lib-dynamodb`, exact-pinned) and that
  `.genesis/` is git-ignored (reuse the engine's gitignore helper). Adds missing
  deps to the target `package.json` (managed region) — never removes.
- **Files:** `packages/codegen/src/write/deps.ts`;
  `packages/codegen/src/write/deps.test.ts`.
- **Verify / Tests:** missing deps added with pinned versions; present deps
  untouched; idempotent.
- **Commit:** `feat(codegen): ensure generated-project dependencies`

### T28 — `genesis sync` command 🔌
- **What:** `buildSyncCommand(): Command` with flags from
  [spec §9](./spec.md#9-the-genesis-sync-command). Route all human output through
  `src/ui/` (spinner, grouped plan, summary banner, next-steps); `--json` emits
  `SyncReport`; exit codes `0/1/2`; confirmation before deletes/`--force` unless
  `--yes`.
- **Files:** `packages/cli/src/commands/sync.ts`;
  `packages/cli/src/commands/sync.test.ts`.
- **Verify / Tests:** `--dry-run` prints a plan and writes nothing; `--check`
  exits 1 on drift, 0 in sync; `--json` shape; disabled-flag message. Tests run
  with `NO_COLOR=1` (existing setup) so assertions are plain strings.
- **Commit:** `feat(cli): add genesis sync command`

### T29 — Register the command + completion + docs 🔌
- **What:** Register `buildSyncCommand()` in the CLI program (alphabetical slot);
  add it to shell-completion enumeration; add the command to `packages/cli/README.md`.
- **Files:** `packages/cli/src/index.ts`;
  `packages/cli/src/commands/completion.ts`; `packages/cli/README.md`.
- **Verify:** `genesis --help` lists `sync`; `genesis completion bash` includes it.
- **Tests:** update the completion test; a smoke test that `sync` is a registered
  command.
- **Commit:** `feat(cli): register sync in program, completion, and docs`

---

## Milestone M8 — Drift rules (`SYNC-*`) in `@genesis/standards-core`

> Each rule: guard `if (!resolveSyncConfig(context.genesisConfig).enabled) return [];`
> at the top of `validate`. Register in `packages/standards-core/src/index.ts`
> (one import + one array entry). Fixtures under `src/rules/sync/__fixtures__/`.

### T30 — SYNC-001 route coverage 🔌
- **What:** Every route in `src/routes/router.ts` maps to an operation in
  `docs/openapi.yaml` (no undocumented routes). Reuse `readRouteSources`
  (`api/helpers.ts`) + `buildServiceModel`.
- **Files:** `packages/standards-core/src/rules/sync/SYNC-001.ts`;
  `…/sync/SYNC-001.test.ts`; `packages/standards-core/src/index.ts`.
- **Verify / Tests:** compliant fixture → 0; fixture with an extra hand-added
  route → 1 error naming the route (edge case 4).
- **Commit:** `feat(standards): SYNC-001 undocumented-route rule`

### T31 — SYNC-002 operation-artifact coverage 🔌
- **What:** Every document operation has its generated route + handler + service
  method + DTOs present and registered.
- **Files:** `…/sync/SYNC-002.ts`; `…/sync/SYNC-002.test.ts`;
  `packages/standards-core/src/index.ts`.
- **Verify / Tests:** compliant → 0; remove a handler file → 1 error (edge case 5).
- **Commit:** `feat(standards): SYNC-002 missing-artifact rule`

### T32 — SYNC-003 entity coverage 🔌
- **What:** Every `x-its-entity` has a model + repository + table resource and the
  fields agree (name/type/required).
- **Files:** `…/sync/SYNC-003.ts`; `…/sync/SYNC-003.test.ts`;
  `packages/standards-core/src/index.ts`.
- **Verify / Tests:** compliant → 0; drop a field from the model → 1 error.
- **Commit:** `feat(standards): SYNC-003 entity-coverage rule`

### T33 — SYNC-004 hand-edit drift 🔌
- **What:** No `full`-ownership generated file has been hand-edited (compare
  on-disk hash to the manifest). Severity from `sync.drift`/dedicated key
  (default `warning`).
- **Files:** `…/sync/SYNC-004.ts`; `…/sync/SYNC-004.test.ts`;
  `packages/standards-core/src/index.ts`.
- **Verify / Tests:** untouched → 0; edit a managed file → 1 warning pointing to
  `genesis sync --force` (edge case 8).
- **Commit:** `feat(standards): SYNC-004 hand-edit drift rule`

### T34 — SYNC-005 type compliance 🔌
- **What:** Request/response DTOs match the document's schemas (rebuild the
  `ServiceModel` and compare; don't re-parse TS). Catches a field whose type
  diverged from the contract.
- **Files:** `…/sync/SYNC-005.ts`; `…/sync/SYNC-005.test.ts`;
  `packages/standards-core/src/index.ts`.
- **Verify / Tests:** compliant → 0; change a DTO field type on disk → 1 error.
- **Commit:** `feat(standards): SYNC-005 type-compliance rule`

---

## Milestone M9 — Scaffold integration (document-first)

### T35 — Richer starter `openapi.yaml` 🔌
- **What:** `OpenApiComponent` writes the `x-its-service` block, health/warmup,
  and a **commented** example entity + endpoint (so the doc teaches its own
  shape). Still validates to zero violations.
- **Files:** `packages/projen-genesis/src/components/OpenApiComponent.ts`;
  `packages/projen-genesis/src/GenesisAwsLambdaProject.test.ts` (snapshot);
  fixture/snapshot data.
- **Verify / Tests:** synth snapshot updated; `@redocly/cli lint` (the existing
  `docs:validate` script) passes on the generated doc.
- **Commit:** `feat(projen): document-first starter openapi.yaml`

### T36 — Scaffolded config opts into sync 🔌
- **What:** `GenesisConfigComponent` writes `sync.enabled: true` (+ `persistence:
  dynamodb`, `managedDirs`) into the scaffolded `genesis.config.yml`. Global
  default stays `false`.
- **Files:** `packages/projen-genesis/src/components/GenesisConfigComponent.ts`;
  its test.
- **Verify / Tests:** scaffolded config contains the `sync` block; parsing it via
  `loadConfig` yields `enabled: true`.
- **Commit:** `feat(projen): enable sync in scaffolded config`

### T37 — Scaffold runs codegen post-synth 🔌
- **What:** After synth, `genesis scaffold` invokes the `sync()` facade once
  (apply, `--yes` semantics) so the day-0 project already contains generated code
  for the starter document and still passes `genesis validate` with **0**
  violations.
- **Files:** `packages/cli/src/commands/scaffold.ts`;
  `packages/cli/src/commands/scaffold.test.ts`.
- **Verify / Tests:** scaffold a temp service → generated files present → run the
  engine runner → 0 violations; gated so a `--no-sync`/disabled path still works.
- **Commit:** `feat(cli): generate from openapi during scaffold`

---

## Milestone M10 — SDK, end-to-end, performance, docs

### T38 — SDK generator 🟢
- **What:** `sdk.generator.ts` — emit a standalone `sdk/` client package: reuse
  `generated.d.ts` types, a `fetch`-based client with one typed method per
  `operationId`, base-URL + auth injection, its own `package.json`/build.
- **Files:** `packages/codegen/src/generators/sdk.generator.ts`;
  `…/sdk.generator.test.ts`.
- **Verify / Tests:** snapshot of the client; method per operation; types imported
  from `generated.d.ts`.
- **Commit:** `feat(codegen): typed SDK generator`

### T39 — Wire `--sdk` through facade + CLI 🔌
- **What:** `sync({ emitSdk })` includes the SDK generator; `genesis sync --sdk`
  and `x-its-service.generateSdk: true` both trigger it.
- **Files:** `packages/codegen/src/sync.ts`; `packages/cli/src/commands/sync.ts`;
  a test in each (or one shared).
- **Verify / Tests:** `--sdk` produces `sdk/`; absent flag doesn't; generated SDK
  type-checks (`tsc --noEmit` over the emitted package in a temp dir).
- **Commit:** `feat(codegen): opt-in SDK emission`

### T40 — E2E flow 🧪
- **What:** New `tests/e2e/sync.e2e.test.ts`: scaffold → swap in an entity +
  endpoint → `genesis sync` → `genesis validate` (0) → `pnpm build`/`pnpm test`
  in the generated project → `genesis sync --check` (in sync). Then inject a
  hand-route → `genesis validate` reports SYNC-001, exit 1.
- **Files:** `tests/e2e/sync.e2e.test.ts`; an E2E fixture doc; (if needed) a small
  helper in `tests/e2e/`.
- **Verify:** `pnpm test:e2e`.
- **Commit:** `test(e2e): full openapi→sync→validate flow`

### T41 — Performance budget 🟢
- **What:** A benchmark test: a generated fixture document with 25 entities × 5
  operations builds the model + plan within a budgeted time; and an unchanged
  project syncs with **zero** writes in single-digit ms (hash gate).
- **Files:** `packages/codegen/src/sync.perf.test.ts`; a generated large fixture.
- **Verify:** `pnpm --filter @genesis/codegen test`.
- **Commit:** `test(codegen): performance budget and hash-gate`

### T42 — Documentation 🔌
- **What:** Update the root `README.md` command table + the "common workflows"
  section; add the `sync` flow to `docs/getting-started.md`; write
  `packages/codegen/README.md` (overview, pipeline, public API, how to add a
  generator). Link this spec from `docs/README.md`.
- **Files:** `README.md`; `docs/getting-started.md`; `packages/codegen/README.md`.
- **Verify:** links resolve; `genesis sync --help` matches the documented flags.
- **Commit:** `docs: document the openapi-as-source-of-truth workflow`

---

## Done check

When T1–T42 are committed and green, run the full
[Validation](./spec.md#validation-run-after-the-last-task) block from the spec and
confirm every [Acceptance Criterion](./spec.md#acceptance-criteria). Only then is
the feature complete.

### Dependency order (quick map)

```
M0 ─► M1 ─► M2 ─► M3 ─► M4 ─┬─► M6 ─► M7 ─► M8 ─► M9 ─► M10
                    └─► M5 ─┘
```
M4 and M5 (generators) can be done in parallel by two people after M3; everything
else is sequential. The SYNC rules (M8) need the `sync()` facade (M7) and
`buildServiceModel` (M3).
