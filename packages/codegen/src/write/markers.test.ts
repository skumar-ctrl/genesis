import { describe, expect, test } from '@jest/globals';
import { buildManagedHeader, contentHash, extractManagedHash } from './markers.js';

describe('markers', () => {
  test('builds and extracts managed file hash header', () => {
    const header = buildManagedHeader({
      sourcePointer: '#/paths/~1orders/post',
      content: 'example',
    });
    const hash = extractManagedHash(`${header}\nexample`);

    expect(hash).toBe(contentHash('example'));
  });

  test('normalizes line endings when hashing content', () => {
    expect(contentHash('line1\r\nline2')).toBe(contentHash('line1\nline2'));
  });
});
