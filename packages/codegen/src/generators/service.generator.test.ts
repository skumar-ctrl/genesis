import { describe, expect, test } from '@jest/globals';
import { join } from 'path';
import { buildServiceModel } from '../ir/build.js';
import { makeEmptyServiceModel, type EndpointModel } from '../ir/model.js';
import { loadOpenApi } from '../loader/openapi-loader.js';
import { serviceGenerator } from './service.generator.js';

describe('serviceGenerator', () => {
  test('emits service port and repository-backed CRUD methods', async () => {
    const document = await loadOpenApi(join(process.cwd(), 'src', '__fixtures__', 'orders.yaml'));
    const model = buildServiceModel(document);

    const files = serviceGenerator.generate(model, { projectRoot: '/tmp/project' });
    const serviceFile = files.find((file) => file.path === 'src/services/order.service.ts');

    expect(serviceFile).toBeDefined();
    expect(serviceFile!.contents).toContain('export interface OrderServicePort');
    expect(serviceFile!.contents).toContain('implements OrderServicePort');
    expect(serviceFile!.contents).toContain('/** Orchestrates Order use-cases using the generated repository port. */');
    expect(serviceFile!.contents).toContain('await this.repository.create');
    expect(serviceFile!.contents).toContain('await this.repository.getById');
    expect(serviceFile!.contents).toContain('await this.repository.update');
    expect(serviceFile!.contents).toContain('await this.repository.delete');
    expect(serviceFile!.contents).toContain('await this.repository.queryByCustomer');
  });

  test('emits NotImplemented stub for custom operations', () => {
    const model = makeEmptyServiceModel();
    model.service.name = 'orders-service';
    model.entities = [
      {
        name: 'Order',
        table: {
          logicalName: 'Orders',
          physicalNameEnvVar: 'ORDERS_TABLE_NAME',
          keyPrefix: 'ORDER#',
        },
        keys: {
          partition: 'id',
        },
        indexes: [],
        fields: [],
        jsonPointer: '#/components/schemas/Order',
      },
    ];
    model.endpoints = [
      endpoint({
        operationId: 'customOrderAction',
        entity: 'Order',
        operation: 'custom',
      }),
    ];

    const files = serviceGenerator.generate(model, { projectRoot: '/tmp/project' });
    const serviceFile = files.find((file) => file.path === 'src/services/order.service.ts');
    expect(serviceFile).toBeDefined();
    expect(serviceFile!.contents).toContain("throw new Error('NotImplemented: customOrderAction')");
  });
});

function endpoint(overrides: Partial<EndpointModel>): EndpointModel {
  return {
    operationId: overrides.operationId ?? 'operation',
    method: overrides.method ?? 'POST',
    path: overrides.path ?? '/orders',
    summary: '',
    tags: [],
    auth: 'none',
    entity: overrides.entity,
    operation: overrides.operation ?? 'custom',
    idempotent: false,
    pathParams: [],
    queryParams: [],
    requestDto: 'CustomRequest',
    responses: [{ statusCode: '200', dtoName: 'Order' }],
    jsonPointer: '#/paths/~1orders/post',
    description: undefined,
  };
}
