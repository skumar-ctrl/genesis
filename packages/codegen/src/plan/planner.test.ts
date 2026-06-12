import { describe, expect, test } from '@jest/globals';
import { join } from 'path';
import { mkdir, mkdtemp, rm, writeFile } from 'fs/promises';
import { tmpdir } from 'os';
import { planGeneration } from './planner.js';
import type { GeneratedFile } from '../generators/generator.js';

describe('planner', () => {
  test('classifies create, unchanged, and update files', async () => {
    const tempDir = await mkdtemp(join(tmpdir(), 'codegen-plan-'));
    try {
      await writeFile(join(tempDir, 'existing-unchanged.ts'), 'same-content', 'utf-8');
      await writeFile(join(tempDir, 'existing-update.ts'), 'old-content', 'utf-8');

      const generated: GeneratedFile[] = [
        {
          path: 'new-file.ts',
          contents: 'new',
          ownership: 'full',
          sourcePointer: '#/new',
        },
        {
          path: 'existing-unchanged.ts',
          contents: 'same-content',
          ownership: 'full',
          sourcePointer: '#/same',
        },
        {
          path: 'existing-update.ts',
          contents: 'new-content',
          ownership: 'full',
          sourcePointer: '#/update',
        },
      ];

      const plan = await planGeneration(tempDir, generated, {
        version: 1,
        openApiHash: 'sha256:source',
        generatedAt: '2026-01-01T00:00:00.000Z',
        artifacts: [],
      });

      expect(plan.create.map((entry) => entry.path)).toEqual(['new-file.ts']);
      expect(plan.unchanged.map((entry) => entry.path)).toEqual(['existing-unchanged.ts']);
      expect(plan.update.map((entry) => entry.path)).toEqual(['existing-update.ts']);
    } finally {
      await rm(tempDir, { recursive: true, force: true });
    }
  });

  test('limits delete planning to managed directories', async () => {
    const tempDir = await mkdtemp(join(tmpdir(), 'codegen-plan-'));
    try {
      const plan = await planGeneration(
        tempDir,
        [],
        {
          version: 1,
          openApiHash: 'sha256:source',
          generatedAt: '2026-01-01T00:00:00.000Z',
          artifacts: [
            {
              path: 'src/models/order.model.ts',
              kind: 'entity-model',
              ownership: 'full',
              sha256: 'sha256:abc',
              source: '#/components/schemas/Order',
            },
            {
              path: 'docs/openapi.yaml',
              kind: 'generated',
              ownership: 'full',
              sha256: 'sha256:def',
              source: '#/paths',
            },
          ],
        },
        { managedDirs: ['src/models'] },
      );

      expect(plan.delete.map((entry) => entry.path)).toEqual(['src/models/order.model.ts']);
    } finally {
      await rm(tempDir, { recursive: true, force: true });
    }
  });

  test('detects region updates by comparing merged content', async () => {
    const tempDir = await mkdtemp(join(tmpdir(), 'codegen-plan-'));
    try {
      await mkdir(join(tempDir, 'src', 'routes'), { recursive: true });
      await writeFile(
        join(tempDir, 'src', 'routes', 'router.ts'),
        [
          "import type { ExtendedRoute } from '@its/chassislibs';",
          '// genesis:routes:start',
          'export const routes = [];',
          '// genesis:routes:end',
          '',
        ].join('\n'),
        'utf-8',
      );
      const generated: GeneratedFile[] = [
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
      ];

      const plan = await planGeneration(tempDir, generated, {
        version: 1,
        openApiHash: 'sha256:source',
        generatedAt: '2026-01-01T00:00:00.000Z',
        artifacts: [],
      });

      expect(plan.update.map((entry) => entry.path)).toEqual(['src/routes/router.ts']);
      expect(plan.conflicts).toHaveLength(0);
    } finally {
      await rm(tempDir, { recursive: true, force: true });
    }
  });
});
