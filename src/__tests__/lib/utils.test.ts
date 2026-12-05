import { describe, it, expect } from 'vitest';
import { cn } from '@/lib/utils';

describe('cn — basic string handling', () => {
  it('returns an empty string when called with no arguments', () => {
    expect(cn()).toBe('');
  });

  it('returns a single class unchanged', () => {
    expect(cn('foo')).toBe('foo');
  });

  it('joins multiple string arguments with a space', () => {
    expect(cn('foo', 'bar', 'baz')).toBe('foo bar baz');
  });

  it('returns an empty string when called with only an empty string', () => {
    expect(cn('')).toBe('');
  });

  it('trims leading/trailing whitespace from individual arguments', () => {
    expect(cn('  foo  ', '  bar  ')).toBe('foo bar');
  });
});

describe('cn — falsy values (clsx filtering)', () => {
  it('filters out false boolean values', () => {
    expect(cn('foo', false, 'bar')).toBe('foo bar');
  });

  it('filters out null values', () => {
    expect(cn('foo', null, 'bar')).toBe('foo bar');
  });

  it('filters out undefined values', () => {
    expect(cn('foo', undefined, 'bar')).toBe('foo bar');
  });

  it('filters out empty strings', () => {
    expect(cn('foo', '', 'bar')).toBe('foo bar');
  });

  it('filters out 0 (number zero is falsy in clsx)', () => {
    expect(cn('foo', 0, 'bar')).toBe('foo bar');
  });

  it('keeps true boolean values via their associated string (object form)', () => {
    expect(cn({ foo: true })).toBe('foo');
  });

  it('filters object keys whose value is false', () => {
    expect(cn({ foo: true, bar: false })).toBe('foo');
  });

  it('filters object keys whose value is null/undefined', () => {
    expect(cn({ foo: true, bar: null, baz: undefined })).toBe('foo');
  });

  it('handles a mix of strings, booleans, null, and undefined', () => {
    expect(cn('a', false, 'b', null, 'c', undefined, 'd')).toBe('a b c d');
  });
});

describe('cn — array support (clsx)', () => {
  it('flattens an array of strings', () => {
    expect(cn(['foo', 'bar'])).toBe('foo bar');
  });

  it('flattens nested arrays of strings', () => {
    expect(cn(['foo', ['bar', ['baz']]])).toBe('foo bar baz');
  });

  it('filters falsy values inside arrays', () => {
    expect(cn(['foo', false, null, undefined, '', 'bar'])).toBe('foo bar');
  });

  it('handles mixed array + string arguments', () => {
    expect(cn('header', ['foo', 'bar'], 'footer')).toBe('header foo bar footer');
  });

  it('handles arrays of objects', () => {
    expect(cn([{ foo: true, bar: false }])).toBe('foo');
  });
});

describe('cn — object support (clsx)', () => {
  it('includes keys whose value is truthy', () => {
    expect(cn({ active: true, disabled: false })).toBe('active');
  });

  it('handles multiple object arguments', () => {
    expect(cn({ a: true }, { b: true, c: false })).toBe('a b');
  });

  it('handles mixed object + string arguments', () => {
    expect(cn('base', { active: true, disabled: false }, 'extra')).toBe('base active extra');
  });
});

describe('cn — tailwind-merge conflict resolution', () => {
  it('dedupes conflicting width utilities (last wins)', () => {
    expect(cn('px-2', 'px-4')).toBe('px-4');
  });

  it('dedupes conflicting text-color utilities (last wins)', () => {
    expect(cn('text-red-500', 'text-blue-500')).toBe('text-blue-500');
  });

  it('dedupes conflicting background-color utilities (last wins)', () => {
    expect(cn('bg-red-500', 'bg-blue-500')).toBe('bg-blue-500');
  });

  it('dedupes conflicting margin utilities (last wins)', () => {
    expect(cn('m-2', 'm-4')).toBe('m-4');
  });

  it('preserves non-conflicting utilities', () => {
    expect(cn('p-2', 'px-4', 'text-white')).toBe('p-2 px-4 text-white');
  });

  it('handles conflicting utilities passed via object form', () => {
    expect(cn({ 'px-2': true }, { 'px-4': true })).toBe('px-4');
  });

  it('handles conflicting utilities passed via array form', () => {
    expect(cn(['px-2', 'px-4'])).toBe('px-4');
  });

  it('handles a mix of conflicting + non-conflicting utilities', () => {
    expect(cn('p-4', 'bg-red-500', 'p-8', 'text-white')).toBe('bg-red-500 p-8 text-white');
  });

  it('preserves the order of non-conflicting utilities after deduplication', () => {
    expect(cn('flex', 'items-center', 'justify-center', 'flex-col')).toBe(
      'flex items-center justify-center flex-col'
    );
  });

  it('removes the earlier conflicting class when args are in object form', () => {
    expect(cn({ 'text-red-500': true, 'text-blue-500': true })).toBe('text-blue-500');
  });
});

describe('cn — type safety / input acceptance', () => {
  it('accepts ClassValue-typed inputs (strings, arrays, objects, booleans, null, undefined)', () => {
    const result = cn(
      'string',
      false,
      null,
      undefined,
      ['array', 'of', 'strings'],
      { object: true, key: false },
      ['nested', ['array']],
    );
    expect(typeof result).toBe('string');
    expect(result).toContain('string');
    expect(result).toContain('array');
    expect(result).toContain('of');
    expect(result).toContain('strings');
    expect(result).toContain('nested');
    expect(result).toContain('object');
  });
});

describe('cn — real-world usage', () => {
  it('builds a button className with variant + size + custom', () => {
    const result = cn(
      'inline-flex items-center justify-center rounded-md text-sm font-medium',
      'bg-primary text-primary-foreground hover:bg-primary/90',
      'h-10 px-4 py-2',
      'custom-extra'
    );
    expect(result).toContain('inline-flex');
    expect(result).toContain('bg-primary');
    expect(result).toContain('h-10');
    expect(result).toContain('custom-extra');
  });

  it('builds a conditional className based on state', () => {
    const isActive = true;
    const isDisabled = false;
    const result = cn(
      'base-button',
      isActive && 'active',
      isDisabled && 'disabled',
      'final-class'
    );
    expect(result).toBe('base-button active final-class');
  });

  it('overrides the default padding with a larger padding', () => {
    const result = cn('p-2', 'p-8');
    expect(result).toBe('p-8');
  });

  it('handles a complex component composition', () => {
    const result = cn(
      'card',
      'p-4',
      { 'shadow-lg': true, 'shadow-none': false },
      ['border', 'rounded-lg'],
      'hover:shadow-xl'
    );
    expect(result).toBe('card p-4 shadow-lg border rounded-lg hover:shadow-xl');
  });
});
