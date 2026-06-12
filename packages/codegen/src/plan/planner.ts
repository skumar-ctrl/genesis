import { readFile } from 'fs/promises';
import { join } from 'path';
import type { GeneratedFile } from '../generators/generator.js';
import type { SyncManifest } from './manifest.js';
import { contentHash } from '../write/markers.js';
import { previewMergedRegionContent } from '../write/wirer.js';

export interface PlannedFileEntry {
  path: string;
  sha256: string;
}

export interface PlannedConflictEntry {
  path: string;
  reason: string;
}

export interface GenerationPlanResult {
  generated: GeneratedFile[];
  create: PlannedFileEntry[];
  update: PlannedFileEntry[];
  unchanged: PlannedFileEntry[];
  delete: PlannedFileEntry[];
  conflicts: PlannedConflictEntry[];
}

export interface PlanGenerationOptions {
  managedDirs?: string[];
}

export async function planGeneration(
  projectRoot: string,
  generatedFiles: GeneratedFile[],
  manifest: SyncManifest,
  options: PlanGenerationOptions = {},
): Promise<GenerationPlanResult> {
  const create: PlannedFileEntry[] = [];
  const update: PlannedFileEntry[] = [];
  const unchanged: PlannedFileEntry[] = [];
  const conflicts: PlannedConflictEntry[] = [];

  const generatedByPath = new Map(generatedFiles.map((file) => [file.path, file] as const));
  const manifestByPath = new Map(manifest.artifacts.map((artifact) => [artifact.path, artifact] as const));

  for (const file of generatedFiles) {
    const absolutePath = join(projectRoot, file.path);
    const generatedHash = contentHash(file.contents);
    const existing = await readIfExists(absolutePath);

    if (existing === undefined) {
      create.push({ path: file.path, sha256: generatedHash });
      continue;
    }

    if (file.ownership === 'region') {
      const mergedContent = previewMergedRegionContent(existing, file);
      const mergedHash = contentHash(mergedContent);
      if (mergedContent === existing) {
        unchanged.push({ path: file.path, sha256: mergedHash });
      } else {
        update.push({ path: file.path, sha256: mergedHash });
      }
      continue;
    }

    const existingHash = contentHash(existing);
    if (existingHash === generatedHash) {
      unchanged.push({ path: file.path, sha256: generatedHash });
      continue;
    }

    const previousArtifact = manifestByPath.get(file.path);
    if (previousArtifact && previousArtifact.sha256 !== existingHash) {
      conflicts.push({
        path: file.path,
        reason: 'Managed file was edited by hand.',
      });
      continue;
    }

    update.push({ path: file.path, sha256: generatedHash });
  }

  const deleteEntries: PlannedFileEntry[] = [];
  for (const artifact of manifest.artifacts) {
    if (!isWithinManagedDirs(artifact.path, options.managedDirs)) {
      continue;
    }
    if (!generatedByPath.has(artifact.path)) {
      deleteEntries.push({ path: artifact.path, sha256: artifact.sha256 });
    }
  }

  return {
    generated: generatedFiles,
    create,
    update,
    unchanged,
    delete: deleteEntries,
    conflicts,
  };
}

function isWithinManagedDirs(path: string, managedDirs: string[] | undefined): boolean {
  if (!managedDirs || managedDirs.length === 0) {
    return true;
  }

  return managedDirs.some((managedDir) => {
    const normalizedDir = managedDir.replace(/\\/g, '/').replace(/\/+$/, '');
    const normalizedPath = path.replace(/\\/g, '/');
    return normalizedPath === normalizedDir || normalizedPath.startsWith(`${normalizedDir}/`);
  });
}

async function readIfExists(filePath: string): Promise<string | undefined> {
  try {
    return await readFile(filePath, 'utf-8');
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
      return undefined;
    }
    throw error;
  }
}
