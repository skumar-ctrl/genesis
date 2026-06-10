import { DynamoDBClient } from '@aws-sdk/client-dynamodb';

const client = new DynamoDBClient({});

export function getUser(id: string): Promise<unknown> {
  return client.send({ input: {} } as never);
}
