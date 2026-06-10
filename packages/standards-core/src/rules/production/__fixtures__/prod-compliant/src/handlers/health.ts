import { DynamoDBClient, DescribeTableCommand } from '@aws-sdk/client-dynamodb';

const client = new DynamoDBClient({});

export async function handler() {
  const dbStatus = await client.send(new DescribeTableCommand({ TableName: 'UserTable' }));
  return {
    statusCode: 200,
    body: JSON.stringify({ status: 'ok', db: dbStatus.Table?.TableStatus }),
  };
}
