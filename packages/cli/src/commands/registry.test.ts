import { describe, test, expect, beforeEach, afterEach } from '@jest/globals';
import { mkdtempSync, rmSync, readFileSync, writeFileSync, existsSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import {
  buildAzureRegistryUrl,
  buildRegistryCommand,
  DEFAULT_ITS_REGISTRY_URL,
  inspectFile,
  removeAuthLines,
  writeAuthLines,
} from './registry.js';

describe('buildRegistryCommand', () => {
  test('registers status, login, and logout subcommands', () => {
    const cmd = buildRegistryCommand();
    const names = cmd.commands.map((c) => c.name());
    expect(names).toContain('status');
    expect(names).toContain('login');
    expect(names).toContain('logout');
  });
});

describe('DEFAULT_ITS_REGISTRY_URL', () => {
  test('points at the canonical ITS Azure Artifacts feed', () => {
    expect(DEFAULT_ITS_REGISTRY_URL).toBe(
      'https://pkgs.dev.azure.com/ITS-Enterprise/ITSDev/_packaging/ITS.Chassislibs/npm/registry/',
    );
  });
});

describe('buildAzureRegistryUrl', () => {
  test('builds an org-scoped feed URL when no project is given', () => {
    expect(buildAzureRegistryUrl('my-org', 'my-feed')).toBe(
      'https://pkgs.dev.azure.com/my-org/_packaging/my-feed/npm/registry/',
    );
  });

  test('builds a project-scoped feed URL when project is given', () => {
    expect(buildAzureRegistryUrl('my-org', 'my-feed', 'my-project')).toBe(
      'https://pkgs.dev.azure.com/my-org/my-project/_packaging/my-feed/npm/registry/',
    );
  });
});

describe('inspectFile', () => {
  let dir: string;

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'genesis-registry-test-'));
  });

  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  test('returns absent flags when file does not exist', () => {
    const result = inspectFile(join(dir, 'missing-.npmrc'), DEFAULT_ITS_REGISTRY_URL);
    expect(result.fileExists).toBe(false);
    expect(result.registryUrl).toBeUndefined();
    expect(result.hasToken).toBe(false);
  });

  test('detects auth token in user-style ~/.npmrc', () => {
    const path = join(dir, '.npmrc');
    writeFileSync(
      path,
      [
        '//pkgs.dev.azure.com/ITS-Enterprise/ITSDev/_packaging/ITS.Chassislibs/npm/registry/:_authToken=Zm9v',
        '//pkgs.dev.azure.com/ITS-Enterprise/ITSDev/_packaging/ITS.Chassislibs/npm/:_authToken=Zm9v',
      ].join('\n'),
    );
    const result = inspectFile(path, DEFAULT_ITS_REGISTRY_URL);
    expect(result.fileExists).toBe(true);
    expect(result.hasToken).toBe(true);
    expect(result.registryUrl).toBeUndefined();
  });

  test('detects committed project-style .npmrc with registry= pointer', () => {
    const path = join(dir, '.npmrc');
    writeFileSync(
      path,
      [
        '; some comment',
        `registry=${DEFAULT_ITS_REGISTRY_URL}`,
        'always-auth=true',
      ].join('\n'),
    );
    const result = inspectFile(path, DEFAULT_ITS_REGISTRY_URL);
    expect(result.fileExists).toBe(true);
    expect(result.registryUrl).toBe(DEFAULT_ITS_REGISTRY_URL);
    expect(result.hasToken).toBe(false);
  });

  test('ignores comments and unrelated entries', () => {
    const path = join(dir, '.npmrc');
    writeFileSync(
      path,
      [
        '; comment',
        '# another comment',
        'save-exact=true',
        'registry=https://registry.npmjs.org/',
      ].join('\n'),
    );
    const result = inspectFile(path, DEFAULT_ITS_REGISTRY_URL);
    expect(result.hasToken).toBe(false);
    expect(result.registryUrl).toBeUndefined();
  });
});

