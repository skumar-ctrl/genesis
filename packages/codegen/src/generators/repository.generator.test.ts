import { describe, expect, test } from '@jest/globals';
import { join } from 'path';
import { loadOpenApi } from '../loader/openapi-loader.js';
import { buildServiceModel } from '../ir/build.js';
import { repositoryGenerator } from './repository.generator.js';

describe('repositoryGenerator', () => {
  test('emits repository with CRUD and conditional write patterns', async () => {
    const document = await loadOpenApi(join(process.cwd(), 'src', '__fixtures__', 'orders.yaml'));
    const model = buildServiceModel(document);

    const files = repositoryGenerator.generate(model, { projectRoot: '/tmp/project' });
    const repositoryFile = files.find((file) => file.path === 'src/repositories/order.repository.ts');

    expect(repositoryFile).toBeDefined();
    expect(repositoryFile!.contents).toContain('DynamoDBDocumentClient');
    expect(repositoryFile!.contents).toContain('PutCommand');
    expect(repositoryFile!.contents).toContain('GetCommand');
    expect(repositoryFile!.contents).toContain('UpdateCommand');
    expect(repositoryFile!.contents).toContain('DeleteCommand');
    expect(repositoryFile!.contents).toContain('QueryCommand');
    expect(repositoryFile!.contents).toContain('const id = ulid();');
    expect(repositoryFile!.contents).toContain("import { ssmService as SSMService } from '@its/chassislibs';");
    expect(repositoryFile!.contents).toContain('resolveTableName');
    expect(repositoryFile!.contents).toContain('SSMService.getParameter');
    expect(repositoryFile!.contents).toContain('/** Persists Order records to DynamoDB using generated access patterns. */');
    expect(repositoryFile!.contents).not.toContain('process.env.');
    expect(repositoryFile!.contents).toContain('createdAt');
    expect(repositoryFile!.contents).toContain('updatedAt');
    expect(repositoryFile!.contents).toContain("ConditionExpression: 'attribute_not_exists(#id)'");
    expect(repositoryFile!.contents).toContain("ConditionExpression: '#version = :expectedVersion'");
    expect(repositoryFile!.contents).toContain('queryByCustomer');
  });
});
