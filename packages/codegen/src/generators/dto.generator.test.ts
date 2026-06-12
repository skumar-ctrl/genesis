import { describe, expect, test } from '@jest/globals';
import { join } from 'path';
import { loadOpenApi } from '../loader/openapi-loader.js';
import { buildServiceModel } from '../ir/build.js';
import { dtoGenerator } from './dto.generator.js';

describe('dtoGenerator', () => {
  test('emits per-operation DTO files with request and response aliases', async () => {
    const document = await loadOpenApi(join(process.cwd(), 'src', '__fixtures__', 'orders.yaml'));
    const model = buildServiceModel(document);

    const files = dtoGenerator.generate(model, { projectRoot: '/tmp/project' });
    const createOrderFile = files.find((file) => file.path === 'src/dtos/create-order.dto.ts');
    const getOrderFile = files.find((file) => file.path === 'src/dtos/get-order.dto.ts');
    const getHealthFile = files.find((file) => file.path === 'src/dtos/get-health.dto.ts');

    expect(createOrderFile).toBeDefined();
    expect(createOrderFile!.contents).toContain('export type CreateOrderRequest = Omit<Order,');
    expect(createOrderFile!.contents).toContain('export type CreateOrderResponse = Order;');
    expect(getOrderFile).toBeDefined();
    expect(getOrderFile!.contents).toContain('export type GetOrderRequest = { orderId: string };');
    expect(getOrderFile!.contents).toContain('export type GetOrderResponse = Order;');
    expect(getHealthFile).toBeDefined();
    expect(getHealthFile!.contents).toContain('export type HealthResponse = Record<string, unknown>;');
    expect(getHealthFile!.contents).toContain('export type GetHealthRequest = void;');
    expect(getHealthFile!.contents).toContain('export type GetHealthResponse = HealthResponse;');
  });
});
