import { tracer } from '@its/chassislibs';

export async function handler(event: { email: string }): Promise<{ statusCode: number }> {
  const subsegment = tracer.getSegment()?.addNewSubsegment('fetchUser');
  try {
    subsegment?.addAnnotation('email', event.email);
    return { statusCode: 200 };
  } finally {
    subsegment?.close();
  }
}
