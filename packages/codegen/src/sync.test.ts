import { describe, expect, test } from '@jest/globals';
import { dirname, join } from 'path';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'fs/promises';
import { tmpdir } from 'os';
import * as ts from 'typescript';
import { sync } from './index.js';

describe('sync', () => {
  test('returns in-sync no-op when sync is disabled', async () => {
    const report = await sync({
      projectRoot: process.cwd(),
      mode: 'check',
      config: {
        enabled: false,
        persistence: 'dynamodb',
        generateSdk: false,
        drift: 'error',
        managedDirs: ['src/models'],
      },
    });

    expect(report.inSync).toBe(true);
    expect(report.plan.create).toHaveLength(0);
    expect(report.wrote).toHaveLength(0);
  });

  test('produces a non-writing plan in check mode', async () => {
    const tempDir = await mkdtemp(join(tmpdir(), 'codegen-sync-'));
    try {
      await seedOpenApiFixture(tempDir);

      const report = await sync({
        projectRoot: tempDir,
        mode: 'check',
        config: {
          enabled: true,
          persistence: 'dynamodb',
          generateSdk: false,
          drift: 'error',
          managedDirs: ['src/models', 'src/dtos', 'src/services', 'src/handlers', 'src/routes'],
        },
      });

      expect(report.plan.create.length).toBeGreaterThan(0);
      expect(report.wrote).toHaveLength(0);
    } finally {
      await rm(tempDir, { recursive: true, force: true });
    }
  });

  test('writes generated files in apply mode', async () => {
    const tempDir = await mkdtemp(join(tmpdir(), 'codegen-sync-'));
    try {
      await seedOpenApiFixture(tempDir);

      const report = await sync({
        projectRoot: tempDir,
        mode: 'apply',
        config: {
          enabled: true,
          persistence: 'dynamodb',
          generateSdk: false,
          drift: 'error',
          managedDirs: ['src/models', 'src/dtos', 'src/services', 'src/handlers', 'src/routes'],
        },
      });

      expect(report.wrote.length).toBeGreaterThan(0);
      await expect(readFile(join(tempDir, 'src', 'models', 'order.model.ts'), 'utf-8')).resolves.toContain(
        'export interface Order',
      );
    } finally {
      await rm(tempDir, { recursive: true, force: true });
    }
  });

  test('emits sdk artifacts when emitSdk is enabled', async () => {
    const tempDir = await mkdtemp(join(tmpdir(), 'codegen-sync-'));
    try {
      await seedOpenApiFixture(tempDir);

      const report = await sync({
        projectRoot: tempDir,
        mode: 'apply',
        emitSdk: true,
        config: {
          enabled: true,
          persistence: 'dynamodb',
          generateSdk: false,
          drift: 'error',
          managedDirs: ['src/models', 'src/dtos', 'src/services', 'src/handlers', 'src/routes', 'sdk'],
        },
      });

      expect(report.wrote.some((path) => path.startsWith('sdk/'))).toBe(true);
      await expect(readFile(join(tempDir, 'sdk', 'src', 'client.ts'), 'utf-8')).resolves.toContain(
        'export class ServiceSdkClient',
      );
      const diagnostics = typecheckProject(join(tempDir, 'sdk', 'tsconfig.json'));
      expect(diagnostics).toHaveLength(0);
    } finally {
      await rm(tempDir, { recursive: true, force: true });
    }
  });
});

async function seedOpenApiFixture(projectRoot: string): Promise<void> {
  const source = join(process.cwd(), 'src', '__fixtures__', 'orders.yaml');
  const target = join(projectRoot, 'docs', 'openapi.yaml');
  const fixtureContents = await readFile(source, 'utf-8');
  await mkdir(join(projectRoot, 'docs'), { recursive: true });
  await mkdir(join(projectRoot, 'src'), { recursive: true });
  await mkdir(join(projectRoot, '.genesis'), { recursive: true });
  await mkdir(join(projectRoot, 'src', 'models'), { recursive: true });
  await mkdir(join(projectRoot, 'src', 'dtos'), { recursive: true });
  await mkdir(join(projectRoot, 'src', 'services'), { recursive: true });
  await mkdir(join(projectRoot, 'src', 'handlers'), { recursive: true });
  await mkdir(join(projectRoot, 'src', 'routes'), { recursive: true });
  await writeFile(target, fixtureContents, 'utf-8');
}

function typecheckProject(tsconfigPath: string): string[] {
  const configFile = ts.readConfigFile(tsconfigPath, ts.sys.readFile);
  if (configFile.error) {
    return [formatDiagnostic(configFile.error)];
  }

  const parsedConfig = ts.parseJsonConfigFileContent(
    configFile.config,
    ts.sys,
    dirname(tsconfigPath),
    undefined,
    tsconfigPath,
  );
  const program = ts.createProgram({
    rootNames: parsedConfig.fileNames,
    options: parsedConfig.options,
  });
  return ts.getPreEmitDiagnostics(program).map((diagnostic) => formatDiagnostic(diagnostic));
}

function formatDiagnostic(diagnostic: ts.Diagnostic): string {
  const message = ts.flattenDiagnosticMessageText(diagnostic.messageText, '\n');
  if (!diagnostic.file || diagnostic.start === undefined) {
    return message;
  }
  const { line, character } = diagnostic.file.getLineAndCharacterOfPosition(diagnostic.start);
  return `${diagnostic.file.fileName}:${line + 1}:${character + 1} ${message}`;
}
