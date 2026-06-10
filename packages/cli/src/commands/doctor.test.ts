import { describe, expect, test } from '@jest/globals';
import {
  buildDoctorCommand,
  evaluateDoctorExitCode,
  renderDoctorText,
  type DoctorCheckResult,
} from './doctor.js';

describe('buildDoctorCommand', () => {
  test('registers doctor command with expected options', () => {
    const command = buildDoctorCommand();
    expect(command.name()).toBe('doctor');
    expect(command.options.find((option) => option.long === '--path')).toBeDefined();
    expect(command.options.find((option) => option.long === '--json')).toBeDefined();
  });
});

describe('evaluateDoctorExitCode', () => {
  test('returns 0 when no check failed', () => {
    const checks: DoctorCheckResult[] = [
      { id: 'a', name: 'A', status: 'pass', details: 'ok' },
      { id: 'b', name: 'B', status: 'warn', details: 'warn' },
    ];
    expect(evaluateDoctorExitCode(checks)).toBe(0);
  });

  test('returns 1 when at least one check failed', () => {
    const checks: DoctorCheckResult[] = [
      { id: 'a', name: 'A', status: 'pass', details: 'ok' },
      { id: 'b', name: 'B', status: 'fail', details: 'fail' },
    ];
    expect(evaluateDoctorExitCode(checks)).toBe(1);
  });
});

describe('renderDoctorText', () => {
  test('includes summary, check names, hints section, and status', () => {
    const checks: DoctorCheckResult[] = [
      { id: 'a', name: 'Node.js >= 20', status: 'pass', details: 'Detected v20.0.0' },
      {
        id: 'b',
        name: 'genesis.config.yml present',
        status: 'fail',
        details: 'missing',
        hint: 'Run genesis config init',
      },
    ];
    const output = renderDoctorText(checks, 1);

    expect(output).toContain('Doctor found blocking issues.');
    expect(output).toContain('Environment Checks');
    expect(output).toContain('Node.js >= 20');
    expect(output).toContain('genesis.config.yml present');
    expect(output).toContain('Hints');
    expect(output).toContain('Run genesis config init');
  });
});
