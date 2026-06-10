import { describe, test, expect } from '@jest/globals';
import { resolve } from 'path';
import { buildValidateCommand, validateProject } from './validate.js';
import { JsonFormatter } from '../output/json-formatter.js';
import { TextFormatter } from '../output/text-formatter.js';
import { AdoFormatter } from '../output/ado-formatter.js';
import type { ValidationResult } from '@genesis/engine';

function getArchitectureFixture(name: string): string {
  return resolve(
    process.cwd(),
    '../standards-core/src/rules/architecture/__fixtures__',
    name,
  );
}

describe('buildValidateCommand', () => {
  test('registers validate command with expected options', () => {
    const command = buildValidateCommand();
    expect(command.name()).toBe('validate');
    expect(command.options.find((o: { long?: string }) => o.long === '--format')).toBeDefined();
    expect(command.options.find((o: { long?: string }) => o.long === '--fail-on')).toBeDefined();
    expect(command.options.find((o: { long?: string }) => o.long === '--rule')).toBeDefined();
    expect(command.options.find((o: { long?: string }) => o.long === '--fix')).toBeUndefined();
    expect(command.options.find((o: { long?: string }) => o.long === '--cache')).toBeUndefined();
    expect(command.options.find((o: { long?: string }) => o.long === '--no-color')).toBeDefined();
  });
});

describe('formatters', () => {
  const result: ValidationResult = {
    violations: [
      {
        ruleId: 'ARCH-001',
        severity: 'error',
        filePath: 'src/index.ts',
        line: 1,
        message: 'Missing @its/chassislibs dependency.',
        suggestedFix: 'Add @its/chassislibs to dependencies in package.json.',
        autoFixAvailable: true,
      },
    ],
    score: 72,
    rulesRun: 45,
    rulesSkipped: 0,
    rulesNotApplicable: 0,
    projectType: 'service',
    durationMs: 200,
  };

  test('json formatter renders result as pretty JSON', () => {
    const formatter = new JsonFormatter();
    const output = formatter.format(result);
    const parsed = JSON.parse(output) as ValidationResult;
    expect(parsed).toEqual(result);
  });

  test('text formatter includes grouped file headings, violation details, and summary block', () => {
    const formatter = new TextFormatter();
    const output = formatter.format(result);
    expect(output).toContain('src/index.ts');
    expect(output).toContain('ARCH-001');
    expect(output).toContain('genesis fix --rule ARCH-001');
    expect(output).toContain('72/100');
    expect(output).toContain('1 errors, 0 warnings');
    expect(output).toContain('45 run');
  });

  test('text formatter plain output matches snapshot', () => {
    const formatter = new TextFormatter({ decorate: false });
    expect(formatter.format(result)).toMatchSnapshot();
  });

  test('ado formatter output is byte-identical to expected Azure DevOps command payload', () => {
    const formatter = new AdoFormatter();
    const output = formatter.format(result);
    const expected = [
      '##vso[task.logissue type=error;sourcepath=src/index.ts;linenumber=1]ARCH-001: Missing @its/chassislibs dependency.',
      '##vso[task.setvariable variable=GENESIS_SCORE]72',
      '##vso[task.complete result=SucceededWithIssues]1 errors, 0 warnings',
    ].join('\n');
    expect(output).toBe(expected);
  });
});

describe('validateProject', () => {
  test('returns clean result for ARCH-001 compliant fixture when filtering to ARCH-001', async () => {
    const compliantPath = getArchitectureFixture('arch001-valid');
    const output = await validateProject({
      projectRoot: compliantPath,
      format: 'json',
      failOn: 'error',
      ruleIds: ['ARCH-001'],
    });

    expect(output.result.violations).toHaveLength(0);
    expect(output.exitCode).toBe(0);
  });

  test('returns violation for ARCH-001 non-compliant fixture when filtering to ARCH-001', async () => {
    const invalidPath = getArchitectureFixture('arch001-missing');
    const output = await validateProject({
      projectRoot: invalidPath,
      format: 'json',
      failOn: 'error',
      ruleIds: ['ARCH-001'],
    });

    expect(output.result.violations.length).toBeGreaterThan(0);
    expect(output.result.violations[0]?.ruleId).toBe('ARCH-001');
    expect(output.exitCode).toBe(1);
  });

  test('throws when provided --rule filters do not match any loaded rules', async () => {
    const compliantPath = getArchitectureFixture('arch001-valid');
    await expect(
      validateProject({
        projectRoot: compliantPath,
        format: 'json',
        failOn: 'error',
        ruleIds: ['DOES-NOT-EXIST'],
      }),
    ).rejects.toThrow('No rules matched');
  });
});
