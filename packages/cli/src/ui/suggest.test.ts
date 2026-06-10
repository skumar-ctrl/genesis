import { describe, expect, test } from '@jest/globals';
import { levenshteinDistance, suggestClosest } from './suggest.js';

describe('suggest', () => {
  test('levenshteinDistance returns zero for equal strings', () => {
    expect(levenshteinDistance('ARCH-001', 'ARCH-001')).toBe(0);
  });

  test('suggestClosest finds nearest candidate under threshold', () => {
    const suggestion = suggestClosest('ARC-001', ['ARCH-001', 'TEST-001']);
    expect(suggestion).toBe('ARCH-001');
  });
});
