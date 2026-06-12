import { describe, expect, test } from '@jest/globals';
import { join } from 'path';
import { buildServiceModel } from '../ir/build.js';
import { loadOpenApi } from '../loader/openapi-loader.js';
import { entityModelGenerator } from './entity-model.generator.js';

describe('entityModelGenerator', () => {
  test('emits entity model interface with mapped field types', async () => {
    const document = await loadOpenApi(join(process.cwd(), 'src', '__fixtures__', 'orders.yaml'));
    const model = buildServiceModel(document);

    const files = entityModelGenerator.generate(model, { projectRoot: '/tmp/project' });
    const orderModelFile = files.find((file) => file.path === 'src/models/order.model.ts');

    expect(orderModelFile).toBeDefined();
    expect(orderModelFile!.contents).toContain('export interface Order {');
    expect(orderModelFile!.contents).toContain('id: string;');
    expect(orderModelFile!.contents).toContain("status: 'PENDING' | 'PAID' | 'SHIPPED' | 'CANCELLED';");
    expect(orderModelFile!.contents).toContain('notes?: string | null;');
  });
});
