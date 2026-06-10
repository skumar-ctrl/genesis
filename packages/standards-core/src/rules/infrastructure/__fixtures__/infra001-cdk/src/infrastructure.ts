import { Stack, StackProps } from 'aws-cdk-lib';
import { Function, Runtime } from 'aws-cdk-lib/aws-lambda';

export class MyStack extends Stack {
  constructor(scope: unknown, id: string, props?: StackProps) {
    super(scope as never, id, props);
    new Function(this, 'MyFunction', {
      runtime: Runtime.NODEJS_20_X,
      handler: 'index.handler',
      code: {} as never,
    });
  }
}
