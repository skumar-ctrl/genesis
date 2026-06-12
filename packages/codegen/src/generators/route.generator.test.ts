import { describe, expect, test } from '@jest/globals';
import { join } from 'path';
import { buildServiceModel } from '../ir/build.js';
import { loadOpenApi } from '../loader/openapi-loader.js';
import { routeGenerator } from './route.generator.js';

describe('routeGenerator', () => {
  test('emits route file with ExtendedRoute entries and parameter metadata', async () => {
    const document = await loadOpenApi(join(process.cwd(), 'src', '__fixtures__', 'orders.yaml'));
    const model = buildServiceModel(document);

    const files = routeGenerator.generate(model, { projectRoot: '/tmp/project' });
    const routeFile = files.find((file) => file.path === 'src/routes/router.ts');

    expect(routeFile).toBeDefined();
    expect(routeFile!.contents).toContain("import type { ExtendedRoute } from '@its/chassislibs';");
    expect(routeFile!.contents).toContain("import { createOrder } from '../handlers/createOrder.js';");
    expect(routeFile!.contents).toContain(
      "import healthResponseSchema from '../schemas/health-response.json' with { type: 'json' };",
    );
    expect(routeFile!.contents).toContain(
      "import orderSchema from '../schemas/order.json' with { type: 'json' };",
    );
    expect(routeFile!.contents).toContain("path: '/health'");
    expect(routeFile!.contents).toContain('responseSchema: healthResponseSchema');
    expect(routeFile!.contents).toContain("path: '/orders/{orderId}'");
    expect(routeFile!.contents).toContain('pathParams: {');
    expect(routeFile!.contents).toContain('queryParams: {');
    expect(routeFile!.contents).toContain('requestSchema: {}');
    expect(routeFile!.contents).toContain('responseSchema: orderSchema');
  });
});
