import { describe, expect, test } from '@jest/globals';
import { join } from 'path';
import { loadOpenApi } from '../loader/openapi-loader.js';
import { buildEntities } from './build-entities.js';

describe('build-entities', () => {
  test('builds entity and dto models from fixture', async () => {
    const document = await loadOpenApi(join(process.cwd(), 'src', '__fixtures__', 'orders.yaml'));
    const built = buildEntities(document);

    expect(built.entities).toHaveLength(1);
    expect(built.entities[0]?.name).toBe('Order');
    expect(built.entities[0]?.keys.partition).toBe('id');
    expect(built.entities[0]?.indexes[0]?.name).toBe('byCustomer');
    expect(built.entities[0]?.fields.some((field) => field.generated === 'ulid')).toBe(true);

    const dtoNames = built.dtos.map((dto) => dto.name);
    expect(dtoNames).toEqual(
      expect.arrayContaining(['OrderItem', 'CreateOrderRequest', 'UpdateOrderRequest', 'OrderPage']),
    );
  });
});
