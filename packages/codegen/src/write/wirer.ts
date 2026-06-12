import { readFile } from 'fs/promises';
import { join } from 'path';
import { writeFileForce } from '@genesis/engine';
import type { GeneratedFile } from '../generators/generator.js';

export async function mergeRegions(projectRoot: string, files: GeneratedFile[]): Promise<string[]> {
  const wrote: string[] = [];
  for (const file of files) {
    if (file.ownership !== 'region') {
      continue;
    }
    const absolutePath = join(projectRoot, file.path);
    const existingContent = await readIfExists(absolutePath);
    const mergedContent = previewMergedRegionContent(existingContent ?? '', file);
    await writeFileForce(absolutePath, mergedContent, 'utf-8');
    wrote.push(file.path);
  }
  return wrote;
}

export function previewMergedRegionContent(existingContent: string, file: GeneratedFile): string {
  if (file.ownership !== 'region') {
    return file.contents;
  }

  const markerPrefix = resolveMarkerPrefix(file.path);
  const subRegions = extractSubRegions(file.contents, markerPrefix);

  // A region file may carry several independently-anchored sub-regions (e.g.
  // template.yaml receives DynamoDB table resources, function policies, and
  // env vars at three different nesting points). Merge each in place at its
  // own marker pair rather than treating the whole file as one block and
  // appending it (which corrupts the surrounding YAML structure).
  if (subRegions.length > 0) {
    let merged = existingContent;
    for (const subRegion of subRegions) {
      merged = mergeNamedRegion(merged, markerPrefix, subRegion);
    }
    return merged;
  }

  const regionId = file.regionId ?? inferRegionId(file.path);
  const startMarker = `${markerPrefix} genesis:${regionId}:start`;
  const endMarker = `${markerPrefix} genesis:${regionId}:end`;
  const nextManagedBlock = extractManagedBlock(file.contents, startMarker, endMarker) ??
    [startMarker, file.contents.trim(), endMarker].filter((line) => line.length > 0).join('\n');

  return replaceOrAppendBlock(existingContent, startMarker, endMarker, nextManagedBlock);
}

interface NamedRegion {
  id: string;
  inner: string;
}

function extractSubRegions(content: string, markerPrefix: string): NamedRegion[] {
  const escapedPrefix = markerPrefix.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const pattern = new RegExp(
    `${escapedPrefix} genesis:([\\w-]+):start\\n([\\s\\S]*?)\\n${escapedPrefix} genesis:\\1:end`,
    'g',
  );
  const regions: NamedRegion[] = [];
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(content)) !== null) {
    regions.push({ id: match[1]!, inner: match[2]! });
  }
  return regions;
}

function mergeNamedRegion(existingContent: string, markerPrefix: string, region: NamedRegion): string {
  const startMarker = `${markerPrefix} genesis:${region.id}:start`;
  const endMarker = `${markerPrefix} genesis:${region.id}:end`;
  const managedBlock = [startMarker, region.inner, endMarker]
    .filter((line) => line.length > 0)
    .join('\n');
  return replaceOrAppendBlock(existingContent, startMarker, endMarker, managedBlock);
}

function replaceOrAppendBlock(
  existingContent: string,
  startMarker: string,
  endMarker: string,
  managedBlock: string,
): string {
  const startIndex = existingContent.indexOf(startMarker);
  const endIndex = existingContent.indexOf(endMarker);
  if (startIndex >= 0 && endIndex > startIndex) {
    const replacementStart = existingContent.lastIndexOf('\n', startIndex);
    const replacementEndLineBreak = existingContent.indexOf('\n', endIndex);
    const absoluteStart = replacementStart >= 0 ? replacementStart + 1 : 0;
    const absoluteEnd = replacementEndLineBreak >= 0 ? replacementEndLineBreak + 1 : existingContent.length;
    return `${existingContent.slice(0, absoluteStart)}${ensureTrailingNewline(managedBlock)}${existingContent.slice(absoluteEnd)}`;
  }

  const prefix = existingContent.trimEnd().length > 0 ? `${existingContent.trimEnd()}\n\n` : '';
  return `${prefix}${ensureTrailingNewline(managedBlock)}`;
}

function extractManagedBlock(content: string, startMarker: string, endMarker: string): string | null {
  const startIndex = content.indexOf(startMarker);
  const endIndex = content.indexOf(endMarker);
  if (startIndex < 0 || endIndex <= startIndex) {
    return null;
  }
  const lineStart = content.lastIndexOf('\n', startIndex);
  const lineEnd = content.indexOf('\n', endIndex);
  const absoluteStart = lineStart >= 0 ? lineStart + 1 : 0;
  const absoluteEnd = lineEnd >= 0 ? lineEnd : content.length;
  return content.slice(absoluteStart, absoluteEnd).trimEnd();
}

function ensureTrailingNewline(content: string): string {
  return content.endsWith('\n') ? content : `${content}\n`;
}

function inferRegionId(path: string): string {
  if (path.endsWith('router.ts')) {
    return 'routes';
  }
  if (path.endsWith('.yaml') || path.endsWith('.yml')) {
    return 'template';
  }
  return 'generated';
}

function resolveMarkerPrefix(path: string): string {
  if (path.endsWith('.yaml') || path.endsWith('.yml')) {
    return '#';
  }
  return '//';
}

async function readIfExists(path: string): Promise<string | undefined> {
  try {
    return await readFile(path, 'utf-8');
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
      return undefined;
    }
    throw error;
  }
}
