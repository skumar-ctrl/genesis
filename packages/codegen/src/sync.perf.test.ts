import { describe, expect, test } from '@jest/globals';
import { mkdtemp, mkdir, rm, writeFile } from 'fs/promises';
import { tmpdir } from 'os';
import { join } from 'path';
import { sync } from './sync.js';

const PERF_SYNC_CONFIG = {
  enabled: true,
  persistence: 'dynamodb' as const,
  generateSdk: false,
  drift: 'error' as const,
  managedDirs: ['src/models', 'src/dtos', 'src/services', 'src/handlers', 'src/routes'],
};

describe('sync performance', () => {
  test('plans large documents within budget', async () => {
    const tempDir = await mkdtemp(join(tmpdir(), 'codegen-sync-perf-'));
    try {
      await seedLargeOpenApiFixture(tempDir, 25);

      const report = await sync({
        projectRoot: tempDir,
        mode: 'check',
        config: PERF_SYNC_CONFIG,
      });

      expect(report.plan.create.length).toBeGreaterThan(50);
      expect(report.durationMs).toBeLessThan(8000);
    } finally {
      await rm(tempDir, { recursive: true, force: true });
    }
  });

  test('second apply is idempotent with zero writes', async () => {
    const tempDir = await mkdtemp(join(tmpdir(), 'codegen-sync-perf-'));
    try {
      await seedLargeOpenApiFixture(tempDir, 10);

      const first = await sync({
        projectRoot: tempDir,
        mode: 'apply',
        config: PERF_SYNC_CONFIG,
      });
      const second = await sync({
        projectRoot: tempDir,
        mode: 'apply',
        config: PERF_SYNC_CONFIG,
      });

      expect(first.wrote.length).toBeGreaterThan(0);
      expect(second.wrote).toHaveLength(0);
      expect(second.inSync).toBe(true);
      // Budget accounts for the per-operation handler tests now generated under
      // tests/unit (more files to read/compare on the idempotent second pass)
      // plus variance when the suite runs in parallel.
      expect(second.durationMs).toBeLessThan(1000);
    } finally {
      await rm(tempDir, { recursive: true, force: true });
    }
  });
});

async function seedLargeOpenApiFixture(projectRoot: string, entityCount: number): Promise<void> {
  await mkdir(join(projectRoot, 'docs'), { recursive: true });
  const openApi = buildLargeOpenApi(entityCount);
  await writeFile(join(projectRoot, 'docs', 'openapi.yaml'), openApi, 'utf-8');
}

function buildLargeOpenApi(entityCount: number): string {
  const lines: string[] = [
    'openapi: 3.1.0',
    'info:',
    '  title: Perf Sync API',
    "  version: '1.0.0'",
    'x-its-service:',
    '  name: perf-sync-service',
    '  persistence: dynamodb',
    '  generateSdk: false',
    'paths:',
  ];

  for (let index = 1; index <= entityCount; index += 1) {
    const entityName = `Entity${index}`;
    const routeSegment = `entity-${index}`;
    lines.push(
      `  /v1/${routeSegment}:`,
      '    post:',
      `      operationId: create${entityName}`,
      `      x-its-entity: ${entityName}`,
      '      x-its-operation: create',
      '      requestBody:',
      '        required: true',
      '        content:',
      '          application/json:',
      '            schema:',
      `              $ref: '#/components/schemas/Create${entityName}Request'`,
      '      responses:',
      "        '201':",
      '          description: Created',
      '          content:',
      '            application/json:',
      '              schema:',
      `                $ref: '#/components/schemas/${entityName}'`,
      '    get:',
      `      operationId: list${entityName}`,
      `      x-its-entity: ${entityName}`,
      '      x-its-operation: list',
      '      responses:',
      "        '200':",
      '          description: Listed',
      '          content:',
      '            application/json:',
      '              schema:',
      `                $ref: '#/components/schemas/${entityName}'`,
      `  /v1/${routeSegment}/{id}:`,
      '    get:',
      `      operationId: get${entityName}`,
      `      x-its-entity: ${entityName}`,
      '      x-its-operation: get',
      '      parameters:',
      '        - in: path',
      '          name: id',
      '          required: true',
      '          schema:',
      '            type: string',
      '      responses:',
      "        '200':",
      '          description: Found',
      '          content:',
      '            application/json:',
      '              schema:',
      `                $ref: '#/components/schemas/${entityName}'`,
      '    patch:',
      `      operationId: update${entityName}`,
      `      x-its-entity: ${entityName}`,
      '      x-its-operation: update',
      '      requestBody:',
      '        required: true',
      '        content:',
      '          application/json:',
      '            schema:',
      `              $ref: '#/components/schemas/Update${entityName}Request'`,
      '      responses:',
      "        '200':",
      '          description: Updated',
      '          content:',
      '            application/json:',
      '              schema:',
      `                $ref: '#/components/schemas/${entityName}'`,
      '    delete:',
      `      operationId: delete${entityName}`,
      `      x-its-entity: ${entityName}`,
      '      x-its-operation: delete',
      '      responses:',
      "        '204':",
      '          description: Deleted',
    );
  }

  lines.push('components:', '  schemas:');
  for (let index = 1; index <= entityCount; index += 1) {
    const entityName = `Entity${index}`;
    lines.push(
      `    ${entityName}:`,
      '      type: object',
      '      x-its-entity: true',
      '      required: [id, name, createdAt, updatedAt]',
      '      properties:',
      '        id:',
      '          type: string',
      '        name:',
      '          type: string',
      '        createdAt:',
      '          type: string',
      '          format: date-time',
      '        updatedAt:',
      '          type: string',
      '          format: date-time',
      `    Create${entityName}Request:`,
      '      type: object',
      '      required: [name]',
      '      properties:',
      '        name:',
      '          type: string',
      `    Update${entityName}Request:`,
      '      type: object',
      '      required: [name]',
      '      properties:',
      '        name:',
      '          type: string',
    );
  }

  return `${lines.join('\n')}\n`;
}
