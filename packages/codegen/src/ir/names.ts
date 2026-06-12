const IRREGULAR_PLURALS: Record<string, string> = {
  person: 'people',
  category: 'categories',
};

const RESERVED_VARIABLE_NAMES = new Set([
  'class',
  'default',
  'function',
  'return',
  'switch',
  'var',
  'const',
  'let',
]);

export interface EntityArtifactNames {
  modelFile: string;
  repositoryFile: string;
  tableLogicalId: string;
  tableNameEnvVar: string;
  tablePhysicalName: string;
}

export function toKebabCase(value: string): string {
  return value
    .replace(/([a-z0-9])([A-Z])/g, '$1-$2')
    .replace(/[_\s]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .toLowerCase();
}

export function toPascalCase(value: string): string {
  const normalized = value
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/[-_]/g, ' ')
    .trim();
  if (!normalized) {
    return '';
  }
  return normalized
    .split(/\s+/)
    .map((segment) => segment[0]?.toUpperCase() + segment.slice(1).toLowerCase())
    .join('');
}

export function toCamelCase(value: string): string {
  const pascal = toPascalCase(value);
  if (!pascal) {
    return '';
  }
  return pascal[0]!.toLowerCase() + pascal.slice(1);
}

export function toScreamingSnakeCase(value: string): string {
  return toKebabCase(value).replace(/-/g, '_').toUpperCase();
}

export function toPluralKebabCase(value: string): string {
  const singular = toKebabCase(value);
  const irregular = IRREGULAR_PLURALS[singular];
  if (irregular) {
    return irregular;
  }

  if (/[bcdfghjklmnpqrstvwxyz]y$/i.test(singular)) {
    return `${singular.slice(0, -1)}ies`;
  }
  if (/(s|x|z|ch|sh)$/i.test(singular)) {
    return `${singular}es`;
  }
  return `${singular}s`;
}

export function safeVariableName(value: string): string {
  if (RESERVED_VARIABLE_NAMES.has(value)) {
    return `${value}Value`;
  }
  return value;
}

export function deriveEntityNames(entityName: string, serviceName: string): EntityArtifactNames {
  const entityKebab = toKebabCase(entityName);
  const entityPluralPascal = toPascalCase(toPluralKebabCase(entityName));
  const entityPluralSnake = toScreamingSnakeCase(entityPluralPascal);

  return {
    modelFile: `src/models/${entityKebab}.model.ts`,
    repositoryFile: `src/repositories/${entityKebab}.repository.ts`,
    tableLogicalId: `${entityPluralPascal}Table`,
    tableNameEnvVar: `${entityPluralSnake}_TABLE_NAME`,
    tablePhysicalName: `${serviceName}-${entityPluralPascal}`,
  };
}
