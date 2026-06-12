import { describe, expect, test } from '@jest/globals';
import { join } from 'path';
import { loadOpenApi } from '../loader/openapi-loader.js';
import { buildEndpoints } from './build-endpoints.js';

describe('build-endpoints', () => {
  test('builds endpoint models from fixture operations', async () => {
    const document = await loadOpenApi(join(process.cwd(), 'src', '__fixtures__', 'orders.yaml'));
    const endpoints = buildEndpoints(document);

    expect(endpoints).toHaveLength(6);
    expect(endpoints.map((endpoint) => endpoint.operationId)).toEqual(
      expect.arrayContaining([
        'getHealth',
        'createOrder',
        'listOrders',
        'getOrder',
        'updateOrder',
        'cancelOrder',
      ]),
    );

    const listOrders = endpoints.find((endpoint) => endpoint.operationId === 'listOrders');
    expect(listOrders?.queryParams.map((param) => param.name)).toEqual(
      expect.arrayContaining(['customerId', 'limit']),
    );

    const getOrder = endpoints.find((endpoint) => endpoint.operationId === 'getOrder');
    expect(getOrder?.pathParams.map((param) => param.name)).toEqual(['orderId']);

    const createOrder = endpoints.find((endpoint) => endpoint.operationId === 'createOrder');
    expect(createOrder?.requestDto).toBe('CreateOrderRequest');

    const updateOrder = endpoints.find((endpoint) => endpoint.operationId === 'updateOrder');
    expect(updateOrder?.requestDto).toBe('UpdateOrderRequest');
  });
});
