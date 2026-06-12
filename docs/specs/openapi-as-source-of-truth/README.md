# Spec Package — OpenAPI as the Source of Truth

This folder is a complete, junior-developer-ready specification for Genesis's next
foundational capability: making `docs/openapi.yaml` the **single source of truth**
for a microservice's data models and HTTP routes, with a `genesis sync` command
that generates and wires all the corresponding TypeScript code, and a `SYNC-*`
rule family that proves the code never drifts from the document.

It follows the [spec-driven development](https://github.com/owainlewis/youtube-tutorials/tree/main/tutorials/spec-driven-development)
methodology: **Spec → Task → Review → Commit**, with a fresh context per task.

---

## How to use this spec

1. **Read [`spec.md`](./spec.md) once, top to bottom.** It contains the Why/What,
   the constraints (what you must not break), the full technical design, the
   non-functional requirements, the edge-case matrix, the testing strategy, and
   the acceptance criteria.
2. **Skim the four references** so you know the "language" you're generating from
   and to:
   - [`reference/example-openapi.yaml`](./reference/example-openapi.yaml) — the
     concrete, exhaustive target document (read this first; it makes everything
     else concrete).
   - [`reference/openapi-extensions.md`](./reference/openapi-extensions.md) — every
     `x-its-*` key a developer can write.
   - [`reference/type-mapping.md`](./reference/type-mapping.md) — how types become
     TypeScript and DynamoDB attributes.
   - [`reference/naming-conventions.md`](./reference/naming-conventions.md) — what
     every generated file/type/resource is named.
3. **Work [`tasks.md`](./tasks.md) in order.** Each task is small (≤ 3 source
   files), independently committable, and has its own **Verify** command, **Tests**,
   and a suggested **commit message**. Do one per session: implement → verify →
   test → commit → next.
4. **Finish with the [Validation](./spec.md#validation-run-after-the-last-task)
   block** and confirm every [Acceptance Criterion](./spec.md#acceptance-criteria).

> If you only read one file before starting code: read `spec.md`. If you only read
> one file to understand the *shape* of the work: read `reference/example-openapi.yaml`.

---

## What gets built (at a glance)

```
docs/openapi.yaml  ──►  genesis sync  ──►  generated, wired, tested, zero-violation code
        ▲                    │
        └──── genesis validate (SYNC-001..005) proves they never drift ────┘
```

- A new package **`@genesis/codegen`** (the pipeline: Loader → IR → Validator →
  Planner → Generators → Writer/Wirer).
- A new CLI command **`genesis sync`** (`--check`, `--dry-run`, `--force`,
  `--sdk`, `--json`, `--yes`).
- A new **`SYNC-*`** rule family in `@genesis/standards-core`.
- A **feature flag** `sync.enabled` (default `false` — completely additive).
- **Scaffold** flips to document-first: a new service is generated *from* its
  starter `openapi.yaml`.

## Milestone map

| Milestone | Theme | Tasks |
|---|---|---|
| M0 | Feature flag & config plumbing | T1–T1b |
| M1 | `@genesis/codegen` skeleton | T2–T3 |
| M2 | Loader & IR foundations (pure) | T4–T8 |
| M3 | IR builders & validator (pure) | T9–T11 |
| M4 | Generator framework & data-layer generators | T12–T16 |
| M5 | API-layer generators | T17–T20 |
| M6 | Writer, manifest, planner, wirer | T21–T25 |
| M7 | `sync()` facade & `genesis sync` CLI | T26–T29 |
| M8 | Drift rules `SYNC-001..005` | T30–T34 |
| M9 | Scaffold integration (document-first) | T35–T37 |
| M10 | SDK, E2E, performance, docs | T38–T42 |

## Files in this package

```
docs/specs/openapi-as-source-of-truth/
├── README.md                       ← you are here (index + workflow)
├── spec.md                         ← the specification + technical design
├── tasks.md                        ← 42 ordered, ≤3-file, committable tasks
└── reference/
    ├── example-openapi.yaml        ← the exhaustive worked target document
    ├── openapi-extensions.md       ← the x-its-* configuration vocabulary
    ├── type-mapping.md             ← OpenAPI → TypeScript → DynamoDB
    └── naming-conventions.md       ← ITS names for every generated artifact
```

## Guardrails baked into the spec (so you can't accidentally regress)

- The feature is **off by default**; with `sync.enabled` unset, every existing
  test and the `json`/`ado` formatter bytes must be unchanged.
- Generated code must pass **all existing rules** (ULID, timestamps, table-per-
  entity, repository pattern, conditional writes, chassis router shape).
- Writes go through **`writeFileForce`** (handles Windows read-only Projen files)
  and never clobber hand-edited code without `--force`.
- Every new line is covered by **unit + integration (DynamoDB Local) + E2E** tests.
- Performance is **hash-gated**: an unchanged project syncs with zero writes.
