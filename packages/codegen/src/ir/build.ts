import { createHash } from 'crypto';
import type { OpenApiDocument } from '../loader/openapi-document.js';
import type { ServiceModel } from './model.js';
import { buildEndpoints } from './build-endpoints.js';
import { buildEntities } from './build-entities.js';
import { readServiceExtensions } from './extensions.js';

export function buildServiceModel(document: OpenApiDocument): ServiceModel {
  const service = readServiceExtensions(document);
  const { entities, dtos } = buildEntities(document);
  const endpoints = buildEndpoints(document);

  return {
    service: {
      name: service.name ?? '',
      persistence: service.persistence,
      generateSdk: service.generateSdk,
    },
    entities,
    endpoints,
    dtos,
    sourceHash: hashDocument(document),
  };
}

function hashDocument(document: OpenApiDocument): string {
  const hash = createHash('sha256');
  hash.update(stableStringify(document));
  return `sha256:${hash.digest('hex')}`;
}

function stableStringify(value: unknown): string {
  if (Array.isArray(value)) {
    return `[${value.map((entry) => stableStringify(entry)).join(',')}]`;
  }
  if (value && typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>).sort(([left], [right]) =>
      left.localeCompare(right),
    );
    const serializedEntries = entries.map(
      ([key, entryValue]) => `${JSON.stringify(key)}:${stableStringify(entryValue)}`,
    );
    return `{${serializedEntries.join(',')}}`;
  }
  return JSON.stringify(value);
}
