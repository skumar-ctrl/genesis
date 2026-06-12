import { Component, SampleFile } from 'projen';
import type { NodeProject } from 'projen/lib/javascript/index.js';

/**
 * Generates the AWS SAM template.yaml.
 * Satisfies: ARCH-007, ARCH-008, OBS-002 (X-Ray tracing).
 */
export class SamTemplateComponent extends Component {
  constructor(project: NodeProject, serviceName: string, awsRegion = 'eu-west-1') {
    super(project);

    const fnName = serviceName
      .split('-')
      .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
      .join('');

    new SampleFile(project, 'template.yaml', {
      contents: [
        "AWSTemplateFormatVersion: '2010-09-09'",
        'Transform: AWS::Serverless-2016-10-31',
        '',
        `Description: '${fnName} — ITS-compliant AWS Lambda microservice'`,
        '',
        'Globals:',
        '  Function:',
        '    Tracing: Active',
        '    Runtime: nodejs20.x',
        '    Timeout: 30',
        '    MemorySize: 256',
        '    Environment:',
        '      Variables:',
        '        NODE_ENV: dev',
        `        AWS_REGION: ${awsRegion}`,
        '# genesis:dynamodb-function-env:start',
        '# genesis:dynamodb-function-env:end',
        '',
        'Resources:',
        `  ${fnName}Function:`,
        '    Type: AWS::Serverless::Function',
        '    Properties:',
        '      CodeUri: lib/',
        '      Handler: index.handler',
        '      Policies:',
        '        - AWSLambdaBasicExecutionRole',
        '# genesis:dynamodb-function-policies:start',
        '# genesis:dynamodb-function-policies:end',
        '      Events:',
        '# genesis:api-events:start',
        '        GetHealth:',
        '          Type: Api',
        '          Properties:',
        '            Path: /health',
        '            Method: GET',
        '            ApiKeyRequired: false',
        '        GetWarmup:',
        '          Type: Api',
        '          Properties:',
        '            Path: /warmup',
        '            Method: GET',
        '            ApiKeyRequired: false',
        '# genesis:api-events:end',
        // API key + usage plan so ApiKeyRequired operations have a key to
        // validate against (bound to the implicit ServerlessRestApi/Prod stage).
        `  ${fnName}ApiKey:`,
        '    Type: AWS::ApiGateway::ApiKey',
        '    DependsOn: ServerlessRestApiProdStage',
        '    Properties:',
        `      Name: ${serviceName}-api-key`,
        '      Enabled: true',
        '      StageKeys:',
        '        - RestApiId: !Ref ServerlessRestApi',
        '          StageName: Prod',
        `  ${fnName}UsagePlan:`,
        '    Type: AWS::ApiGateway::UsagePlan',
        '    DependsOn: ServerlessRestApiProdStage',
        '    Properties:',
        `      UsagePlanName: ${serviceName}-usage-plan`,
        '      ApiStages:',
        '        - ApiId: !Ref ServerlessRestApi',
        '          Stage: Prod',
        `  ${fnName}UsagePlanKey:`,
        '    Type: AWS::ApiGateway::UsagePlanKey',
        '    Properties:',
        `      KeyId: !Ref ${fnName}ApiKey`,
        '      KeyType: API_KEY',
        `      UsagePlanId: !Ref ${fnName}UsagePlan`,
        '# genesis:dynamodb-resources:start',
        '# genesis:dynamodb-resources:end',
      ].join('\n'),
    });
  }
}
