import type { Generator, GeneratedFile } from './generator.js';
import type { EntityModel, FieldModel, ServiceModel } from '../ir/model.js';
import { deriveEntityNames } from '../ir/names.js';
import { buildManagedHeader } from '../write/markers.js';

export const entityModelGenerator: Generator = {
  kind: 'entity-model',
  generate(model: ServiceModel): GeneratedFile[] {
    return model.entities.map((entity) => buildEntityFile(model.service.name, entity));
  },
};

function buildEntityFile(serviceName: string, entity: EntityModel): GeneratedFile {
  const names = deriveEntityNames(entity.name, serviceName || 'service');
  const body = renderEntityInterface(entity);
  const header = buildManagedHeader({
    sourcePointer: entity.jsonPointer,
    content: body,
  });

  return {
    path: names.modelFile,
    contents: `${header}\n\n${body}\n`,
    ownership: 'full',
    sourcePointer: entity.jsonPointer,
  };
}

function renderEntityInterface(entity: EntityModel): string {
  const fields = entity.fields.map((field) => renderField(field)).join('\n');
  return [
    `export interface ${entity.name} {`,
    fields,
    '}',
  ].join('\n');
}

function renderField(field: FieldModel): string {
  const optionalMarker = field.required ? '' : '?';
  const escapedName = /^[a-zA-Z_$][a-zA-Z0-9_$]*$/.test(field.name) ? field.name : `'${field.name}'`;
  return `  ${escapedName}${optionalMarker}: ${field.tsType};`;
}
