import { ulid } from 'ulid';
import { DynamoDBClient, PutItemCommand, UpdateItemCommand } from '@aws-sdk/client-dynamodb';

const client = new DynamoDBClient({});

export async function createUser(name: string): Promise<string> {
  const id = ulid();
  const now = new Date().toISOString();

  await client.send(new PutItemCommand({
    TableName: 'UserTable',
    Item: {
      pk: { S: id },
      name: { S: name },
      createdAt: { S: now },
      updatedAt: { S: now },
    },
    ConditionExpression: 'attribute_not_exists(pk)',
  }));

  return id;
}

export async function updateUser(id: string, name: string): Promise<void> {
  const now = new Date().toISOString();

  await client.send(new UpdateItemCommand({
    TableName: 'UserTable',
    Key: { pk: { S: id } },
    UpdateExpression: 'SET #name = :name, updatedAt = :updatedAt',
    ConditionExpression: 'attribute_exists(pk)',
    ExpressionAttributeNames: { '#name': 'name' },
    ExpressionAttributeValues: { ':name': { S: name }, ':updatedAt': { S: now } },
  }));
}
