import { synthSnapshot } from 'projen/lib/util/synth.js';
import { GenesisAwsLambdaProject } from './GenesisAwsLambdaProject.js';

type Snapshot = Record<string, unknown>;

let snapshot: Snapshot;

beforeAll(() => {
  const project = new GenesisAwsLambdaProject({
    serviceName: 'order-service',
    defaultReleaseBranch: 'main',
  });
  snapshot = synthSnapshot(project) as Snapshot;
});

// ─── INFRA-008: scoped package name ───────────────────────────────────────────
describe('package.json', () => {
  it('has scoped name @its/order-service', () => {
    const pkg = snapshot['package.json'] as Record<string, unknown>;
    expect(pkg.name).toBe('@its/order-service');
  });

  it('has type: module (INFRA-004)', () => {
    const pkg = snapshot['package.json'] as Record<string, unknown>;
    expect(pkg.type).toBe('module');
  });

  it('uses a single Jest config source (no package.json jest block)', () => {
    const pkg = snapshot['package.json'] as Record<string, unknown>;
    expect(pkg.jest).toBeUndefined();
  });

  // ARCH-001
  it('has @its/chassislibs dependency', () => {
    const pkg = snapshot['package.json'] as Record<string, unknown>;
    const deps = pkg.dependencies as Record<string, string>;
    expect(deps['@its/chassislibs']).toBeDefined();
  });

  it('has @middy/core dependency (ARCH-001)', () => {
    const pkg = snapshot['package.json'] as Record<string, unknown>;
    const deps = pkg.dependencies as Record<string, string>;
    expect(deps['@middy/core']).toBeDefined();
  });
  it('has @middy/http-router dependency (ARCH-001)', () => {
    const pkg = snapshot['package.json'] as Record<string, unknown>;
    const deps = pkg.dependencies as Record<string, string>;
    expect(deps['@middy/http-router']).toBeDefined();
  });

  it('has @middy/http-json-body-parser dependency (ARCH-001)', () => {
    const pkg = snapshot['package.json'] as Record<string, unknown>;
    const deps = pkg.dependencies as Record<string, string>;
    expect(deps['@middy/http-json-body-parser']).toBeDefined();
  });

  it('has aws-xray-sdk-core dependency (ARCH-001)', () => {
    const pkg = snapshot['package.json'] as Record<string, unknown>;
    const deps = pkg.dependencies as Record<string, string>;
    expect(deps['aws-xray-sdk-core']).toBeDefined();
  });

  // SEC-002: no ^ or ~ in production deps
  it('uses exact version pins for production deps (SEC-002)', () => {
    const pkg = snapshot['package.json'] as Record<string, unknown>;
    const deps = pkg.dependencies as Record<string, string>;
    for (const [name, ver] of Object.entries(deps)) {
      expect(`${name}@${ver}`).not.toMatch(/^.+@[\^~]/);
    }
  });

  // SETUP-005: build script contains lint and test
  it('build script contains lint and test (SETUP-005)', () => {
    const pkg = snapshot['package.json'] as Record<string, unknown>;
    const scripts = pkg.scripts as Record<string, string>;
    expect(scripts.build).toContain('lint');
    expect(scripts.build).toContain('test');
  });

  // SETUP-004 + Rule 33 baseline scripts
  it.each([
    'build', 'lint', 'lint:fix', 'test', 'test:unit',
    'test:integration', 'test:integration:local', 'test:integration:dev',
    'test:e2e', 'test:ci', 'prebuild', 'docs:validate', 'docs:serve',
    'docs:bundle', 'start', 'start:local', 'generate', 'precommit',
  ])('has required script "%s" (SETUP-004)', (scriptName: string) => {
    const pkg = snapshot['package.json'] as Record<string, unknown>;
    const scripts = pkg.scripts as Record<string, string>;
    expect(scripts[scriptName]).toBeDefined();
  });

  // SEC-001: audit scripts
  it.each(['audit', 'audit:fix', 'audit:ci'])('has audit script "%s" (SEC-001)', (scriptName: string) => {
    const pkg = snapshot['package.json'] as Record<string, unknown>;
    const scripts = pkg.scripts as Record<string, string>;
    expect(scripts[scriptName]).toBeDefined();
  });

  // TEST-003: integration test scripts (subset of SETUP-004)
  it('has test:integration:local script (TEST-003)', () => {
    const pkg = snapshot['package.json'] as Record<string, unknown>;
    const scripts = pkg.scripts as Record<string, string>;
    expect(scripts['test:integration:local']).toBeDefined();
  });
});

