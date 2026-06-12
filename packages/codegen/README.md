# @genesis/codegen

`@genesis/codegen` implements the OpenAPI-as-source-of-truth pipeline used by `genesis sync`.

## Overview

Given a project root with `docs/openapi.yaml`, the package:

1. Loads and resolves the OpenAPI document.
2. Builds an internal `ServiceModel` IR (`entities`, `endpoints`, `dtos`).
3. Validates the IR for contract and extension consistency.
4. Runs registered generators to produce artifact content in memory.
5. Plans drift vs disk/manifest and optionally writes changes.

The top-level facade is `sync(options)`.

## Public API

```ts
import { sync, loadOpenApi, buildServiceModel, validateServiceModel } from '@genesis/codegen';
```

- `sync(options)` runs apply/check/dry-run reconciliation.
- `loadOpenApi(path)` parses and resolves the OpenAPI file.
- `buildServiceModel(document)` builds the IR.
- `validateServiceModel(model)` returns diagnostics.

## Pipeline layout

```
src/
  loader/      # OpenAPI parse + $ref resolution
  ir/          # model types, extensions, naming, type-map, builders, validator
  generators/  # artifact generators (models, DTOs, services, handlers, routes, sdk)
  plan/        # manifest + generation diff planning
  write/       # marker/hash helpers, writer, dependency helper
  sync.ts      # facade orchestrator
```

## Adding a new generator

1. Implement `Generator` in `src/generators/<name>.generator.ts`.
2. Return `GeneratedFile[]` (no direct disk writes).
3. Add focused tests for emitted output.
4. Register it through `createDefaultGenerators`.
5. If optional, gate with a sync option/config flag in `sync.ts`.
