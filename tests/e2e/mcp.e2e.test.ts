import { resolve } from 'path';
import { createGenesisMcpServer } from '../../packages/mcp/dist/server.js';

const repoRoot = process.cwd();
const cliRoot = resolve(repoRoot, 'packages/cli');
const compliantFixture = resolve(repoRoot, 'tests/e2e/fixture-compliant');
let previousCwd = process.cwd();

describe('t19 mcp e2e', () => {
  beforeAll(() => {
    previousCwd = process.cwd();
    process.chdir(cliRoot);
  });

  afterAll(() => {
    process.chdir(previousCwd);
  });

  test('validate_repository reports score 100 for fixture-compliant', async () => {
    const mcp = await createGenesisMcpServer({ projectRoot: cliRoot });
    const output = await mcp.invokeTool('validate_repository', {
      path: compliantFixture,
    });

    const violations = output['violations'] as unknown[];
    expect(output['score']).toBe(100);
    expect(violations).toHaveLength(0);
  });
});