describe('src/dtos', () => {
  it('scaffolds operation DTO file for getHealth', () => {
    const content = snapshot['src/dtos/get-health.dto.ts'] as string;
    expect(content).toContain('export type GetHealthRequest = void;');
    expect(content).toContain('export type GetHealthResponse = HealthResponse;');
  });

  it('scaffolds operation DTO file for getWarmup', () => {
    const content = snapshot['src/dtos/get-warmup.dto.ts'] as string;
    expect(content).toContain('export type GetWarmupRequest = void;');
    expect(content).toContain('export type GetWarmupResponse = HealthResponse;');
  });
});

// ─── INFRA-003: tsconfig flags ────────────────────────────────────────────────
describe('tsconfig.json', () => {
  it('has all required compiler flags (INFRA-003)', () => {
    const tsconfig = snapshot['tsconfig.json'] as { compilerOptions: Record<string, unknown> };
    const opts = tsconfig.compilerOptions;
    const required = ['strict', 'esModuleInterop', 'noUncheckedIndexedAccess', 'noUnusedLocals',
      'noUnusedParameters', 'noFallthroughCasesInSwitch', 'composite', 'skipLibCheck',
      'declaration', 'sourceMap', 'target', 'module'];
    for (const flag of required) {
      // Each entry must be present and truthy (not undefined/false)
      expect(opts[flag]).not.toBeUndefined();
      expect(opts[flag]).not.toBe(false);
    }
  });

  it('does not define inlineSourceMap alongside sourceMap in dev config', () => {
    const tsconfigDev = snapshot['tsconfig.dev.json'] as { compilerOptions: Record<string, unknown> };
    const opts = tsconfigDev.compilerOptions;
    expect(opts.inlineSourceMap).toBeUndefined();
    expect(opts.inlineSources).toBeUndefined();
    expect(opts.sourceMap).toBe(true);
  });

  it('includes JSON schema files in tsconfig include patterns', () => {
    const tsconfig = snapshot['tsconfig.json'] as { include: string[] };
    expect(tsconfig.include).toContain('src/**/*.json');
  });
});

// ─── INFRA-006: ESLint rules ───────────────────────────────────────────────────
describe('ESLint config', () => {
  it('uses .eslintrc.cjs for type:module projects', () => {
    expect(snapshot['.eslintrc.cjs']).toBeDefined();
    expect(snapshot['.eslintrc.js']).toBeUndefined();
  });
  it('contains all required rules (INFRA-006)', () => {
    const eslintKey = Object.keys(snapshot).find((k) => k.includes('eslintrc') || k.includes('eslint.config'));
    expect(eslintKey).toBeDefined();
    const content = JSON.stringify(snapshot[eslintKey!]);
    const required = [
      '@typescript-eslint/no-explicit-any',
      'no-console',
      '@typescript-eslint/explicit-function-return-type',
      'eqeqeq',
      'no-shadow',
    ];
    for (const rule of required) {
      expect(content).toContain(rule);
    }
  });
});

// ─── INFRA-007: Prettier ──────────────────────────────────────────────────────
describe('Prettier', () => {
  it('has a prettier config file (INFRA-007)', () => {
    const hasKey = Object.keys(snapshot).some((k) => k.includes('prettierrc') || k.includes('prettier.config'));
    expect(hasKey).toBe(true);
  });
});

// ─── ARCH-002: canonical entry point ──────────────────────────────────────────
describe('src/index.ts', () => {
  it('uses buildRouter from chassislibs (ARCH-002)', () => {
    const content = snapshot['src/index.ts'] as string;
    expect(content).toContain('buildRouter');
  });

  it('uses composeRoutes from chassislibs (ARCH-002)', () => {
    const content = snapshot['src/index.ts'] as string;
    expect(content).toContain('composeRoutes');
    expect(content).toContain('composeRoutes([routes])');
  });

  it('imports routes from src/routes/router.js (ARCH-002)', () => {
    const content = snapshot['src/index.ts'] as string;
    expect(content).toContain("'./routes/router.js'");
  });

  it('uses direct composeRoutes and buildRouter wiring from chassislibs', () => {
    const content = snapshot['src/index.ts'] as string;
    expect(content).toContain("import { composeRoutes, buildRouter } from '@its/chassislibs';");
    expect(content).toContain('buildRouter(composeRoutes([routes]))');
    expect(content).not.toContain('??');
  });
});

