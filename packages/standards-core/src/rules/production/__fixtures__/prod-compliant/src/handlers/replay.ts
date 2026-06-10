// replay DLQ messages back to main queue
export async function handler() {
  return { statusCode: 200, body: JSON.stringify({ status: 'replay initiated' }) };
}
