import { readFile } from 'fs/promises';
import { existsSync } from 'fs';
import { join } from 'path';
import { Project, type SourceFile } from 'ts-morph';
import yaml from 'js-yaml';
import type { Violation, Severity } from '@genesis/engine';

// ─── File helpers ─────────────────────────────────────────────────────────────

export async function readJson<T>(filePath: string): Promise<T | null> {
  try {
    const content = await readFile(filePath, 'utf-8');
    return JSON.parse(stripJsonComments(content)) as T;
  } catch {
    return null;
  }
}

function stripJsonComments(content: string): string {
  let index = 0;
  let inString = false;
  let escaped = false;
  let output = '';
  while (index < content.length) {
    const current = content[index]!;
    const next = content[index + 1];

    if (inString) {
      output += current;
      if (escaped) {
        escaped = false;
      } else if (current === '\\') {
        escaped = true;
      } else if (current === '"') {
        inString = false;
      }
      index += 1;
      continue;
    }

    if (current === '"') {
      inString = true;
      output += current;
      index += 1;
      continue;
    }

    if (current === '/' && next === '/') {
      index += 2;
      while (index < content.length && content[index] !== '\n') {
        index += 1;
      }
      continue;
    }

    if (current === '/' && next === '*') {
      index += 2;
      while (index < content.length && !(content[index] === '*' && content[index + 1] === '/')) {
        index += 1;
      }
      index += 2;
      continue;
    }

    output += current;
    index += 1;
  }
  return output;
}

function sanitizeCloudFormationTags(content: string): string {
  return content.replace(/!([A-Za-z]+)\s+/g, '');
}

export async function readYaml(filePath: string): Promise<unknown> {
  const result = await readYamlDetailed(filePath);
  return result.parsed;
}

export interface YamlReadResult {
  exists: boolean;
  parsed: unknown;
  parseError?: string;
}

export async function readYamlDetailed(filePath: string): Promise<YamlReadResult> {
  if (!existsSync(filePath)) {
    return { exists: false, parsed: null };
  }
  try {
    const content = await readFile(filePath, 'utf-8');
    const sanitized = sanitizeCloudFormationTags(content);
    return { exists: true, parsed: yaml.load(sanitized) };
  } catch (error) {
    return {
      exists: true,
      parsed: null,
      parseError: error instanceof Error ? error.message : String(error),
    };
  }
}

export function openSourceFile(filePath: string): SourceFile | null {
  if (!existsSync(filePath)) return null;
  const project = new Project({ skipAddingFilesFromTsConfig: true });
  return project.addSourceFileAtPath(filePath);
}

export async function findTsFiles(dir: string): Promise<string[]> {
  if (!existsSync(dir)) return [];
  const { readdir } = await import('fs/promises');
  try {
    const entries = await readdir(dir, { recursive: true });
    return entries
      .filter((e) => e.endsWith('.ts') && !e.endsWith('.d.ts') && !e.endsWith('.test.ts'))
      .map((e) => join(dir, e));
  } catch {
    return [];
  }
}

// ─── Violation builder ────────────────────────────────────────────────────────

export function violation(
  ruleId: string,
  severity: Severity,
  filePath: string,
  message: string,
  suggestedFix: string,
  opts: { line?: number; autoFixAvailable?: boolean } = {},
): Violation {
  return {
    ruleId,
    severity,
    filePath,
    message,
    suggestedFix,
    autoFixAvailable: opts.autoFixAvailable ?? false,
    line: opts.line,
  };
}

// ─── SAM template helpers ─────────────────────────────────────────────────────

export type SamTemplate = {
  Resources?: Record<string, { Type: string; Properties?: Record<string, unknown> }>;
};

export async function readSamTemplate(projectRoot: string, samPath?: string): Promise<SamTemplate | null> {
  const templatePath = samPath ?? join(projectRoot, 'template.yaml');
  const parsed = await readYaml(templatePath);
  if (!parsed || typeof parsed !== 'object') return null;
  return parsed as SamTemplate;
}

export async function readSamTemplateDetailed(
  projectRoot: string,
  samPath?: string,
): Promise<{
  exists: boolean;
  template: SamTemplate | null;
  parseError?: string;
}> {
  const templatePath = samPath ?? join(projectRoot, 'template.yaml');
  const result = await readYamlDetailed(templatePath);
  if (!result.exists) {
    return { exists: false, template: null };
  }
  if (!result.parsed || typeof result.parsed !== 'object') {
    return { exists: true, template: null, parseError: result.parseError };
  }
  return { exists: true, template: result.parsed as SamTemplate, parseError: result.parseError };
}
