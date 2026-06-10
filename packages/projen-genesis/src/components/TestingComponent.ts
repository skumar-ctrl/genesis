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

    new SampleFile(project, 'jest.config.js', {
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
        "    '^.+\\\\.ts$': ['ts-jest', { useESM: true }],",
        '  },',
        "  testMatch: ['<rootDir>/tests/**/*.test.ts'],",
        '  coverageThreshold: {',
        '    global: {',
        '      lines: 80,',
        '      branches: 70,',
        '    },',
        '  },',
        "  collectCoverageFrom: ['src/**/*.ts', '!src/**/*.test.ts'],",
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
  }
}
