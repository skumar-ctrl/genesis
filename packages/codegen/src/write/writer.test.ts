import { describe, expect, test } from '@jest/globals';
import { join } from 'path';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'fs/promises';
import { tmpdir } from 'os';
import { contentHash } from './markers.js';
import { writePlannedFiles } from './writer.js';
import type { GenerationPlanResult } from '../plan/planner.js';

describe('writer', () => {
  test('writes create/update files and reports conflicts', async () => {
    const tempDir = await mkdtemp(join(tmpdir(), 'codegen-writer-'));
    try {
      await writeFile(join(tempDir, 'conflict.ts'), 'user-edit', 'utf-8');

      const plan: GenerationPlanResult = {
        generated: [
          {
            path: 'new.ts',
            contents: 'new-content',
            ownership: 'full',
            sourcePointer: '#/new',
          },
          {
            path: 'conflict.ts',
            contents: 'generated-content',
            ownership: 'full',
            sourcePointer: '#/conflict',
          },
        ],
        create: [
          {
            path: 'new.ts',
            sha256: contentHash('new-content'),
          },
        ],
        update: [],
        unchanged: [],
        delete: [],
        conflicts: [
          {
            path: 'conflict.ts',
            reason: 'Managed file was edited by hand.',
          },
        ],
      };

      const report = await writePlannedFiles(tempDir, plan, { force: false });
      expect(report.wrote).toEqual(['new.ts']);
      expect(report.conflicts).toEqual(['conflict.ts']);
    } finally {
      await rm(tempDir, { recursive: true, force: true });
    }
  });

  test('merges region-owned generated content without overwriting host file', async () => {
    const tempDir = await mkdtemp(join(tmpdir(), 'codegen-writer-'));
    try {
      await mkdir(join(tempDir, 'src', 'routes'), { recursive: true });
      await writeFile(
        join(tempDir, 'src', 'routes', 'router.ts'),
        [
          "import type { ExtendedRoute } from '@its/chassislibs';",
          '// genesis:routes:start',
          'export const routes = [];',
          '// genesis:routes:end',
          'export const keepMe = true;',
          '',
        ].join('\n'),
        'utf-8',
      );

      const plan: GenerationPlanResult = {
        generated: [
          {
            path: 'src/routes/router.ts',
            contents: [
              '// genesis:routes:start',
              "export const routes = [{ method: 'GET', path: '/health' }];",
              '// genesis:routes:end',
            ].join('\n'),
            ownership: 'region',
            regionId: 'routes',
            sourcePointer: '#/paths',
          },
        ],
        create: [],
        update: [
          {
            path: 'src/routes/router.ts',
            sha256: contentHash('region'),
          },
        ],
        unchanged: [],
        delete: [],
        conflicts: [],
      };

      const report = await writePlannedFiles(tempDir, plan, { force: false });
      const merged = await readFile(join(tempDir, 'src', 'routes', 'router.ts'), 'utf-8');
      expect(report.wrote).toEqual(['src/routes/router.ts']);
      expect(merged).toContain("path: '/health'");
      expect(merged).toContain('export const keepMe = true;');
    } finally {
      await rm(tempDir, { recursive: true, force: true });
    }
  });
});