describe('writeAuthLines + removeAuthLines', () => {
  let dir: string;

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'genesis-registry-write-test-'));
  });

  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  test('writes both URL-variant auth lines to a fresh file', () => {
    const path = join(dir, '.npmrc');
    writeAuthLines({
      target: { path, scope: 'user' },
      registryUrl: DEFAULT_ITS_REGISTRY_URL,
      token: 'rawpat',
    });
    const content = readFileSync(path, 'utf-8');
    expect(content).toContain(
      '//pkgs.dev.azure.com/ITS-Enterprise/ITSDev/_packaging/ITS.Chassislibs/npm/registry/:_authToken=',
    );
    expect(content).toContain(
      '//pkgs.dev.azure.com/ITS-Enterprise/ITSDev/_packaging/ITS.Chassislibs/npm/:_authToken=',
    );
  });

  test('encodes a raw PAT but leaves an already-base64 token alone', () => {
    const path = join(dir, '.npmrc');
    writeAuthLines({
      target: { path, scope: 'user' },
      registryUrl: DEFAULT_ITS_REGISTRY_URL,
      token: 'short-raw',
    });
    const encoded = Buffer.from('short-raw', 'utf-8').toString('base64');
    expect(readFileSync(path, 'utf-8')).toContain(`:_authToken=${encoded}`);

    const longBase64 = 'A'.repeat(64);
    writeAuthLines({
      target: { path, scope: 'user' },
      registryUrl: DEFAULT_ITS_REGISTRY_URL,
      token: longBase64,
    });
    expect(readFileSync(path, 'utf-8')).toContain(`:_authToken=${longBase64}`);
  });

  test('replaces stale lines on re-login (no duplicates)', () => {
    const path = join(dir, '.npmrc');
    writeAuthLines({
      target: { path, scope: 'user' },
      registryUrl: DEFAULT_ITS_REGISTRY_URL,
      token: 'tokenA',
    });
    writeAuthLines({
      target: { path, scope: 'user' },
      registryUrl: DEFAULT_ITS_REGISTRY_URL,
      token: 'tokenB',
    });
    const content = readFileSync(path, 'utf-8');
    const authLines = content
      .split(/\r?\n/)
      .filter((l) => l.includes(':_authToken='));
    expect(authLines).toHaveLength(2);
    expect(authLines.every((l) => l.includes(Buffer.from('tokenB', 'utf-8').toString('base64'))))
      .toBe(true);
  });

  test('preserves unrelated entries when writing', () => {
    const path = join(dir, '.npmrc');
    writeFileSync(
      path,
      ['save-exact=true', 'registry=https://registry.npmjs.org/', '@other:registry=https://example.com/'].join(
        '\n',
      ),
    );
    writeAuthLines({
      target: { path, scope: 'user' },
      registryUrl: DEFAULT_ITS_REGISTRY_URL,
      token: 'rawpat',
    });
    const content = readFileSync(path, 'utf-8');
    expect(content).toContain('save-exact=true');
    expect(content).toContain('registry=https://registry.npmjs.org/');
    expect(content).toContain('@other:registry=https://example.com/');
  });

  test('logout removes all matching auth lines and reports count', () => {
    const path = join(dir, '.npmrc');
    writeAuthLines({
      target: { path, scope: 'user' },
      registryUrl: DEFAULT_ITS_REGISTRY_URL,
      token: 'rawpat',
    });
    const removed = removeAuthLines(path, DEFAULT_ITS_REGISTRY_URL);
    expect(removed).toBeGreaterThan(0);
    expect(readFileSync(path, 'utf-8')).not.toContain('_authToken=');
  });

  test('logout on missing file is a no-op', () => {
    const path = join(dir, 'nope.npmrc');
    expect(existsSync(path)).toBe(false);
    expect(removeAuthLines(path, DEFAULT_ITS_REGISTRY_URL)).toBe(0);
  });
});
