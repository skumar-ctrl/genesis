import { describe, expect, test } from '@jest/globals';
import { GeneratorRegistry } from './registry.js';
import type { Generator } from './generator.js';
import { makeEmptyServiceModel } from '../ir/model.js';

describe('registry', () => {
  test('runs generators in registration order', () => {
    const model = makeEmptyServiceModel();
    const registry = new GeneratorRegistry();
    const first: Generator = {
      kind: 'first',
      generate: () => [
        {
          path: 'first.ts',
          contents: 'first',
          ownership: 'full',
          sourcePointer: '#/first',
        },
      ],
    };
    const second: Generator = {
      kind: 'second',
      generate: () => [
        {
          path: 'second.ts',
          contents: 'second',
          ownership: 'full',
          sourcePointer: '#/second',
        },
      ],
    };

    registry.register(first);
    registry.register(second);

    const files = registry.runAll(model, {
      projectRoot: process.cwd(),
    });
    expect(files.map((file) => file.path)).toEqual(['first.ts', 'second.ts']);
  });
});
