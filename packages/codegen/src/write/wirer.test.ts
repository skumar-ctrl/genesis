import { describe, expect, test } from '@jest/globals';
import { mkdtemp, readFile, rm, writeFile } from 'fs/promises';
import { tmpdir } from 'os';
import { join } from 'path';
import type { GeneratedFile } from '../generators/generator.js';
import { mergeRegions, previewMergedRegionContent } from './wirer.js';

describe('wirer', () => {
  test('replaces existing managed region while preserving surrounding content', () => {
    const existing = [
      "import { composeRoutes } from '@its/chassislibs';",
      '// genesis:routes:start',
      'export const routes = [];',
      '// genesis:routes:end',
      'export const version = 1;',
      '',
    ].join('\n');
    const generated: GeneratedFile = {
      path: 'src/routes/router.ts',
      ownership: 'region',
      regionId: 'routes',
      sourcePointer: '#/paths',
      contents: [
        '// genesis:routes:start',
        "export const routes = [{ method: 'GET', path: '/health' }];",
        '// genesis:routes:end',
      ].join('\n'),
    };

    const merged = previewMergedRegionContent(existing, generated);
    expect(merged).toContain("import { composeRoutes } from '@its/chassislibs';");
    expect(merged).toContain("export const routes = [{ method: 'GET', path: '/health' }];");
    expect(merged).toContain('export const version = 1;');
  });

  test('appends managed region when host file has no markers', () => {
    const existing = "export const untouched = 'yes';\n";
    const generated: GeneratedFile = {
      path: 'src/routes/router.ts',
      ownership: 'region',
      regionId: 'routes',
      sourcePointer: '#/paths',
      contents: 'export const routes = [];',
    };

    const merged = previewMergedRegionContent(existing, generated);
    expect(merged).toContain("export const untouched = 'yes';");
    expect(merged).toContain('// genesis:routes:start');
    expect(merged).toContain('export const routes = [];');
    expect(merged).toContain('// genesis:routes:end');
  });

  test('writes merged YAML region content for template snippets', async () => {
    const tempDir = await mkdtemp(join(tmpdir(), 'codegen-wirer-'));
    try {
      const templatePath = join(tempDir, 'template.yaml');
      await writeFile(
        templatePath,
        [
          'Resources:',
          '  DemoFunction:',
          '    Type: AWS::Serverless::Function',
          '    Properties:',
          '      Handler: index.handler',
          '',
        ].join('\n'),
        'utf-8',
      );

      const generated: GeneratedFile = {
        path: 'template.yaml',
        ownership: 'region',
        regionId: 'dynamodb',
        sourcePointer: '#/components/schemas',
        contents: [
          '# genesis:dynamodb:start',
          '  OrdersTable:',
          '    Type: AWS::DynamoDB::Table',
          '# genesis:dynamodb:end',
        ].join('\n'),
      };

      await mergeRegions(tempDir, [generated]);
      const merged = await readFile(templatePath, 'utf-8');
      expect(merged).toContain('DemoFunction:');
      expect(merged).toContain('OrdersTable:');
      expect(merged).toContain('# genesis:dynamodb:start');
    } finally {
      await rm(tempDir, { recursive: true, force: true });
    }
  });
});
