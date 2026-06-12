import { ensureGenesisGitignore, type SyncConfig } from '@genesis/engine';
import { join } from 'path';
import { buildServiceModel } from './ir/build.js';
import type { Diagnostic } from './ir/model.js';
import { validateServiceModel } from './ir/validate.js';
import { createDefaultGenerators } from './generators/default-generators.js';
import { GeneratorRegistry } from './generators/registry.js';
import { loadOpenApi } from './loader/openapi-loader.js';
import { readManifest, writeManifest } from './plan/manifest.js';
import { planGeneration } from './plan/planner.js';
import { contentHash } from './write/markers.js';
import { ensureGeneratedProjectDependencies } from './write/deps.js';
import { writePlannedFiles } from './write/writer.js';

export interface GenerationPlan {
  create: string[];
  update: string[];
  delete: string[];
  unchanged: string[];
  conflicts: string[];
}

export interface SyncOptions {
  projectRoot: string;
  openApiPath?: string;
  mode: 'apply' | 'check' | 'dry-run';
  emitSdk?: boolean;
  config: SyncConfig;
  force?: boolean;
}

export interface SyncReport {
  plan: GenerationPlan;
  diagnostics: Diagnostic[];
  wrote: string[];
  inSync: boolean;
  durationMs: number;
}

export async function sync(options: SyncOptions): Promise<SyncReport> {
  const startedAt = Date.now();
  if (!options.config.enabled) {
    return {
      plan: { create: [], update: [], delete: [], unchanged: [], conflicts: [] },
      diagnostics: [],
      wrote: [],
      inSync: true,
      durationMs: Date.now() - startedAt,
    };
  }

  const openApiPath = options.openApiPath ?? join(options.projectRoot, 'docs', 'openapi.yaml');
  const document = await loadOpenApi(openApiPath);
  const model = buildServiceModel(document);
  const diagnostics = validateServiceModel(model);

  const registry = new GeneratorRegistry();
  const includeSdk = options.emitSdk === true || options.config.generateSdk === true;
  registry.registerMany(createDefaultGenerators({ includeSdk }));
  const generatedFiles = registry.runAll(model, { projectRoot: options.projectRoot });
  const manifest = await readManifest(options.projectRoot);
  const planned = await planGeneration(options.projectRoot, generatedFiles, manifest, {
    managedDirs: options.config.managedDirs,
  });
  const hasErrors = diagnostics.some((diagnostic) => diagnostic.severity === 'error');

  let wrote: string[] = [];
  if (options.mode === 'apply' && !hasErrors) {
    const writeReport = await writePlannedFiles(options.projectRoot, planned, {
      force: options.force === true,
    });
    wrote = writeReport.wrote;
    await ensureGeneratedProjectDependencies(options.projectRoot);
    await ensureGenesisGitignore(options.projectRoot);

    await writeManifest(options.projectRoot, {
      version: 1,
      openApiHash: model.sourceHash,
      generatedAt: new Date().toISOString(),
      artifacts: generatedFiles.map((file) => ({
        path: file.path,
        kind: inferArtifactKind(file.path),
        ownership: file.ownership,
        sha256: contentHash(file.contents),
        source: file.sourcePointer,
      })),
    });
  }

  const plan: GenerationPlan = {
    create: planned.create.map((entry) => entry.path),
    update: planned.update.map((entry) => entry.path),
    delete: planned.delete.map((entry) => entry.path),
    unchanged: planned.unchanged.map((entry) => entry.path),
    conflicts: planned.conflicts.map((entry) => entry.path),
  };

  const hasDrift =
    plan.create.length > 0 ||
    plan.update.length > 0 ||
    plan.delete.length > 0 ||
    plan.conflicts.length > 0;

  return {
    plan,
    diagnostics,
    wrote,
    inSync: !hasErrors && !hasDrift,
    durationMs: Date.now() - startedAt,
  };
}

function inferArtifactKind(path: string): string {
  if (path.includes('/models/')) return 'entity-model';
  if (path.includes('/dtos/')) return 'dto';
  if (path.includes('/services/')) return 'service';
  if (path.includes('/handlers/')) return 'handler';
  if (path.includes('/routes/')) return 'route';
  return 'generated';
}
