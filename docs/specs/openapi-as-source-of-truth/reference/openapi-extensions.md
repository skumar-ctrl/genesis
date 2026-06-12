# Reference — The `x-its-*` Extension Vocabulary

This is the **configuration language** a developer writes inside `docs/openapi.yaml`.
OpenAPI permits arbitrary `x-` prefixed keys ([spec §4.9 Specification Extensions](https://spec.openapis.org/oas/v3.1.0#specification-extensions)); Genesis defines the `x-its-*` namespace. Anything not listed here is **ignored** by the generator (and flagged by `genesis sync --check` as an unknown extension, severity `warning`).

> Worked example: every key below appears in [`example-openapi.yaml`](./example-openapi.yaml).

---

## 1. Document scope — `x-its-service`

Placed at the **root** of the document. One per service.

| Key | Type | Required | Default | Meaning |
|---|---|---|---|---|
| `name` | string (kebab-case) | yes | — | Service name. Maps to the `@its/<name>` package and the `<name>-` table prefix. Must match `package.json`'s unscoped name. |
| `persistence` | `dynamodb` | no | `dynamodb` | Storage backend. **Only `dynamodb` is supported today**; any other value is a hard error. |
| `generateSdk` | boolean | no | `false` | When true, `genesis sync --sdk` emits a typed client package. |

```yaml
x-its-service:
  name: orders-service
  persistence: dynamodb
  generateSdk: true
```

---

## 2. Entity scope — on a `components.schemas.<Name>`

A schema becomes a **persisted entity** (DynamoDB table + model + repository) when it carries `x-its-entity: true`. A schema **without** that flag is a plain DTO/value object — generated as a TypeScript type only, never persisted.

| Key | Type | Required | Default | Meaning |
|---|---|---|---|---|
| `x-its-entity` | boolean | yes (to be an entity) | `false` | Marks the schema as a persisted entity. |
| `x-its-persistence` | `dynamodb` | no | inherits `x-its-service.persistence` | Per-entity backend override. |
| `x-its-table` | string (PascalCase) | no | the schema name | Logical table name. Physical name = `<service>-<table>` (e.g. `orders-service-Orders`). |
| `x-its-keys` | object | yes | — | Primary key. `{ partition: <field>, sort?: <field> }`. Referenced fields must exist and be `required`. |
| `x-its-indexes` | array | no | `[]` | Secondary indexes (see §2.1). |
| `x-its-ttl` | string (field name) | no | — | Field used as the DynamoDB TTL attribute. Must be an epoch-seconds integer field. |

### 2.1 Index objects (`x-its-indexes[]`)

| Key | Type | Required | Default | Meaning |
|---|---|---|---|---|
| `name` | string (camelCase) | yes | — | Index name. Generates a `<name>` GSI/LSI and a repository query method `queryBy<Name>()`. |
| `type` | `gsi` \| `lsi` | no | `gsi` | Global or Local secondary index. |
| `partition` | string (field) | yes | — | Index partition key field. |
| `sort` | string (field) | no | — | Index sort key field. |
| `projection` | `all` \| `keys_only` \| `include` | no | `all` | Projected attributes. |
| `attributes` | string[] | required iff `projection: include` | — | Extra projected attributes. |

```yaml
Order:
  x-its-entity: true
  x-its-table: Orders
  x-its-keys: { partition: id }
  x-its-indexes:
    - name: byCustomer
      type: gsi
      partition: customerId
      sort: createdAt
      projection: all
```

---

## 3. Field scope — on a schema **property**

Standard OpenAPI keys are honoured first (`type`, `format`, `enum`, `default`, `nullable`, `items`, `$ref`, `minimum`/`maximum`, `minItems`, etc.) and drive the type translation (see [type-mapping.md](./type-mapping.md)). Requiredness comes from the schema-level `required: [...]` array, **not** a per-field flag. On top of those, Genesis adds:

| Key | Type | Default | Meaning |
|---|---|---|---|
| `x-its-immutable` | boolean | `false` | Field may be set on create but never updated. Excluded from `Update*Request` DTOs and from `update()` repository writes. |
| `x-its-generated` | enum (below) | — | Field is **server-managed** — omitted from create/update request DTOs and populated by the repository. |
| `x-its-index` | string | — | Shorthand: attach this field as the partition key of a same-named GSI without writing a full `x-its-indexes` entry. |

### 3.1 `x-its-generated` values

| Value | Behaviour | Satisfies |
|---|---|---|
| `ulid` | Repository generates a ULID on create. | DATA-001 |
| `timestamp:create` | Set to ISO-8601 `now` on create; never changed. | DATA-002 |
| `timestamp:update` | Set to ISO-8601 `now` on every write. | DATA-002 |
| `version` | Integer set to `1` on create, incremented on every update; drives the optimistic-concurrency `ConditionExpression`. | DATA-005 |

> A field with `x-its-generated` **must not** appear in any `Create*Request`/`Update*Request` schema. `genesis sync --check` enforces this (SYNC-005).

---

## 4. Operation scope — on a `paths.<path>.<method>`

Standard OpenAPI keys drive most generation: `operationId` (**required**, camelCase, unique — becomes the handler/route/service-method name), `summary`, `description`, `tags`, `parameters`, `requestBody`, `responses`, `security`. Genesis adds:

| Key | Type | Required | Default | Meaning |
|---|---|---|---|---|
| `x-its-auth` | `none` \| `jwt` \| `apiKey` \| `iam` | no | document-level `security` | Auth strategy. Selects the chassis auth middleware; `none` emits a public route and `security: []`. |
| `x-its-entity` | string (entity name) | no | — | Links the operation to an entity so CRUD wiring is automatic. |
| `x-its-operation` | enum (below) | no | `custom` | CRUD semantic. Drives the **default body** of the generated service method. |
| `x-its-idempotent` | boolean | no | `false` | Documents/enforces idempotency (adds an idempotency-key guard for `create`). |

### 4.1 `x-its-operation` values and what they wire

| Value | HTTP shape | Generated service method calls | Default handler behaviour |
|---|---|---|---|
| `create` | `POST /things` | `repository.create(dto)` | Validate body → create → `201` + entity |
| `get` | `GET /things/{id}` | `repository.getById(id)` | Fetch → `200` or `404` |
| `list` | `GET /things` | `repository.query…()` | Page via index → `200` + page |
| `update` | `PATCH/PUT /things/{id}` | `repository.update(id, patch)` | Merge mutable fields → `200` |
| `delete` | `DELETE /things/{id}` | `repository.delete(id)` (or soft) | `204` |
| `custom` | any | *empty stub with a `// TODO` and a typed signature* | `501`-style stub the developer fills in |

`custom` is the escape hatch: Genesis still generates the route, handler, service method signature, and DTOs (all wired and type-safe), but leaves the business logic body as a clearly-marked stub. This is how the platform stays **extendable** without ever producing an un-wired or non-compiling artifact.

---

## 5. Quick validity rules (enforced by the IR validator, Task T11)

1. `x-its-keys.partition` (and `.sort` if present) reference fields that **exist** and are in `required`.
2. Index `partition`/`sort`/`include` attributes reference existing fields.
3. An entity must define at least the key field(s), plus `createdAt`+`updatedAt` (`x-its-generated: timestamp:*`) to satisfy DATA-002.
4. Identifier fields use `format: ulid`, never `format: uuid` (DATA-001).
5. `operationId` is unique across the document and is valid camelCase.
6. `x-its-entity` on an operation names a schema that is itself `x-its-entity: true`.
7. `x-its-operation: create|update` operations have a `requestBody`; `get|list` do not.
8. Every operation has a `summary` **and** at least one non-2xx error response (thoroughness; severity configurable).
9. Unknown `x-its-*` keys → `warning` (typo protection).
