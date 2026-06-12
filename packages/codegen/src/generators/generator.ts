import type { ServiceModel } from '../ir/model.js';

export interface GeneratorContext {
  projectRoot: string;
}

export interface GeneratedFile {
  path: string;
  contents: string;
  ownership: 'full' | 'region';
  regionId?: string;
  sourcePointer: string;
}

export interface Generator {
  kind: string;
  generate(model: ServiceModel, context: GeneratorContext): GeneratedFile[];
}
