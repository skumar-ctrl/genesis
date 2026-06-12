import { readFile } from 'fs/promises';
import { join } from 'path';
import { writeFileForce } from '@genesis/engine';

const REQUIRED_DEPENDENCIES: Record<string, string> = {
  '@aws-sdk/client-dynamodb': '3.957.0',
  '@aws-sdk/lib-dynamodb': '3.957.0',
};

interface PackageJson {
  dependencies?: Record<string, string>;
}

export interface EnsureDependenciesResult {
  added: string[];
}

export async function ensureGeneratedProjectDependencies(
  projectRoot: string,
): Promise<EnsureDependenciesResult> {
  const packageJsonPath = join(projectRoot, 'package.json');
  const packageJson = await readPackageJson(packageJsonPath);
  if (!packageJson) {
    return { added: [] };
  }

  const dependencies: Record<string, string> = { ...(packageJson.dependencies ?? {}) };
  const added: string[] = [];
  for (const [name, version] of Object.entries(REQUIRED_DEPENDENCIES)) {
    if (dependencies[name] !== undefined) {
      continue;
    }
    dependencies[name] = version;
    added.push(name);
  }

  if (added.length === 0) {
    return { added: [] };
  }

  packageJson.dependencies = sortRecord(dependencies);
  await writeFileForce(packageJsonPath, `${JSON.stringify(packageJson, null, 2)}\n`, 'utf-8');
  return { added };
}

async function readPackageJson(packageJsonPath: string): Promise<PackageJson | null> {
  try {
    const contents = await readFile(packageJsonPath, 'utf-8');
    return JSON.parse(contents) as PackageJson;
  } catch {
    return null;
  }
}

function sortRecord(record: Record<string, string>): Record<string, string> {
  const entries = Object.entries(record).sort(([left], [right]) => left.localeCompare(right));
  return Object.fromEntries(entries);
}
