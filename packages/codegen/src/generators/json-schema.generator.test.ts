import { describe, expect, test } from '@jest/globals';
import { join } from 'path';
import { loadOpenApi } from '../loader/openapi-loader.js';
import { buildServiceModel } from '../ir/build.js';
import { jsonSchemaGenerator } from './json-schema.generator.js';

describe('jsonSchemaGenerator', () => {
  test('emits entity JSON schema with required fields and ULID pattern', async () => {
    const document = await loadOpenApi(join(process.cwd(), 'src', '__fixtures__', 'orders.yaml'));
    const model = buildServiceModel(document);

    const files = jsonSchemaGenerator.generate(model, { projectRoot: '/tmp/project' });
    const orderSchemaFile = files.find((file) => file.path === 'src/schemas/order.json');

    expect(orderSchemaFile).toBeDefined();
    const parsed = JSON.parse(orderSchemaFile!.contents) as {
      required: string[];
      additionalProperties: boolean;
      properties: Record<string, { pattern?: string }>;
    };
    expect(parsed.required).toEqual(
      expect.arrayContaining(['id', 'customerId', 'status', 'total', 'currency', 'createdAt', 'updatedAt']),
    );
    expect(parsed.additionalProperties).toBe(false);
    expect(parsed.properties.id?.pattern).toBe('^[0-9A-HJKMNP-TV-Z]{26}$');
  });
});
