import { describe, expect, test } from '@jest/globals';
import { sdkGenerator } from './sdk.generator.js';
import { makeEmptyServiceModel, type EndpointModel } from '../ir/model.js';

describe('sdkGenerator', () => {
  test('emits typed sdk artifacts with one client method per operation', () => {
    const model = makeEmptyServiceModel();
    model.service.name = 'orders-service';
    model.endpoints = [
      endpoint({
        operationId: 'createOrder',
        method: 'POST',
        path: '/v1/order',
        auth: 'jwt',
        requestDto: 'CreateOrderRequest',
        responses: [{ statusCode: '201', dtoName: 'Order' }],
      }),
      endpoint({
        operationId: 'getOrder',
        method: 'GET',
        path: '/v1/order/{orderId}',
        auth: 'jwt',
        pathParams: [
          {
            name: 'orderId',
            required: true,
            tsType: 'string',
            jsonSchema: {},
            location: 'path',
          },
        ],
        responses: [{ statusCode: '200', dtoName: 'Order' }],
      }),
    ];

    const files = sdkGenerator.generate(model, { projectRoot: '/tmp/project' });

    const clientFile = files.find((file) => file.path === 'sdk/src/client.ts');
    const generatedTypesFile = files.find((file) => file.path === 'sdk/src/generated.d.ts');
    const packageJsonFile = files.find((file) => file.path === 'sdk/package.json');

    expect(clientFile).toBeDefined();
    expect(clientFile!.contents).toContain('public async createOrder(input: CreateOrderRequest)');
    expect(clientFile!.contents).toContain('public async getOrder(input: GetOrderRequest): Promise<GetOrderResponse>');
    expect(clientFile!.contents).toContain("this.interpolatePath('/v1/order/{orderId}', input.path)");
    expect(clientFile!.contents).toContain('authToken?: AuthTokenResolver;');
    expect(clientFile!.contents).toContain('const headers = await this.buildHeaders(true, true);');
    expect(generatedTypesFile).toBeDefined();
    expect(generatedTypesFile!.contents).toContain(
      'export type CreateOrderRequest = { body: SdkCreateOrderRequest };',
    );
    expect(generatedTypesFile!.contents).toContain(
      'export type GetOrderRequest = { path: { orderId: string } };',
    );
    expect(generatedTypesFile!.contents).toContain('export type CreateOrderResponse = SdkOrder;');
    expect(packageJsonFile).toBeDefined();
    expect(packageJsonFile!.contents).toContain('@its/orders-service-sdk');
  });
});

function endpoint(overrides: Partial<EndpointModel>): EndpointModel {
  return {
    operationId: overrides.operationId ?? 'operation',
    method: overrides.method ?? 'GET',
    path: overrides.path ?? '/health',
    summary: overrides.summary ?? '',
    tags: overrides.tags ?? [],
    auth: overrides.auth ?? 'none',
    operation: overrides.operation ?? 'custom',
    idempotent: overrides.idempotent ?? false,
    pathParams: overrides.pathParams ?? [],
    queryParams: overrides.queryParams ?? [],
    responses: overrides.responses ?? [],
    jsonPointer: overrides.jsonPointer ?? '#/paths/~1health/get',
    requestDto: overrides.requestDto,
    description: overrides.description,
    entity: overrides.entity,
  };
}
