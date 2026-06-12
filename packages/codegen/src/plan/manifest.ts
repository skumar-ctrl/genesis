import { readFile } from 'fs/promises';
import { join } from 'path';
import { writeFileForce } from '@genesis/engine';

const MANIFEST_PATH = join('.genesis', 'sync-manifest.json');

export interface ManifestArtifact {
  path: string;
  kind: string;
  ownership: 'full' | 'region';
  sha256: string;
  source: string;
}

export interface SyncManifest {
  version: number;
  openApiHash: string;
  generatedAt: string;
  artifacts: ManifestArtifact[];
}

export async function readManifest(projectRoot: string): Promise<SyncManifest> {
  const manifestPath = join(projectRoot, MANIFEST_PATH);
  try {
    const raw = await readFile(manifestPath, 'utf-8');
    const parsed = JSON.parse(raw) as SyncManifest;
    return {
      version: parsed.version,
      openApiHash: parsed.openApiHash,
      generatedAt: parsed.generatedAt,
      artifacts: parsed.artifacts ?? [],
    };
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
      return emptyManifest();
    }
    throw new Error(`Failed to read sync manifest: ${String(error)}`);
  }
}

export async function writeManifest(projectRoot: string, manifest: SyncManifest): Promise<void> {
  const manifestPath = join(projectRoot, MANIFEST_PATH);
  const contents = `${JSON.stringify(manifest, null, 2)}\n`;
  await writeFileForce(manifestPath, contents, 'utf-8');
}

export function emptyManifest(): SyncManifest {
  return {
    version: 1,
    openApiHash: '',
    generatedAt: '',
    artifacts: [],
  };
}
