import { describe, expect, test } from '@jest/globals';
import { join } from 'path';
import { loadOpenApi } from '../loader/openapi-loader.js';
import type { OpenApiDocument } from '../loader/openapi-document.js';
import { buildServiceModel } from './build.js';
import { validateServiceModel } from './validate.js';

describe('validate', () => {
  test('returns no errors for fixture model', async () => {
    const document = await loadOpenApi(join(process.cwd(), 'src', '__fixtures__', 'orders.yaml'));
    const model = buildServiceModel(document);
    const diagnostics = validateServiceModel(model);

    expect(diagnostics.filter((diagnostic) => diagnostic.severity === 'error')).toHaveLength(0);
  });

  test('reports duplicate operation ids', async () => {
    const document = await loadOpenApi(join(process.cwd(), 'src', '__fixtures__', 'orders.yaml'));
    const mutable = structuredClone(document) as OpenApiDocument;
    const ordersPath = mutable.paths['/orders'] as { post?: Record<string, unknown>; get?: Record<string, unknown> };
    if (ordersPath.post && ordersPath.get) {
      ordersPath.get.operationId = ordersPath.post.operationId;
    }

    const model = buildServiceModel(mutable);
    const diagnostics = validateServiceModel(model);

    expect(diagnostics.some((diagnostic) => diagnostic.message.includes('Duplicate operationId'))).toBe(
      true,
    );
  });

  test('reports missing timestamp fields for entities', async () => {
    const document = await loadOpenApi(join(process.cwd(), 'src', '__fixtures__', 'orders.yaml'));
    const mutable = structuredClone(document) as OpenApiDocument;
    const orderSchema = mutable.components?.schemas?.Order as { required?: string[] } | undefined;
    if (orderSchema?.required) {
      orderSchema.required = orderSchema.required.filter(
        (field) => field !== 'createdAt' && field !== 'updatedAt',
      );
    }

    const model = buildServiceModel(mutable);
    const diagnostics = validateServiceModel(model);

    expect(
      diagnostics.some((diagnostic) => diagnostic.message.includes('must include createdAt and updatedAt')),
    ).toBe(true);
  });
});
