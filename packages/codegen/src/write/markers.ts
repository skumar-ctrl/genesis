import { createHash } from 'crypto';

const MANAGED_HASH_PATTERN = /genesis:managed\s+(sha256:[a-f0-9]+)/;

export function contentHash(content: string): string {
  const normalized = content.replaceAll('\r\n', '\n');
  const hash = createHash('sha256');
  hash.update(normalized);
  return `sha256:${hash.digest('hex')}`;
}

export function buildManagedHeader(input: { sourcePointer: string; content: string }): string {
  const hash = contentHash(input.content);
  return [
    '// ╭──────────────────────────────────────────────────────────────╮',
    '// │ GENESIS-MANAGED — DO NOT EDIT BY HAND                         │',
    `// │ Source : ${input.sourcePointer}`,
    '// │ Regen  : genesis sync',
    `// │ Hash   : genesis:managed ${hash}`,
    '// ╰──────────────────────────────────────────────────────────────╯',
  ].join('\n');
}

export function extractManagedHash(content: string): string | undefined {
  const match = MANAGED_HASH_PATTERN.exec(content);
  return match?.[1];
}
