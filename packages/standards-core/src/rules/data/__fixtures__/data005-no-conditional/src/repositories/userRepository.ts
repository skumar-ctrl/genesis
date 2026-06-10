import { ulid } from 'ulid';
import { DynamoDBClient, PutItemCommand } from '@aws-sdk/client-dynamodb';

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
    // unconditional write — missing required condition
  }));
  return id;
}
