export type DiagnosticSeverity = 'error' | 'warning';
export type DynamoAttributeType = 'S' | 'N' | 'BOOL' | 'L' | 'M' | 'NULL';

export interface Diagnostic {
  severity: DiagnosticSeverity;
  message: string;
  jsonPointer: string;
  fix?: string;
}

export interface GenerationPlan {
  create: string[];
  update: string[];
  delete: string[];
  unchanged: string[];
  conflicts: string[];
}

export interface ServiceModel {
  service: {
    name: string;
    persistence: 'dynamodb';
    generateSdk: boolean;
  };
  entities: EntityModel[];
  endpoints: EndpointModel[];
  dtos: DtoModel[];
  sourceHash: string;
}

export interface EntityModel {
  name: string;
  table: {
    logicalName: string;
    physicalNameEnvVar: string;
    keyPrefix: string;
  };
  keys: {
    partition: string;
    sort?: string;
  };
  indexes: IndexModel[];
  ttlField?: string;
  fields: FieldModel[];
  jsonPointer: string;
}

export interface FieldModel {
  name: string;
  tsType: string;
  jsonSchema: unknown;
  dynamoAttr: DynamoAttributeType;
  required: boolean;
  nullable: boolean;
  description?: string;
  immutable: boolean;
  generated?: 'ulid' | 'timestamp:create' | 'timestamp:update' | 'version';
}

export interface IndexModel {
  name: string;
  type: 'gsi' | 'lsi';
  partition: string;
  sort?: string;
  projection: 'all' | 'keys_only' | 'include';
  attributes?: string[];
}

export interface EndpointModel {
  operationId: string;
  method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  path: string;
  summary: string;
  description?: string;
  tags: string[];
  auth: 'none' | 'jwt' | 'apiKey' | 'iam';
  entity?: string;
  operation: 'create' | 'get' | 'list' | 'update' | 'delete' | 'custom';
  idempotent: boolean;
  pathParams: ParamModel[];
  queryParams: ParamModel[];
  requestDto?: string;
  responses: ResponseModel[];
  jsonPointer: string;
}

export interface ParamModel {
  name: string;
  required: boolean;
  tsType: string;
  jsonSchema: unknown;
  location: 'path' | 'query';
}

export interface ResponseModel {
  statusCode: string;
  dtoName?: string;
}

export interface DtoModel {
  name: string;
  jsonPointer: string;
}

export function makeEmptyServiceModel(): ServiceModel {
  return {
    service: {
      name: '',
      persistence: 'dynamodb',
      generateSdk: false,
    },
    entities: [],
    endpoints: [],
    dtos: [],
    sourceHash: '',
  };
}
