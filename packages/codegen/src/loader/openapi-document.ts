export interface OpenApiDocument extends Record<string, unknown> {
  openapi: string;
  info: Record<string, unknown>;
  paths: Record<string, OpenApiPathItem>;
  components?: {
    schemas?: Record<string, OpenApiSchema>;
    responses?: Record<string, unknown>;
    securitySchemes?: Record<string, unknown>;
  };
  security?: Array<Record<string, unknown>>;
}

export interface OpenApiPathItem extends Record<string, unknown> {
  parameters?: OpenApiParameter[];
  get?: OpenApiOperation;
  post?: OpenApiOperation;
  put?: OpenApiOperation;
  patch?: OpenApiOperation;
  delete?: OpenApiOperation;
}

export interface OpenApiOperation extends Record<string, unknown> {
  operationId?: string;
  summary?: string;
  description?: string;
  tags?: string[];
  security?: Array<Record<string, unknown>>;
  parameters?: OpenApiParameter[];
  requestBody?: OpenApiRequestBody;
  responses?: Record<string, OpenApiResponse>;
}

export interface OpenApiRequestBody extends Record<string, unknown> {
  required?: boolean;
  content?: Record<string, OpenApiMediaType>;
}

export interface OpenApiResponse extends Record<string, unknown> {
  description?: string;
  content?: Record<string, OpenApiMediaType>;
}

export interface OpenApiMediaType extends Record<string, unknown> {
  schema?: OpenApiSchema;
}

export interface OpenApiParameter extends Record<string, unknown> {
  name?: string;
  in?: string;
  required?: boolean;
  schema?: OpenApiSchema;
}

export interface OpenApiSchema extends Record<string, unknown> {
  type?: string;
  format?: string;
  enum?: unknown[];
  items?: OpenApiSchema;
  properties?: Record<string, OpenApiSchema>;
  required?: string[];
  nullable?: boolean;
  additionalProperties?: OpenApiSchema | boolean;
  oneOf?: OpenApiSchema[];
  anyOf?: OpenApiSchema[];
  allOf?: OpenApiSchema[];
  $ref?: string;
  'x-genesis-original-ref'?: string;
}
