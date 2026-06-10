// GET /admin/gdpr/user-data
export async function handler() {
  return { statusCode: 200, body: JSON.stringify({ data: {} }) };
}
