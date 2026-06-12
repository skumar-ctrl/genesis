import { existsSync } from 'fs';
import { readFile } from 'fs/promises';
import { createHash } from 'crypto';
import { join } from 'path';
import type { ResolvedRuleConfig, Rule, RuleContext, Violation } from '@genesis/engine';
import { violation } from '../architecture/helpers.js';
import { isSyncEnabled } from './helpers.js';

const RULE_ID = 'SYNC-004';
const MANIFEST_PATH = join('.genesis', 'sync-manifest.json');

interface ManifestArtifact {
  path: string;
  ownership: 'full' | 'region';
  sha256: string;
}

interface SyncManifest {
  artifacts?: ManifestArtifact[];
}

export const SYNC004: Rule = {
  metadata: {
    id: RULE_ID,
    name: 'Managed generated files should not be hand-edited',
    category: 'sync',
    severity: 'warning',
    description: 'Compares manifest hashes against on-disk files for managed artifacts.',
    rationale: 'Protects generated artifacts from drift when manual edits bypass regeneration.',
    autoFixAvailable: false,
    appliesTo: ['service', 'production-service'],
    tags: ['sync', 'manifest', 'drift'],
    standardsSection: 'SYNC Rule 4',
    sinceVersion: '1.0',
  },
  configSchema: { type: 'object', properties: {}, additionalProperties: false },
  defaultConfig: {},

  async validate(context: RuleContext, _config: ResolvedRuleConfig): Promise<Violation[]> {
    if (!isSyncEnabled(context)) {
      return [];
    }

    const manifestPath = join(context.projectRoot, MANIFEST_PATH);
    if (!existsSync(manifestPath)) {
      return [];
    }

    const manifest = await readManifest(manifestPath);
    const driftSeverity = context.genesisConfig.sync?.drift === 'error' ? 'error' : 'warning';
    const violations: Violation[] = [];
    for (const artifact of manifest.artifacts ?? []) {
      if (artifact.ownership !== 'full') {
        continue;
      }
      const absolutePath = join(context.projectRoot, artifact.path);
      if (!existsSync(absolutePath)) {
        violations.push(
          violation(
            RULE_ID,
            driftSeverity,
            absolutePath,
            'Managed artifact is missing from disk.',
            'Run `genesis sync` to restore the generated artifact.',
            { autoFixAvailable: false },
          ),
        );
        continue;
      }
      const contents = await readFile(absolutePath, 'utf-8');
      const hash = contentHash(contents);
      if (hash === artifact.sha256) {
        continue;
      }
      violations.push(
        violation(
          RULE_ID,
          driftSeverity,
          absolutePath,
          'Managed artifact hash drift detected (likely hand-edited).',
          'Run `genesis sync --force` to regenerate this file from docs/openapi.yaml.',
          { autoFixAvailable: false },
        ),
      );
    }

    return violations;
  },

  explain(): string {
    return [
      'SYNC-004 compares manifest hashes to generated files on disk.',
      'When hashes drift, it warns that managed files were likely edited by hand.',
    ].join('\n');
  },
};

async function readManifest(manifestPath: string): Promise<SyncManifest> {
  const contents = await readFile(manifestPath, 'utf-8');
  return JSON.parse(contents) as SyncManifest;
}

function contentHash(content: string): string {
  const normalized = content.replaceAll('\r\n', '\n');
  const hash = createHash('sha256');
  hash.update(normalized);
  return `sha256:${hash.digest('hex')}`;
}
