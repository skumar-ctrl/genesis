# @genesis/projen-genesis

Projen project type that synthesizes a fully ITS-standards-compliant AWS-Lambda TypeScript service. **Every scaffolded project passes `genesis validate` with zero violations.**

This is what `genesis scaffold` uses under the hood. You can also use it directly from a `.projenrc.ts`.

## Install

```bash
pnpm add -D @genesis/projen-genesis projen
```

## Use from `.projenrc.ts`

```ts
import { GenesisAwsLambdaProject } from '@genesis/projen-genesis';

const project = new GenesisAwsLambdaProject({
  serviceName: 'orders-service',     // becomes @its/orders-service
  awsRegion: 'eu-west-1',            // default
  defaultReleaseBranch: 'main',
  github: false,
});

project.synth();
```

Run `pnpm projen` to (re)synthesize.

## What it does

- Sets the package name to `@its/<serviceName>` and `type: module`.
- Configures the required `tsconfig` flags (`strict`, `noUncheckedIndexedAccess`, `module: NodeNext`, etc. — INFRA-003).
- Pins exact `@its/chassislibs`, `@middy/core`, `@middy/http-router`, `@middy/http-json-body-parser`, `aws-xray-sdk-core`, `http-errors`, `ulid` (ARCH-001 + SEC-002).
- Adds the ESLint rules required by INFRA-006 (`@typescript-eslint/no-explicit-any`, `no-console`, `eqeqeq`, `no-shadow`, `explicit-function-return-type`).
- Overrides `scripts.lint` / `scripts.lint:fix` / `scripts.build` to satisfy SETUP-004 / SETUP-005.
- Adds standard scripts: `test:unit`, `test:integration`, `test:integration:local`, `test:integration:dev`, `test:e2e`, `docs:validate`, `docs:serve`, `start`, `start:local`, `generate`, `audit*`, `setup`.
- Composes six **components** that each contribute their own files:

| Component | What it writes |
|---|---|
| `ChassisLibsComponent` | `src/` skeleton + chassis bootstrap |
| `OpenApiComponent` | `docs/openapi.yaml` with title and base info |
| `SamTemplateComponent` | `template.yaml` for SAM with the chosen region |
| `TestingComponent` | `jest` setup + `tests/{unit,integration,e2e}/` |
| `SetupScriptsComponent` | `scripts/setup.cjs` + `.env.example` + `.npmrc.example` |
| `GenesisConfigComponent` | `genesis.config.yml` with `projectType: service` |

## API

```ts
interface GenesisAwsLambdaProjectOptions
  extends Omit<typescript.TypeScriptProjectOptions, 'name'> {
  serviceName: string;     // kebab-case
  awsRegion?: string;      // default 'eu-west-1'
  // ...all standard TypeScriptProject options
}

class GenesisAwsLambdaProject extends typescript.TypeScriptProject {
  constructor(opts: GenesisAwsLambdaProjectOptions);
}
```

## Tests

```bash
pnpm --filter @genesis/projen-genesis test
```

`GenesisAwsLambdaProject.test.ts` uses Projen's `synthSnapshot()` to assert every required file exists with the expected content. Run `pnpm --filter @genesis/projen-genesis test` to execute the full suite.
