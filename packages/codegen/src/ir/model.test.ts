import { describe, expect, test } from '@jest/globals';
import { makeEmptyServiceModel, type ServiceModel } from './model.js';

describe('model', () => {
  test('makeEmptyServiceModel is serializable and strongly typed', () => {
    const model: ServiceModel = makeEmptyServiceModel();
    model.service.name = 'orders-service';
    model.service.persistence = 'dynamodb';

    const serialized = JSON.stringify(model);
    expect(serialized).toContain('orders-service');
  });
});
