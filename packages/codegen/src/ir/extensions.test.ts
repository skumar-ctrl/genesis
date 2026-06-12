import { describe, expect, test } from '@jest/globals';
import { join } from 'path';
import { loadOpenApi } from '../loader/openapi-loader.js';
import {
  collectUnknownItsExtensions,
  readEntityExtensions,
  readOperationExtensions,
  readServiceExtensions,
} from './extensions.js';

describe('extensions', () => {
  test('reads service extensions from fixture', async () => {
    const doc = await loadOpenApi(join(process.cwd(), 'src', '__fixtures__', 'orders.yaml'));
    const service = readServiceExtensions(doc);

    expect(service.name).toBe('orders-service');
    expect(service.persistence).toBe('dynamodb');
    expect(service.generateSdk).toBe(true);
  });

  test('reads entity extensions with defaults', async () => {
    const doc = await loadOpenApi(join(process.cwd(), 'src', '__fixtures__', 'orders.yaml'));
    const order = doc.components?.schemas?.Order as Record<string, unknown>;
    const entity = readEntityExtensions(order);

    expect(entity.isEntity).toBe(true);
    expect(entity.table).toBe('Orders');
    expect(entity.keys?.partition).toBe('id');
    expect(entity.indexes).toHaveLength(1);
    expect(entity.ttlField).toBe('expiresAt');
  });

  test('reads operation extensions with defaults', async () => {
    const doc = await loadOpenApi(join(process.cwd(), 'src', '__fixtures__', 'orders.yaml'));
    const createOrder = (doc.paths?.['/orders'] as { post?: Record<string, unknown> }).post;
    const operation = readOperationExtensions(createOrder ?? {});

    expect(operation.auth).toBe('jwt');
    expect(operation.entity).toBe('Order');
    expect(operation.operation).toBe('create');
    expect(operation.idempotent).toBe(true);
  });

  test('collects unknown extension keys', () => {
    const unknown = collectUnknownItsExtensions(
      {
        'x-its-entity': true,
        'x-its-typo': 'value',
        'x-its-other': 'value',
      },
      ['x-its-entity'],
    );

    expect(unknown).toEqual(['x-its-other', 'x-its-typo']);
  });
});
