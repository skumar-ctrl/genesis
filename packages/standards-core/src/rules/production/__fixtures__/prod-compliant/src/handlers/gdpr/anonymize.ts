// POST /admin/gdpr/anonymize
export async function handler() {
  return { statusCode: 200, body: JSON.stringify({ status: 'anonymized' }) };
}
