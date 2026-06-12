import { describe, expect, test } from '@jest/globals';
import { join } from 'path';
import { loadOpenApi } from '../loader/openapi-loader.js';
import { buildServiceModel } from '../ir/build.js';
import { samTemplateGenerator } from './sam-template.generator.js';

const FIXTURES = join(process.cwd(), 'src', '__fixtures__');

describe('samTemplateGenerator', () => {
  test('emits a single template.yaml region file', async () => {
    const document = await loadOpenApi(join(FIXTURES, 'orders.yaml'));
    const model = buildServiceModel(document);

    const files = samTemplateGenerator.generate(model, { projectRoot: '/tmp/project' });

    expect(files).toHaveLength(1);
    expect(files[0]?.path).toBe('template.yaml');
    expect(files[0]?.ownership).toBe('region');
  });

  test('projects every endpoint into an API Gateway event', async () => {
    const document = await loadOpenApi(join(FIXTURES, 'orders.yaml'));
    const model = buildServiceModel(document);

    const contents = samTemplateGenerator.generate(model, { projectRoot: '/tmp/project' })[0]!.contents;

    expect(contents).toContain('# genesis:api-events:start');
    expect(contents).toContain('GetHealth:');
    expect(contents).toContain('Path: /health');
    expect(contents).toContain('CreateOrder:');
    expect(contents).toContain('Path: /orders');
    expect(contents).toContain('GetOrder:');
    expect(contents).toContain('Path: /orders/{orderId}');
  });

  test('derives ApiKeyRequired from x-its-auth (none -> false, else true)', async () => {
    const document = await loadOpenApi(join(FIXTURES, 'orders.yaml'));
    const model = buildServiceModel(document);

    const contents = samTemplateGenerator.generate(model, { projectRoot: '/tmp/project' })[0]!.contents;
    const healthEvent = sliceEvent(contents, 'GetHealth:');
    const createEvent = sliceEvent(contents, 'CreateOrder:');

    expect(healthEvent).toContain('ApiKeyRequired: false');
    expect(createEvent).toContain('ApiKeyRequired: true');
  });

  test('emits DynamoDB regions only when entities are declared', async () => {
    const ordersModel = buildServiceModel(await loadOpenApi(join(FIXTURES, 'orders.yaml')));
    const healthModel = buildServiceModel(await loadOpenApi(join(FIXTURES, 'health-only.yaml')));

    const ordersContents = samTemplateGenerator.generate(ordersModel, { projectRoot: '/tmp/project' })[0]!.contents;
    const healthContents = samTemplateGenerator.generate(healthModel, { projectRoot: '/tmp/project' })[0]!.contents;

    expect(ordersContents).toContain('# genesis:dynamodb-resources:start');
    expect(ordersContents).toContain('OrdersTable:');
    expect(ordersContents).toContain('ORDERS_TABLE_NAME: !Ref OrdersTable');

    expect(healthContents).toContain('# genesis:api-events:start');
    expect(healthContents).toContain('GetWarmup:');
    expect(healthContents).not.toContain('# genesis:dynamodb-resources:start');
  });
});

/** Returns the slice of the template starting at an event key, for per-event assertions. */
function sliceEvent(contents: string, eventKey: string): string {
  const start = contents.indexOf(eventKey);
  return start === -1 ? '' : contents.slice(start, start + 160);
}