// ─── ARCH-005: router only has route definitions ───────────────────────────────
describe('src/routes/router.ts', () => {
  it('uses .js extension on imports (INFRA-005)', () => {
    const content = snapshot['src/routes/router.ts'] as string;
    expect(content).toMatch(/from '.*\.js'/);
  });

  it('exports routes array (ARCH-005)', () => {
    const content = snapshot['src/routes/router.ts'] as string;
    expect(content).toContain('export const routes');
  });

  it('imports ExtendedRoute from @its/chassislibs for route typing (ARCH-002)', () => {
    const content = snapshot['src/routes/router.ts'] as string;
    expect(content).toContain("import type { ExtendedRoute } from '@its/chassislibs';");
    expect(content).toContain('ExtendedRoute[]');
  });

  it('contains GET /health route (API-006)', () => {
    const content = snapshot['src/routes/router.ts'] as string;
    expect(content).toContain("path: '/health'");
    expect(content).toContain("method: 'GET'");
  });

  it('contains GET /warmup route (API-007)', () => {
    const content = snapshot['src/routes/router.ts'] as string;
    expect(content).toContain("path: '/warmup'");
  });

  it('references imported JSON schema variables instead of inline schema objects (API-005)', () => {
    const content = snapshot['src/routes/router.ts'] as string;
    expect(content).toContain('import healthResponseSchema');
    expect(content).not.toContain('$ref');
  });
});

// ─── ARCH-006: handlers ───────────────────────────────────────────────────────
describe('src/handlers/getHealth.ts', () => {
  it('exports getHealth function (ARCH-006)', () => {
    const content = snapshot['src/handlers/getHealth.ts'] as string;
    expect(content).toContain('export async function getHealth');
  });

  it('imports http-errors (ARCH-004)', () => {
    const content = snapshot['src/handlers/getHealth.ts'] as string;
    expect(content).toContain('http-errors');
  });

  it('has TSDoc comment (TEST-005)', () => {
    const content = snapshot['src/handlers/getHealth.ts'] as string;
    expect(content).toContain('/**');
  });

  it('does not use console.log (OBS-001)', () => {
    const content = snapshot['src/handlers/getHealth.ts'] as string;
    expect(content).not.toMatch(/console\.(log|info|warn|error|debug)/);
  });
});

// ─── API-001: OpenAPI spec ────────────────────────────────────────────────────
describe('docs/openapi.yaml', () => {
  it('exists (API-001)', () => {
    expect(snapshot['docs/openapi.yaml']).toBeDefined();
  });

  it('is OpenAPI 3.x (API-001)', () => {
    const content = snapshot['docs/openapi.yaml'] as string;
    expect(content).toContain('openapi: 3');
  });

  it('contains x-its-service metadata for sync generation', () => {
    const content = snapshot['docs/openapi.yaml'] as string;
    expect(content).toContain('x-its-service:');
    expect(content).toContain('persistence: dynamodb');
  });

  it('defines servers and security metadata required by docs linting', () => {
    const content = snapshot['docs/openapi.yaml'] as string;
    expect(content).toContain('servers:');
    expect(content).toContain('https://{stage}.api.its.dev');
    expect(content).toContain('securitySchemes:');
    expect(content).toContain('ApiKeyAuth:');
    expect(content).toContain('security: []');
  });

  it('uses internal component refs and includes commented sync examples', () => {
    const content = snapshot['docs/openapi.yaml'] as string;
    expect(content).toContain("$ref: '#/components/schemas/HealthResponse'");
    expect(content).toContain('# /v1/example-entity:');
  });

  it('allows both health and warmup status values in the default schema', () => {
    const content = snapshot['docs/openapi.yaml'] as string;
    expect(content).toContain('enum: [ok, warm]');
  });
});

// ─── API-004: schemas dir ─────────────────────────────────────────────────────
describe('src/schemas/', () => {
  it('contains health-response.json (API-004)', () => {
    expect(snapshot['src/schemas/health-response.json']).toBeDefined();
  });
});

describe('src/types/chassislibs-router-compat.d.ts', () => {
  it('is not scaffolded because route compatibility types are declared locally', () => {
    expect(snapshot['src/types/chassislibs-router-compat.d.ts']).toBeUndefined();
  });
});

