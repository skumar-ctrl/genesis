import { join } from 'path';
import { buildServiceModel, loadOpenApi, type OpenApiDocument, type ServiceModel } from '@genesis/codegen';
import { resolveSyncConfig, type RuleContext, type SyncConfig } from '@genesis/engine';

export function isSyncEnabled(context: RuleContext): boolean {
  return resolveSyncConfig(context.genesisConfig).enabled;
}

export function getSyncConfig(context: RuleContext): SyncConfig {
  return resolveSyncConfig(context.genesisConfig);
}

export async function loadOpenApiDocument(context: RuleContext): Promise<OpenApiDocument | null> {
  const openApiPath = context.openApiPath ?? join(context.projectRoot, 'docs', 'openapi.yaml');
  try {
    return await loadOpenApi(openApiPath);
  } catch {
    return null;
  }
}

export async function loadServiceModel(context: RuleContext): Promise<ServiceModel | null> {
  const document = await loadOpenApiDocument(context);
  if (!document) {
    return null;
  }
  return buildServiceModel(document);
}

export function toKebabCase(value: string): string {
  return value
    .replace(/([a-z0-9])([A-Z])/g, '$1-$2')
    .replace(/[_\s]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .toLowerCase();
}

export function toCamelCase(value: string): string {
  const normalized = value
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .split(/[^A-Za-z0-9]+/)
    .filter((segment) => segment.length > 0);
  if (normalized.length === 0) {
    return value;
  }
  return normalized
    .map((segment, index) => {
      const lower = segment.toLowerCase();
      if (index === 0) {
        return lower;
      }
      return lower[0]!.toUpperCase() + lower.slice(1);
    })
    .join('');
}

export function toPascalCase(value: string): string {
  const camel = toCamelCase(value);
  if (!camel) {
    return '';
  }
  return camel[0]!.toUpperCase() + camel.slice(1);
}

export function toPluralPascal(value: string): string {
  const kebab = toKebabCase(value);
  if (kebab.endsWith('y')) {
    return toPascalCase(`${kebab.slice(0, -1)}ies`);
  }
  if (
    kebab.endsWith('s') ||
    kebab.endsWith('x') ||
    kebab.endsWith('z') ||
    kebab.endsWith('ch') ||
    kebab.endsWith('sh')
  ) {
    return toPascalCase(`${kebab}es`);
  }
  return toPascalCase(`${kebab}s`);
}
