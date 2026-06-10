import { tracer } from '@its/chassislibs';
import { SSMService } from '@its/chassislibs';
import { RESTClient } from '@its/chassislibs';

const logger = tracer.getLogger();

export async function handler(): Promise<{ statusCode: number }> {
  logger.info('getUser handler invoked');

  const dbUrl = await SSMService.get('/prod/user-service/DbUrl');
  const client = new RESTClient({ baseUrl: dbUrl });
  const result = await client.get('/users');

  logger.info({ result }, 'user fetched');
  return { statusCode: 200 };
}
