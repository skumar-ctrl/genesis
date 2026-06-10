import { ulid } from 'ulid';
import { DynamoDBClient, PutItemCommand } from '@aws-sdk/client-dynamodb';

const client = new DynamoDBClient({});

export async function createUser(name: string): Promise<string> {
  const id = ulid();
  await client.send(new PutItemCommand({
    TableName: 'UserTable',
    Item: { pk: { S: id }, name: { S: name } },
    ConditionExpression: 'attribute_not_exists(pk)',
  }));
  return id;
}
