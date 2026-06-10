import type { APIGatewayProxyHandler } from 'aws-lambda';

export const handler: APIGatewayProxyHandler = async (_event) => {
  return {
    statusCode: 200,
    headers: { 'Content-Type': 'text/plain; version=0.0.4' },
    body: 'http_requests_total 0\n',
  };
};

// GET /metrics
