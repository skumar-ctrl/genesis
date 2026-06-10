import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { handler } from './handler.js';

export { handler };

const _client = new DynamoDBClient({});
