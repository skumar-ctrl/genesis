import { rm } from 'fs/promises';
import { join } from 'path';
import { writeFileForce } from '@genesis/engine';
import type { GeneratedFile } from '../generators/generator.js';
import type { GenerationPlanResult } from '../plan/planner.js';
import { mergeRegions } from './wirer.js';

export interface WritePlanOptions {
  force: boolean;
}

export interface WritePlanReport {
  wrote: string[];
  conflicts: string[];
}

export async function writePlannedFiles(
  projectRoot: string,
  plan: GenerationPlanResult,
  options: WritePlanOptions,
): Promise<WritePlanReport> {
  const wrote: string[] = [];
  const conflicts = plan.conflicts.map((entry) => entry.path);
  const generatedByPath = new Map(plan.generated.map((file) => [file.path, file] as const));

  for (const entry of plan.create) {
    await writeEntry(projectRoot, generatedByPath, entry.path);
    wrote.push(entry.path);
  }

  for (const entry of plan.update) {
    await writeEntry(projectRoot, generatedByPath, entry.path);
    wrote.push(entry.path);
  }

  if (options.force) {
    for (const conflictPath of conflicts) {
      await writeEntry(projectRoot, generatedByPath, conflictPath);
      wrote.push(conflictPath);
    }
  }

  for (const entry of plan.delete) {
    await rm(join(projectRoot, entry.path), { force: true });
  }

  return { wrote, conflicts };
}

async function writeEntry(
  projectRoot: string,
  generatedByPath: Map<string, GeneratedFile>,
  relativePath: string,
): Promise<void> {
  const generatedFile = generatedByPath.get(relativePath);
  if (!generatedFile) {
    return;
  }
  if (generatedFile.ownership === 'region') {
    await mergeRegions(projectRoot, [generatedFile]);
    return;
  }
  await writeFileForce(join(projectRoot, generatedFile.path), generatedFile.contents, 'utf-8');
}
