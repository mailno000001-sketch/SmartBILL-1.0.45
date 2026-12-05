import { describe, it, expect } from 'vitest';
import { computeScore, scoreToStatus } from '@/engines/diagnostics';
import type { DiagnosticsIssue } from '@/engines/diagnostics/types';

function issue(severity: DiagnosticsIssue['severity']): DiagnosticsIssue {
  return {
    id: `test-${severity}`,
    code: 'MATH_LOCK_DRIFT',
    severity,
    category: 'math',
    title: 't',
    detail: 'd',
    detectedAt: 0,
    repairable: true,
  };
}

describe('computeScore', () => {
  it('scores 100 with no issues', () => {
    expect(computeScore([])).toBe(100);
  });

  it('deducts per severity weight', () => {
    expect(computeScore([issue('critical')])).toBe(85);
    expect(computeScore([issue('error')])).toBe(92);
    expect(computeScore([issue('warning')])).toBe(97);
    expect(computeScore([issue('info')])).toBe(99.5);
  });

  it('sums across severities', () => {
    expect(computeScore([issue('critical'), issue('error'), issue('warning'), issue('info')])).toBe(73.5);
  });

  it('floors at 0 for a disaster dataset', () => {
    const many: DiagnosticsIssue[] = Array.from({ length: 20 }, () => issue('critical'));
    expect(computeScore(many)).toBe(0);
  });
});

describe('scoreToStatus', () => {
  it('maps the bands', () => {
    expect(scoreToStatus(100)).toBe('excellent');
    expect(scoreToStatus(90)).toBe('excellent');
    expect(scoreToStatus(89.9)).toBe('good');
    expect(scoreToStatus(75)).toBe('good');
    expect(scoreToStatus(74.9)).toBe('fair');
    expect(scoreToStatus(50)).toBe('fair');
    expect(scoreToStatus(49.9)).toBe('poor');
    expect(scoreToStatus(0)).toBe('poor');
  });

  it('caps at "good" when critical/error issues exist (never a false excellent)', () => {
    expect(scoreToStatus(100, true)).toBe('good');
    expect(scoreToStatus(92, true)).toBe('good');
    expect(scoreToStatus(80, true)).toBe('good');
    expect(scoreToStatus(70, true)).toBe('fair');
    expect(scoreToStatus(30, true)).toBe('poor');
    expect(scoreToStatus(92)).toBe('excellent');
  });
});
