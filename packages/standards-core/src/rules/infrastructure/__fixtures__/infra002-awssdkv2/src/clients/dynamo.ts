import AWS from 'aws-sdk';

const dynamo = new AWS.DynamoDB.DocumentClient();

export async function getItem(pk: string): Promise<unknown> {
  return dynamo.get({ TableName: 'UserTable', Key: { pk } }).promise();
}
