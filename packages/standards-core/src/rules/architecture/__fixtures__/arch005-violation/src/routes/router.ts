import { DynamoDBClient } from '@aws-sdk/client-dynamodb';

const client = new DynamoDBClient({});

function fetchUser(id: string): Promise<unknown> {
  return client.send({ input: {} } as never);
}

export const routes = [
  { method: 'GET', path: '/v1/user/{id}', handler: fetchUser },
];