// ─── OBS-002: X-Ray tracing in SAM template ───────────────────────────────────
describe('template.yaml', () => {
  it('exists', () => {
    expect(snapshot['template.yaml']).toBeDefined();
  });

  it('has Tracing: Active (OBS-002)', () => {
    const content = snapshot['template.yaml'] as string;
    expect(content).toContain('Tracing: Active');
  });

  it('marks public probes ApiKeyRequired: false (ARCH-008 exemption)', () => {
    const content = snapshot['template.yaml'] as string;
    expect(content).toContain('ApiKeyRequired: false');
  });

  it('provisions an API key and usage plan for keyed operations', () => {
    const content = snapshot['template.yaml'] as string;
    expect(content).toContain('AWS::ApiGateway::ApiKey');
    expect(content).toContain('AWS::ApiGateway::UsagePlan');
    expect(content).toContain('AWS::ApiGateway::UsagePlanKey');
  });

  it('has single Lambda function (ARCH-007)', () => {
    const content = snapshot['template.yaml'] as string;
    const matches = content.match(/Type: AWS::Serverless::Function/g) ?? [];
    expect(matches).toHaveLength(1);
  });
});

// ─── TEST-001: jest coverage thresholds ───────────────────────────────────────
describe('jest.config.cjs', () => {
  it('exists (TEST-001)', () => {
    expect(snapshot['jest.config.cjs']).toBeDefined();
  });

  it('has lines coverage threshold >= 80 (TEST-001)', () => {
    const content = snapshot['jest.config.cjs'] as string;
    expect(content).toContain('lines: 80');
  });

  it('has branches coverage threshold >= 70 (TEST-001)', () => {
    const content = snapshot['jest.config.cjs'] as string;
    expect(content).toContain('branches: 70');
  });
});

// ─── TEST-002: test directories ────────────────────────────────────────────────
describe('test directories', () => {
  it.each(['tests/unit/.gitkeep', 'tests/integration/.gitkeep', 'tests/e2e/.gitkeep'])(
    'has %s (TEST-002)',
    (filePath: string) => {
      expect(snapshot[filePath]).toBeDefined();
    },
  );

  it('includes an executable baseline unit test', () => {
    const content = snapshot['tests/unit/health-handlers.test.ts'] as string;
    expect(content).toContain('getHealth');
    expect(content).toContain('getWarmup');
  });
});

// ─── TEST-004: mock adapters ───────────────────────────────────────────────────
describe('tests/unit/mockHealthRepository.ts', () => {
  it('exists (TEST-004)', () => {
    expect(snapshot['tests/unit/mockHealthRepository.ts']).toBeDefined();
  });

  it('has reset() method (TEST-004)', () => {
    const content = snapshot['tests/unit/mockHealthRepository.ts'] as string;
    expect(content).toContain('reset()');
  });

  it('has seed() method (TEST-004)', () => {
    const content = snapshot['tests/unit/mockHealthRepository.ts'] as string;
    expect(content).toContain('seed(');
  });
});

// ─── SETUP-001: setup.cjs ─────────────────────────────────────────────────────
describe('setup scripts', () => {
  it('has scripts/setup.cjs (SETUP-001)', () => {
    expect(snapshot['scripts/setup.cjs']).toBeDefined();
  });

  it('has scripts/auth-azure.sh (SETUP-002)', () => {
    expect(snapshot['scripts/auth-azure.sh']).toBeDefined();
  });

  it('has scripts/check-docs.cjs (SETUP-002)', () => {
    expect(snapshot['scripts/check-docs.cjs']).toBeDefined();
  });

  it('has scripts/verify-setup.cjs (SETUP-002)', () => {
    expect(snapshot['scripts/verify-setup.cjs']).toBeDefined();
  });
});

// ─── SETUP-003: dev setup docs ────────────────────────────────────────────────
describe('developer setup files', () => {
  it('has DEV_SETUP.md (SETUP-003)', () => {
    expect(snapshot['DEV_SETUP.md']).toBeDefined();
  });

  it('has .env.example (SETUP-003)', () => {
    expect(snapshot['.env.example']).toBeDefined();
  });

  it('has .npmrc.example (SETUP-003)', () => {
    expect(snapshot['.npmrc.example']).toBeDefined();
  });
});

// ─── genesis.config.yml ───────────────────────────────────────────────────────
describe('genesis.config.yml', () => {
  it('exists with projectType: service', () => {
    const content = snapshot['genesis.config.yml'] as string;
    expect(content).toContain('projectType: service');
  });

  it('enables sync by default for scaffolded services', () => {
    const content = snapshot['genesis.config.yml'] as string;
    expect(content).toContain('sync:');
    expect(content).toContain('enabled: true');
    expect(content).toContain('persistence: dynamodb');
  });
});

describe('.gitignore', () => {
  it('ignores generated Genesis runtime artifacts', () => {
    const content = snapshot['.gitignore'] as string;
    expect(content).toContain('.genesis/');
  });
});
