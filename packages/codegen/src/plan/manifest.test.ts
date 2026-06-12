import { describe, expect, test } from '@jest/globals';
import { join } from 'path';
import { mkdtemp, rm } from 'fs/promises';
import { tmpdir } from 'os';
import { readManifest, writeManifest } from './manifest.js';

describe('manifest', () => {
  test('returns default manifest when file is missing', async () => {
    const tempDir = await mkdtemp(join(tmpdir(), 'codegen-manifest-'));
    try {
      const manifest = await readManifest(tempDir);
      expect(manifest.version).toBe(1);
      expect(manifest.artifacts).toHaveLength(0);
    } finally {
      await rm(tempDir, { recursive: true, force: true });
    }
  });

  test('round-trips manifest read/write', async () => {
    const tempDir = await mkdtemp(join(tmpdir(), 'codegen-manifest-'));
    try {
      await writeManifest(tempDir, {
        version: 1,
        openApiHash: 'sha256:test',
        generatedAt: '2026-01-01T00:00:00.000Z',
        artifacts: [
          {
            path: 'src/models/order.model.ts',
            kind: 'entity-model',
            ownership: 'full',
            sha256: 'sha256:abc',
            source: '#/components/schemas/Order',
          },
        ],
      });

      const loaded = await readManifest(tempDir);
      expect(loaded.openApiHash).toBe('sha256:test');
      expect(loaded.artifacts[0]?.path).toBe('src/models/order.model.ts');
    } finally {
      await rm(tempDir, { recursive: true, force: true });
    }
  });
});
