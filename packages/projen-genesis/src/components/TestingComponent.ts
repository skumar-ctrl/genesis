import { Component, SampleFile } from 'projen';
import type { NodeProject } from 'projen/lib/javascript/index.js';

/**
 * Scaffolds the testing infrastructure.
 * Satisfies: TEST-001 (coverage thresholds), TEST-002 (test dirs),
 *             TEST-003 (integration scripts), TEST-004 (mock adapters), TEST-005 (TSDoc).
 */
export class TestingComponent extends Component {
  constructor(project: NodeProject) {
    super(project);

    new SampleFile(project, 'jest.config.cjs', {
      contents: [
        "/** @type {import('jest').Config} */",
        'const config = {',
        "  preset: 'ts-jest/presets/default-esm',",
        "  testEnvironment: 'node',",
        "  extensionsToTreatAsEsm: ['.ts'],",
        '  moduleNameMapper: {',
        "    '^(\\\\.{1,2}/.*)\\\\.js$': '$1',",
        '  },',
        '  transform: {',
        "    '^.+\\\\.ts$': ['ts-jest', { useESM: true, diagnostics: { ignoreCodes: [151002] } }],",
        '  },',
        "  testMatch: ['<rootDir>/tests/**/*.test.ts'],",
        '  coverageThreshold: {',
        '    global: {',
        '      lines: 80,',
        '      branches: 70,',
        '    },',
        '  },',
        "  collectCoverageFrom: ['src/handlers/**/*.ts', '!src/**/*.test.ts'],",
        '};',
        '',
        'module.exports = config;',
      ].join('\n'),
    });

    new SampleFile(project, 'tests/unit/.gitkeep', { contents: '# directory placeholder' });
    new SampleFile(project, 'tests/integration/.gitkeep', { contents: '# directory placeholder' });
    new SampleFile(project, 'tests/e2e/.gitkeep', { contents: '# directory placeholder' });

    new SampleFile(project, 'tests/unit/mockHealthRepository.ts', {
      contents: [
        '/** In-memory health repository for testing. */',
        'export class MockHealthRepository {',
        '  private checks: Array<{ name: string; status: string }> = [];',
        '',
        '  /** Resets all recorded health checks. */',
        '  reset(): void {',
        '    this.checks = [];',
        '  }',
        '',
        '  /** Seeds the repository with initial health check data. */',
        '  seed(data: Array<{ name: string; status: string }>): void {',
        '    this.checks = [...data];',
        '  }',
        '',
        '  /** Returns the current health check results. */',
        '  findAll(): Array<{ name: string; status: string }> {',
        '    return this.checks;',
        '  }',
        '}',
      ].join('\n'),
    });

    new SampleFile(project, 'tests/unit/health-handlers.test.ts', {
      contents: [
        "import { getHealth } from '../../src/handlers/getHealth.js';",
        "import { getWarmup } from '../../src/handlers/getWarmup.js';",
        '',
        "describe('health handlers', () => {",
        "  it('returns ok status from getHealth', async () => {",
        '    const response = await getHealth();',
        '    expect(response.statusCode).toBe(200);',
        "    expect(JSON.parse(response.body)).toEqual({ status: 'ok' });",
        '  });',
        '',
        "  it('returns warm status from getWarmup', async () => {",
        '    const response = await getWarmup();',
        '    expect(response.statusCode).toBe(200);',
        "    expect(JSON.parse(response.body)).toEqual({ status: 'warm' });",
        '  });',
        '});',
      ].join('\n'),
    });

    new SampleFile(project, 'tests/integration/health.integration.test.ts', {
      contents: [
        "import { getHealth } from '../../src/handlers/getHealth.js';",
        "import { getWarmup } from '../../src/handlers/getWarmup.js';",
        '',
        "describe('health integration', () => {",
        "  it('serves the /health contract payload', async () => {",
        '    const response = await getHealth();',
        '    expect(response.statusCode).toBe(200);',
        "    expect(JSON.parse(response.body)).toEqual({ status: 'ok' });",
        '  });',
        '',
        "  it('serves the /warmup contract payload', async () => {",
        '    const response = await getWarmup();',
        '    expect(response.statusCode).toBe(200);',
        "    expect(JSON.parse(response.body)).toEqual({ status: 'warm' });",
        '  });',
        '});',
      ].join('\n'),
    });
  }
}
