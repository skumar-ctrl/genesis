import type { Config } from 'jest';

const config: Config = {
  projects: [
    '<rootDir>/packages/engine/jest.config.ts',
    '<rootDir>/packages/cli/jest.config.ts',
    '<rootDir>/packages/standards-core/jest.config.ts',
    '<rootDir>/packages/mcp/jest.config.ts',
    '<rootDir>/packages/projen-genesis/jest.config.ts',
  ],
};

export default config;
