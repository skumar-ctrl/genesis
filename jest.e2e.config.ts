import type { Config } from 'jest';

const config: Config = {
  displayName: 'e2e',
  preset: 'ts-jest/presets/default-esm',
  testEnvironment: 'node',
  rootDir: '.',
  testMatch: ['<rootDir>/tests/e2e/**/*.e2e.test.ts'],
  extensionsToTreatAsEsm: ['.ts'],
  moduleNameMapper: {
    '^@genesis/engine$': '<rootDir>/packages/engine/src/index.ts',
    '^@genesis/cli$': '<rootDir>/packages/cli/src/index.ts',
    '^@genesis/codegen$': '<rootDir>/packages/codegen/src/index.ts',
    '^@genesis/mcp$': '<rootDir>/packages/mcp/src/server.ts',
    '^@genesis/projen-genesis$': '<rootDir>/packages/projen-genesis/src/index.ts',
    '^@genesis/standards-core$': '<rootDir>/packages/standards-core/src/index.ts',
    '^(\\.{1,2}/.*)\\.js$': '$1',
  },
  transform: {
    '^.+\\.ts$': ['ts-jest', { useESM: true, tsconfig: './tests/e2e/tsconfig.json' }],
  },
  testTimeout: 60000,
};

export default config;
