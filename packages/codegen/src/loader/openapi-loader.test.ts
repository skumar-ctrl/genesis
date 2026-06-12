import { describe, expect, test } from '@jest/globals';
import { join } from 'path';
import { mkdtemp, rm, writeFile } from 'fs/promises';
import { tmpdir } from 'os';
import { loadOpenApi } from './openapi-loader.js';

describe('openapi-loader', () => {
  test('loads fixture and resolves internal refs', async () => {
    const fixturePath = join(process.cwd(), 'src', '__fixtures__', 'orders.yaml');

    const document = await loadOpenApi(fixturePath);
    const orderSchema = document.components?.schemas?.Order as
      | { properties?: Record<string, unknown> }
      | undefined;
    const items = orderSchema?.properties?.items as { items?: unknown } | undefined;
    const createOrderRequestSchema = (
      document.paths['/orders'] as {
        post?: {
          requestBody?: {
            content?: Record<string, { schema?: unknown }>;
          };
        };
      }
    ).post?.requestBody?.content?.['application/json']?.schema as Record<string, unknown> | undefined;

    expect(document.openapi).toBe('3.1.0');
    expect(items?.items).toEqual(
      expect.objectContaining({
        type: 'object',
        properties: expect.any(Object),
      }),
    );
    expect(createOrderRequestSchema?.['x-genesis-original-ref']).toBe(
      '#/components/schemas/CreateOrderRequest',
    );
  });

  test('rejects external refs', async () => {
    const tempDir = await mkdtemp(join(tmpdir(), 'codegen-openapi-'));
    const openApiPath = join(tempDir, 'openapi.yaml');
    try {
      await writeFile(
        openApiPath,
        `openapi: 3.1.0
info:
  title: Test
  version: '1.0.0'
paths:
  /health:
    get:
      operationId: getHealth
      summary: health
      responses:
        '200':
          description: ok
components:
  schemas:
    Health:
      $ref: 'https://example.com/health.yaml#/components/schemas/Health'
`,
        'utf-8',
      );

      await expect(loadOpenApi(openApiPath)).rejects.toThrow('External $ref');
    } finally {
      await rm(tempDir, { recursive: true, force: true });
    }
  });

  test('rejects invalid OpenAPI structure', async () => {
    const tempDir = await mkdtemp(join(tmpdir(), 'codegen-openapi-'));
    const openApiPath = join(tempDir, 'openapi.yaml');
    try {
      await writeFile(
        openApiPath,
        `openapi: 3.1.0
info:
  title: Test
  version: '1.0.0'
`,
        'utf-8',
      );

      await expect(loadOpenApi(openApiPath)).rejects.toThrow('must include paths');
    } finally {
      await rm(tempDir, { recursive: true, force: true });
    }
  });
});
