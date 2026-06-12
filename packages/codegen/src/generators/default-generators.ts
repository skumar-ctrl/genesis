import type { Generator } from './generator.js';
import { samTemplateGenerator } from './sam-template.generator.js';
import { dtoGenerator } from './dto.generator.js';
import { entityModelGenerator } from './entity-model.generator.js';
import { handlerGenerator } from './handler.generator.js';
import { jsonSchemaGenerator } from './json-schema.generator.js';
import { repositoryGenerator } from './repository.generator.js';
import { routeGenerator } from './route.generator.js';
import { sdkGenerator } from './sdk.generator.js';
import { serviceGenerator } from './service.generator.js';
import { handlerTestGenerator } from './handler-test.generator.js';
export interface DefaultGeneratorOptions {
  includeSdk?: boolean;
}

export function createDefaultGenerators(options: DefaultGeneratorOptions = {}): Generator[] {
  const generators: Generator[] = [
    entityModelGenerator,
    jsonSchemaGenerator,
    samTemplateGenerator,
    repositoryGenerator,
    dtoGenerator,
    serviceGenerator,
    handlerGenerator,
    routeGenerator,
    handlerTestGenerator,
  ];
  if (options.includeSdk === true) {
    generators.push(sdkGenerator);
  }
  return generators;
}
