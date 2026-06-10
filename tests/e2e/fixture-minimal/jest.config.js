/** @type {import('jest').Config} */
const config = {
  preset: 'ts-jest/presets/default-esm',
  testEnvironment: 'node',
  extensionsToTreatAsEsm: ['.ts'],
  moduleNameMapper: {
    '^(\\.{1,2}/.*)\\.js$': '$1',
  },
  transform: {
    '^.+\\.ts$': ['ts-jest', { useESM: true }],
  },
  testMatch: ['<rootDir>/tests/**/*.test.ts'],
  coverageThreshold: {
    global: {
      lines: 80,
      branches: 70,
    },
  },
  collectCoverageFrom: ['src/**/*.ts', '!src/**/*.test.ts'],
};

module.exports = config;