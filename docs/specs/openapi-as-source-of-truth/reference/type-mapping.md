# Reference — Type Translation (OpenAPI → TypeScript → DynamoDB)

This is the single source of truth for how a field's declared type becomes a
TypeScript type and a DynamoDB attribute. The mapping module (Task **T8**) is a
pure function table — it must contain **no `any`** and must round-trip losslessly
for every row below. The IR validator (**T11**) rejects any type it cannot map.

> "Type compliance & proper type translation" from the feature brief means:
> for every field, the generated TS type, the generated JSON Schema, and the
> DynamoDB marshalling agree. `genesis sync --check` (SYNC-005) fails if they drift.

---

## 1. Scalar types

| OpenAPI `type` | `format` | TypeScript | JSON Schema | DynamoDB (DocumentClient) | Notes |
|---|---|---|---|---|---|
| `string` | — | `string` | `string` | `S` | |
| `string` | `date-time` | `string` | `string` + `format: date-time` | `S` | ISO-8601 UTC. Pairs with `x-its-generated: timestamp:*`. |
| `string` | `date` | `string` | `string` + `format: date` | `S` | |
| `string` | `ulid` | `string` | `string` + `pattern` (Crockford base32, 26 chars) | `S` | **Required for identifiers** (DATA-001). |
| `string` | `email` | `string` | `string` + `format: email` | `S` | |
| `string` | `uri` | `string` | `string` + `format: uri` | `S` | |
| `string` | `uuid` | — | — | — | **Disallowed** (DATA-001). Validator errors with a fix hint to use `ulid`. |
| `integer` | `int32` | `number` | `integer` | `N` | |
| `integer` | `int64` | `number` | `integer` | `N` | JS-safe-integer range documented; large values use string-encoded `N` if `x-its-bigint` (future). |
| `number` | `float`/`double` | `number` | `number` | `N` | |
| `boolean` | — | `boolean` | `boolean` | `BOOL` | |

## 2. Composite types

| OpenAPI construct | TypeScript | DynamoDB | Notes |
|---|---|---|---|
| `enum: [A, B, C]` (string) | `'A' \| 'B' \| 'C'` (union of literals) | `S` | A named reusable enum schema becomes an exported `type`. |
| `type: array, items: X` | `X[]` | `L` | Element type resolved recursively. `minItems`/`maxItems` carried to JSON Schema. |
| `type: object` (inline) | inline `interface`/`type` | `M` | Generated as a nested type. |
| `$ref: '#/…/Name'` | `Name` (imported) | `M` | Resolves to the referenced generated type. |
| `type: object` + `additionalProperties: X` | `Record<string, X>` | `M` | |
| `oneOf`/`anyOf` | discriminated union (uses `discriminator` if present) | `M` | If no discriminator, a plain union; validator warns. |
| `allOf` | intersection / merged interface | `M` | Merged shallowly into one interface. |

## 3. Modifiers

| Modifier | Effect on TypeScript | Effect elsewhere |
|---|---|---|
| field **in** `required: [...]` | non-optional property (`name: T`) | JSON Schema `required`; repository asserts presence on create |
| field **not in** `required` | optional property (`name?: T`) | omitted from `required` |
| `nullable: true` | `T \| null` | JSON Schema `type: [T, 'null']`; DynamoDB stores `NULL` or omits |
| `default: V` | property stays typed; default applied by repository/handler, not the type | JSON Schema `default: V` |
| `x-its-immutable: true` | present in entity + `Create*` DTO, **absent** from `Update*` DTO | repository `update()` never writes it |
| `x-its-generated: …` | **absent** from `Create*`/`Update*` DTOs; present in entity | repository populates it (see extensions §3.1) |
| `readOnly: true` | absent from request DTOs, present in response DTOs | standard OpenAPI semantics |
| `writeOnly: true` | present in request DTOs, absent from response DTOs | e.g. secrets |

## 4. Worked examples (from the reference `Order` entity)

| Field (OpenAPI) | TypeScript (entity) | In `CreateOrderRequest`? | DynamoDB |
|---|---|---|---|
| `id: {string, format: ulid, x-its-generated: ulid, x-its-immutable}` | `id: string` | no (server-generated) | `S` |
| `customerId: {string, format: ulid, x-its-immutable}` (required) | `customerId: string` | **yes** | `S` |
| `status: {string, enum:[PENDING,…], default: PENDING}` (required) | `status: 'PENDING' \| 'PAID' \| 'SHIPPED' \| 'CANCELLED'` | no (defaulted) — *configurable* | `S` |
| `total: {integer, int64, minimum:0}` (required) | `total: number` | no (computed) | `N` |
| `items: {array, items: $ref OrderItem}` | `items: OrderItem[]` | **yes** | `L` of `M` |
| `notes: {string, nullable:true}` (optional) | `notes?: string \| null` | yes (optional) | `S`/absent |
| `createdAt: {string, date-time, x-its-generated: timestamp:create}` | `createdAt: string` | no | `S` |
| `version: {integer, x-its-generated: version}` | `version: number` | no | `N` |

> Whether a defaulted/computed field (like `status`, `total`) is accepted on
> create is **per-field policy**, derived from `x-its-generated` and `required`.
> The default: server-managed (`x-its-generated`) ⇒ omitted; everything else in
> the create schema ⇒ accepted. The generator never guesses — it reads the
> request DTO schema you wrote (`CreateOrderRequest`) as the contract.

## 5. Unmappable inputs (hard errors in T11)

- `format: uuid` on any field (use `ulid`).
- A `type` Genesis doesn't recognise (e.g. `type: null` alone).
- An entity field whose type is `array`/`object` used as a **key** (`x-its-keys`/index) — keys must be scalar `S`/`N`.
- A `$ref` that doesn't resolve.
- An enum mixing types (e.g. `[1, "two"]`).

Each error names the JSON pointer (e.g. `components.schemas.Order.properties.id`) and a one-line fix, so the developer can correct the document and re-run.
