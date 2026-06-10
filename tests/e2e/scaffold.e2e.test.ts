import { mkdir, readFile, rm } from 'fs/promises';
import { tmpdir } from 'os';
import { join, resolve } from 'path';
import { createGenesisMcpServer } from '../../packages/mcp/dist/server.js';

const repoRoot = process.cwd();
const cliRoot = resolve(repoRoot, 'packages/cli');
let previousCwd = process.cwd();

describe('t19 scaffold e2e', () => {
  beforeAll(() => {
    previousCwd = process.cwd();
    process.chdir(cliRoot);
  });

  afterAll(() => {
    process.chdir(previousCwd);
  });

  test('scaffold_service generates a project and validate_repository evaluates it', async () => {
    const tempRoot = join(tmpdir(), `genesis-e2e-scaffold-${Date.now()}`);
    await mkdir(tempRoot, { recursive: true });

    try {
      const mcp = await createGenesisMcpServer({ projectRoot: cliRoot });
      const scaffoldOutput = await mcp.invokeTool('scaffold_service', {
        name: 'demo-service',
        path: tempRoot,
      });
      const scaffoldPath = scaffoldOutput['projectPath'] as string;
      const validationOutput = await mcp.invokeTool('validate_repository', {
        path: scaffoldPath,
      });
      const violations = validationOutput['violations'] as unknown[];
      const gitignore = await readFile(join(scaffoldPath, '.gitignore'), 'utf-8');

      expect(scaffoldOutput['fileCount']).toBeDefined();
      expect(Array.isArray(violations)).toBe(true);
      expect(validationOutput['score']).toBe(100);
      expect(violations).toHaveLength(0);
      expect(gitignore).toContain('.genesis/');
    } finally {
      await rm(tempRoot, { recursive: true, force: true });
    }
  });
});
