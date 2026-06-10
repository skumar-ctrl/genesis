import { DynamoDBClient, PutItemCommand } from '@aws-sdk/client-dynamodb';

const client = new DynamoDBClient({});
const TABLE = 'MainTable';

// Single-table design — prohibited pattern
export async function saveUser(id: string): Promise<void> {
  await client.send(new PutItemCommand({
    TableName: TABLE,
    Item: { pk: { S: 'USER#' + id }, sk: { S: 'PROFILE' } },
  }));
}

export async function saveOrder(id: string): Promise<void> {
  await client.send(new PutItemCommand({
    TableName: TABLE,
    Item: { pk: { S: 'ORDER#' + id }, sk: { S: 'DETAILS' } },
  }));
}
