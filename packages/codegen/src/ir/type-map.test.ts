import { describe, expect, test } from '@jest/globals';
import { mapSchemaType } from './type-map.js';

describe('type-map', () => {
  test('maps ulid strings', () => {
    const mapped = mapSchemaType(
      {
        type: 'string',
        format: 'ulid',
      },
      '#/components/schemas/Order/properties/id',
    );

    expect(mapped.tsType).toBe('string');
    expect(mapped.dynamoAttr).toBe('S');
    expect(mapped.jsonSchema).toEqual(
      expect.objectContaining({
        type: 'string',
        format: 'ulid',
      }),
    );
  });

  test('maps string enums to literal union', () => {
    const mapped = mapSchemaType(
      {
        type: 'string',
        enum: ['PENDING', 'PAID', 'SHIPPED'],
      },
      '#/components/schemas/Order/properties/status',
    );

    expect(mapped.tsType).toBe(`'PENDING' | 'PAID' | 'SHIPPED'`);
    expect(mapped.dynamoAttr).toBe('S');
  });

  test('maps nullable fields to union with null', () => {
    const mapped = mapSchemaType(
      {
        type: 'string',
        nullable: true,
      },
      '#/components/schemas/Order/properties/notes',
    );

    expect(mapped.tsType).toBe('string | null');
  });

  test('rejects uuid format', () => {
    expect(() =>
      mapSchemaType(
        {
          type: 'string',
          format: 'uuid',
        },
        '#/components/schemas/Order/properties/id',
      ),
    ).toThrow('Use format: ulid instead');
  });
});
