import { describe, expect, test } from '@jest/globals';
import { join } from 'path';
import { buildServiceModel } from '../ir/build.js';
import { loadOpenApi } from '../loader/openapi-loader.js';
import { handlerGenerator } from './handler.generator.js';

describe('handlerGenerator', () => {
  test('emits handlers that invoke generated service layer for entity operations', async () => {
    const document = await loadOpenApi(join(process.cwd(), 'src', '__fixtures__', 'orders.yaml'));
    const model = buildServiceModel(document);

    const files = handlerGenerator.generate(model, { projectRoot: '/tmp/project' });
    const createHandler = files.find((file) => file.path === 'src/handlers/createOrder.ts');

    expect(createHandler).toBeDefined();
    expect(createHandler!.contents).toContain("import { OrderService } from '../services/order.service.js';");
    expect(createHandler!.contents).toContain(
      "import { OrderRepository } from '../repositories/order.repository.js';",
    );
    expect(createHandler!.contents).toContain('extractRequest(event)');
    expect(createHandler!.contents).toContain('mapHandlerError(error)');
    expect(createHandler!.contents).toContain('statusCode: 201');
    expect(createHandler!.contents).toContain('await invokeService(request as CreateOrderRequest)');
  });

  test('emits health handler with fixed status payload', async () => {
    const document = await loadOpenApi(join(process.cwd(), 'src', '__fixtures__', 'orders.yaml'));
    const model = buildServiceModel(document);

    const files = handlerGenerator.generate(model, { projectRoot: '/tmp/project' });
    const healthHandler = files.find((file) => file.path === 'src/handlers/getHealth.ts');

    expect(healthHandler).toBeDefined();
    expect(healthHandler!.contents).toContain('Returns 200 OK when the service is healthy.');
    expect(healthHandler!.contents).toContain("JSON.stringify({ status: 'ok' })");
    expect(healthHandler!.contents).not.toContain('NotImplemented');
  });
});
