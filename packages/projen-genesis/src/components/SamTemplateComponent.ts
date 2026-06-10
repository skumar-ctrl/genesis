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
        '',
        'Resources:',
        `  ${fnName}Function:`,
        '    Type: AWS::Serverless::Function',
        '    Properties:',
        '      CodeUri: dist/',
        '      Handler: index.handler',
        '      Policies:',
        '        - AWSLambdaBasicExecutionRole',
        '      Events:',
        '        GetHealth:',
        '          Type: Api',
        '          Properties:',
        '            Path: /health',
        '            Method: GET',
        '            ApiKeyRequired: true',
        '        GetWarmup:',
        '          Type: Api',
        '          Properties:',
        '            Path: /warmup',
        '            Method: GET',
        '            ApiKeyRequired: true',
      ].join('\n'),
    });
  }
}
