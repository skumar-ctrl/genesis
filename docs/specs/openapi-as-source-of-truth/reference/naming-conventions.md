# Reference — ITS Naming Conventions for Generated Artifacts

Every file, class, type, and resource Genesis emits follows these rules. They are
derived from the ITS Global Development Standards and the existing scaffolder
output (`packages/projen-genesis/src/components/ChassisLibsComponent.ts`). The
naming module (Task **T7b**, `names.ts`) centralises every transform so there is
exactly one place that decides what anything is called.

> Convention over configuration: given an entity `Order` and an operation
> `createOrder`, **all** names below are derived deterministically. A developer
> never names a generated file.

---

## 1. Case transforms (the primitives)

| Transform | Input | Output | Used for |
|---|---|---|---|
| `kebab` | `Orders Service` | `orders-service` | service name, file names |
| `pascal` | `order` / `order_item` | `Order` / `OrderItem` | types, classes |
| `camel` | `OrderItem` | `orderItem` | variables, operationIds, index names |
| `screamingSnake` | `Order` | `ORDER` | DynamoDB key prefixes, env vars |
| `pluralKebab` | `Order` | `orders` | route collection segment |

Singular/plural uses a small, overridable irregular-word list (`person→people`,
`category→categories`); default rule is suffix `s`/`es`. Pluralisation is only
applied where shown below.

---

## 2. Per-entity artifacts (entity `Order`)

| Artifact | Name | Path |
|---|---|---|
| Model interface | `Order` | `src/models/order.model.ts` (`export interface Order`) |
| Repository class | `OrderRepository` | `src/repositories/order.repository.ts` |
| Repository interface | `OrderRepositoryPort` | `src/repositories/order.repository.ts` (port for DI/testing) |
| Repository unit test | — | `src/repositories/order.repository.test.ts` |
| JSON Schema | — | `src/schemas/order.json` |
| DynamoDB key prefix | `ORDER#` | used in PK values (DATA-003 detectable) |
| DynamoDB logical id (SAM) | `OrdersTable` | `template.yaml` `Resources.OrdersTable` |
| DynamoDB physical name | `${ServiceName}-Orders` via SSM/env | e.g. `orders-service-Orders` |
| Table-name env var | `ORDERS_TABLE_NAME` | Lambda env + `.env.json` |
| GSI (`byCustomer`) | `byCustomer` | index + repo method `queryByCustomer()` |

## 3. Per-operation artifacts (operation `createOrder`, entity `Order`)

| Artifact | Name | Path |
|---|---|---|
| Handler function | `createOrder` | `src/handlers/createOrder.ts` (`export async function createOrder`) |
| Handler unit test | — | `src/handlers/createOrder.test.ts` |
| Service class | `OrderService` (one per entity) | `src/services/order.service.ts` |
| Service method | `createOrder(...)` | method on `OrderService` |
| Service interface | `OrderServicePort` | `src/services/order.service.ts` |
| Request DTO | `CreateOrderRequest` | `src/dtos/create-order.dto.ts` |
| Response DTO | `CreateOrderResponse` (alias of `Order` when the response is the entity) | `src/dtos/create-order.dto.ts` |
| Route entry | `{ method:'POST', path:'/orders', handler: createOrder, … }` | `src/routes/router.ts` (managed region) |
| SAM `Api` event | `CreateOrder` | `template.yaml` function `Events.CreateOrder` |

### Route paths

OpenAPI path templating `{orderId}` maps to the chassis route param style. Routes
are emitted exactly as written in the document (the `ExtendedRoute.path`), with
`{param}` → the router's `:param`/`{param}` convention already in use by
`src/routes/router.ts`. Collection segments are the **pluralised, kebab-cased**
entity (`/orders`), matching the document.

## 4. DTO naming rules

- Request DTO: `<PascalOperationId>Request` (e.g. `UpdateOrderRequest`). If the
  document already defines a `requestBody` schema by that name, it is reused, not
  duplicated.
- Response DTO: `<PascalOperationId>Response`. When the 2xx response body is a
  `$ref` to the entity (`Order`), the response type is a re-export/alias of the
  entity rather than a structural copy — keeping one source of truth.
- List response: `<PascalEntityPlural>Page` (e.g. `OrderPage`) when the schema is
  named that way; otherwise `List<PascalEntity>Response`.
- Error DTO: the shared `ErrorResponse` (never per-operation).

## 5. Service layering (who calls whom)

```
route (router.ts)
  └─ handler (handlers/createOrder.ts)        ← thin: parse/validate, map errors
       └─ service (services/order.service.ts) ← business logic, CRUD orchestration
            └─ repository (repositories/order.repository.ts) ← DynamoDB only
                 └─ DynamoDBDocumentClient (@aws-sdk/lib-dynamodb)
```

This layering is mandatory (ARCH rules): handlers contain no DynamoDB calls;
repositories contain no HTTP concerns. The generators enforce it by construction.

## 6. Generated-file header (every fully-managed file)

```ts
// ╭──────────────────────────────────────────────────────────────╮
// │ GENESIS-MANAGED — DO NOT EDIT BY HAND                         │
// │ Source : docs/openapi.yaml#/paths/~1orders/post              │
// │ Regen  : genesis sync                                        │
// │ Hash   : genesis:managed sha256:<16-hex>                     │
// ╰──────────────────────────────────────────────────────────────╯
```

Wiring files that mix generated + hand-written code use region markers instead:

```ts
// genesis:routes:start — managed by `genesis sync`; edits inside are overwritten
… generated route entries …
// genesis:routes:end
```

See [`spec.md` §7 Idempotency & Ownership](../spec.md#7-idempotency--code-ownership)
for exactly how these markers gate writes.

## 7. Reserved-word handling

- A field/param whose name is a TypeScript reserved word (`class`, `default`,
  `function`, …) is emitted as the property name verbatim (quoted in interfaces if
  needed) but its **variable** binding is suffixed (`default` → `defaultValue`).
- A field that collides with a DynamoDB reserved word is mapped via
  `ExpressionAttributeNames` (`#name`) in generated repository code.
- The naming module owns both lists; collisions are unit-tested (T7b).
