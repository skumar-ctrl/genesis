import { SampleFile, typescript, javascript } from 'projen';
const { TypeScriptModuleResolution } = javascript;
import { ChassisLibsComponent } from './components/ChassisLibsComponent.js';
import { OpenApiComponent } from './components/OpenApiComponent.js';
import { SamTemplateComponent } from './components/SamTemplateComponent.js';
import { TestingComponent } from './components/TestingComponent.js';
import { SetupScriptsComponent } from './components/SetupScriptsComponent.js';
import { GenesisConfigComponent } from './components/GenesisConfigComponent.js';

export interface GenesisAwsLambdaProjectOptions
  extends Omit<typescript.TypeScriptProjectOptions, 'name'> {
  /** The service name (lowercase kebab-case). Used as the scoped package name. */
  readonly serviceName: string;
  /** AWS region for SAM template. Defaults to 'eu-west-1'. */
  readonly awsRegion?: string;
}

/**
 * A Projen TypeScriptProject subclass that synthesises a fully ITS-standards-compliant
 * AWS Lambda microservice. All scaffolded projects pass `genesis validate` with zero violations.
 */
export class GenesisAwsLambdaProject extends typescript.TypeScriptProject {
  constructor(options: GenesisAwsLambdaProjectOptions) {
    const { serviceName, awsRegion = 'eu-west-1', ...rest } = options;

    super({
      ...rest,
      name: `@its/${serviceName}`,
      packageManager: javascript.NodePackageManager.PNPM,
      projenrcTs: true,
      defaultReleaseBranch: rest.defaultReleaseBranch ?? 'main',
      github: rest.github ?? false,
      sampleCode: false,
      eslint: true,
      prettier: true,
      // tsconfig flags required by INFRA-003
      tsconfig: {
        compilerOptions: {
          strict: true,
          esModuleInterop: true,
          skipLibCheck: true,
          noUncheckedIndexedAccess: true,
          noUnusedLocals: true,
          noUnusedParameters: true,
          declaration: true,
          declarationMap: true,
          sourceMap: true,
          target: 'ES2022',
          module: 'NodeNext',
          moduleResolution: TypeScriptModuleResolution.NODE_NEXT,
        },
      },
    });

    // INFRA-004: type: module
    this.package.addField('type', 'module');
    // Keep a single Jest config source to avoid "Multiple configurations found" in scaffolded services.
    this.package.file.addDeletionOverride('jest');
    this.gitignore.addPatterns('.genesis/');

    // composite is not in Projen's TypeScriptCompilerOptions interface — inject directly
    this.tsconfig?.file.addOverride('compilerOptions.composite', true);
    this.tsconfig?.file.addDeletionOverride('compilerOptions.inlineSourceMap');
    this.tsconfig?.file.addDeletionOverride('compilerOptions.inlineSources');
    this.tsconfig?.file.addOverride('include', ['src/**/*.ts', 'src/**/*.json']);
    this.tsconfigDev?.file.addDeletionOverride('compilerOptions.inlineSourceMap');
    this.tsconfigDev?.file.addDeletionOverride('compilerOptions.inlineSources');

    // ARCH-001: chassis + tracing deps (exact versions — SEC-002)
    this.addDeps(
      '@its/chassislibs@2.4.0',
      '@middy/core@6.0.0',
      '@middy/http-router@6.0.0',
      '@middy/http-json-body-parser@6.0.0',
      'aws-xray-sdk-core@3.11.0',
      'http-errors@2.0.0',
      'ulid@2.3.0',
    );
    this.addDevDeps('@types/http-errors@2.0.4');
    this.addDevDeps('eslint@8.57.0');

    // INFRA-006: ESLint rules required by the standards
    this.eslint?.addRules({
      '@typescript-eslint/no-explicit-any': 'error',
      'no-console': 'error',
      '@typescript-eslint/explicit-function-return-type': 'error',
      eqeqeq: ['error', 'always'],
      'no-shadow': 'error',
    });

    new SampleFile(this, '.eslintrc.cjs', {
      contents: [
        'module.exports = {',
        "  parser: '@typescript-eslint/parser',",
        "  plugins: ['@typescript-eslint'],",
        "  extends: ['eslint:recommended', 'plugin:@typescript-eslint/recommended'],",
        '  rules: {',
        "    '@typescript-eslint/no-explicit-any': 'error',",
        "    'no-console': 'error',",
        "    '@typescript-eslint/explicit-function-return-type': 'error',",
        "    eqeqeq: 'error',",
        "    'no-shadow': 'error',",
        '  },',
        '};',
      ].join('\n'),
    });

    // SETUP-004: Projen names its lint task "eslint"; add "lint" and "lint:fix" via override
    this.package.file.addOverride('scripts.lint', 'npx eslint src --ext .ts --max-warnings 0');
    this.package.file.addOverride('scripts.lint:fix', 'npx eslint src --ext .ts --max-warnings 0 --fix');
    this.package.file.addOverride('scripts.test', 'jest --config jest.config.cjs --coverage');
    this.package.file.addOverride('scripts.test:watch', 'jest --config jest.config.cjs --watch');
    this.package.file.addOverride(
      'scripts.test:ci',
      'jest --config jest.config.cjs --ci --coverage --maxWorkers=2',
    );
    this.package.file.addOverride('scripts.prebuild', 'pnpm run lint');

    // SETUP-005: override the package.json build script text so "lint" and "test" keywords are
    // present. addOverride applies after Projen's task rendering so it always wins.
    this.package.file.addOverride(
      'scripts.build',
      'pnpm run lint && pnpm run test && pnpm run compile',
    );

    // Remaining scripts Projen doesn't auto-create
    this.addScripts({
      'test:unit': 'jest --config jest.config.cjs --testPathPatterns=tests/unit',
      'test:integration': 'jest --config jest.config.cjs --testPathPatterns=tests/integration',
      'test:integration:local': 'LOCAL=true jest --config jest.config.cjs --testPathPatterns=tests/integration',
      'test:integration:dev': 'ENV=dev jest --config jest.config.cjs --testPathPatterns=tests/integration',
      'test:e2e': 'jest --config jest.config.cjs --testPathPatterns=tests/e2e',
      'docs:validate': 'npx @redocly/cli lint docs/openapi.yaml',
      'docs:serve': 'npx @redocly/cli preview-docs docs/openapi.yaml',
      'docs:bundle': 'npx @redocly/cli bundle docs/openapi.yaml -o docs/openapi.bundle.yaml',
      start: 'sam local start-api',
      'start:local': 'sam local start-api --env-vars .env.json',
      generate: 'npx openapi-typescript docs/openapi.yaml -o src/schemas/generated.d.ts',
      precommit: 'pnpm lint && pnpm test',
      // SEC-001: audit scripts
      audit: 'pnpm audit',
      'audit:fix': 'pnpm audit --fix',
      'audit:ci': 'pnpm audit --audit-level=high',
      // Developer convenience
      setup: 'node scripts/setup.cjs',
    });

    // Components
    new ChassisLibsComponent(this);
    new OpenApiComponent(this, serviceName);
    new SamTemplateComponent(this, serviceName, awsRegion);
    new TestingComponent(this);
    new SetupScriptsComponent(this);
    new GenesisConfigComponent(this, serviceName);
  }
}
