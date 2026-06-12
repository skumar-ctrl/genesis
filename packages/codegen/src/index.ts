export {
  sync,
  type SyncOptions,
  type SyncReport,
  type GenerationPlan,
} from './sync.js';
export { loadOpenApi, CodegenError } from './loader/openapi-loader.js';
export type { OpenApiDocument, OpenApiOperation, OpenApiSchema } from './loader/openapi-document.js';
export { makeEmptyServiceModel } from './ir/model.js';
export type {
  ServiceModel,
  EntityModel,
  EndpointModel,
  FieldModel,
  DtoModel,
} from './ir/model.js';
export { buildServiceModel } from './ir/build.js';
export { validateServiceModel } from './ir/validate.js';
