import { describe, it, expect } from 'vitest';
import { getV, extractNum, sanitizeAIString, extractJSON } from '@/utils/ai-extraction';

describe('getV', () => {
  it('returns value for an exact key match', () => {
    expect(getV({ name: 'Alice' }, ['name'])).toBe('Alice');
  });

  it('returns value for a case-insensitive key match', () => {
    expect(getV({ Name: 'Bob' }, ['name'])).toBe('Bob');
    expect(getV({ NAME: 'Carol' }, ['name'])).toBe('Carol');
  });

  it('returns the first matching key from the targetKeys list', () => {
    expect(getV({ buyer: 'Buyer Co' }, ['customer', 'buyer'])).toBe('Buyer Co');
  });

  it('returns undefined for missing key', () => {
    expect(getV({ foo: 'bar' }, ['missing'])).toBeUndefined();
  });

  it('returns undefined for null/undefined obj', () => {
    expect(getV(null, ['name'])).toBeUndefined();
    expect(getV(undefined, ['name'])).toBeUndefined();
  });

  it('treats empty string as missing (returns undefined)', () => {
    expect(getV({ name: '' }, ['name'])).toBeUndefined();
  });

  it('treats null value as missing (returns undefined)', () => {
    expect(getV({ name: null }, ['name'])).toBeUndefined();
  });

  it('returns 0 (falsy but valid) when value is 0', () => {
    expect(getV({ amount: 0 }, ['amount'])).toBe(0);
  });

  it('returns false when value is false', () => {
    expect(getV({ flag: false }, ['flag'])).toBe(false);
  });

  it('returns nested objects/arrays as-is', () => {
    const arr = [1, 2, 3];
    expect(getV({ items: arr }, ['items'])).toBe(arr);
  });
});

describe('extractNum', () => {
  it('returns the number for numeric input', () => {
    expect(extractNum(42)).toBe(42);
    expect(extractNum(3.14)).toBe(3.14);
  });

  it('returns default for null/undefined/empty', () => {
    expect(extractNum(null)).toBe(0);
    expect(extractNum(undefined)).toBe(0);
    expect(extractNum('')).toBe(0);
    expect(extractNum(null, 99)).toBe(99);
  });

  it('parses numeric strings', () => {
    expect(extractNum('123')).toBe(123);
    expect(extractNum('3.14')).toBe(3.14);
  });

  it('strips non-numeric characters from strings (but keeps leading dot — known quirk)', () => {
    expect(extractNum('₹1,234.56')).toBe(1234.56);
    expect(extractNum('qty: 10 units')).toBe(10);
  });

  it('returns default for strings with multiple decimal points', () => {
    expect(extractNum('1.2.3')).toBe(0);
    expect(extractNum('1.2.3', 99)).toBe(99);
  });

  it('rejects misplaced minus signs (not at start) — falls back to default', () => {
    expect(extractNum('12-34')).toBe(0);
    expect(extractNum('12-34', 99)).toBe(99);
  });

  it('allows leading minus when minValue is negative', () => {
    expect(extractNum('-100', 0, -1000)).toBe(-100);
  });

  it('clamps to minValue (default 0 — non-negative)', () => {
    expect(extractNum('-50')).toBe(0);
    expect(extractNum('-50', 0, -100)).toBe(-50);
  });

  it('returns default for non-numeric strings', () => {
    expect(extractNum('not-a-number')).toBe(0);
    expect(extractNum('abc', 7)).toBe(7);
  });

  it('returns NaN for NaN input (number bypass — returns NaN, not default)', () => {
    expect(extractNum(NaN)).toBe(NaN);
    expect(extractNum(NaN, 42)).toBe(NaN);
  });
});

describe('sanitizeAIString', () => {
  it('returns empty string for non-string input', () => {
    expect(sanitizeAIString(null as unknown as string)).toBe('');
    expect(sanitizeAIString(undefined as unknown as string)).toBe('');
    expect(sanitizeAIString(123 as unknown as string)).toBe('');
  });

  it('returns empty string for empty input', () => {
    expect(sanitizeAIString('')).toBe('');
  });

  it('strips HTML tags', () => {
    expect(sanitizeAIString('<script>alert(1)</script>')).toBe('alert(1)');
    expect(sanitizeAIString('<b>hello</b>')).toBe('hello');
  });

  it('escapes & to &amp;', () => {
    expect(sanitizeAIString('Tom & Jerry')).toBe('Tom &amp; Jerry');
  });

  it('escapes " to &quot;', () => {
    expect(sanitizeAIString('say "hi"')).toBe('say &quot;hi&quot;');
  });

  it('escapes \' to &#39;', () => {
    expect(sanitizeAIString("it's")).toBe('it&#39;s');
  });

  it('escapes & FIRST to avoid double-escaping', () => {
    const r = sanitizeAIString('&"\'');
    expect(r).toBe('&amp;&quot;&#39;');
  });

  it('truncates to maxLen', () => {
    expect(sanitizeAIString('abcdefghij', 5)).toBe('abcde');
  });

  it('default maxLen is 5000', () => {
    const long = 'a'.repeat(6000);
    expect(sanitizeAIString(long).length).toBe(5000);
  });
});

describe('extractJSON', () => {
  it('extracts a JSON object from surrounding text', () => {
    const text = 'Here is the data: {"name": "Alice", "age": 30} thanks.';
    expect(extractJSON(text)).toBe('{"name": "Alice", "age": 30}');
  });

  it('extracts a JSON array', () => {
    const text = 'prefix [1, 2, 3] suffix';
    expect(extractJSON(text)).toBe('[1, 2, 3]');
  });

  it('extracts nested objects', () => {
    const text = 'data {"a": {"b": {"c": 1}}} end';
    expect(extractJSON(text)).toBe('{"a": {"b": {"c": 1}}}');
  });

  it('handles strings containing braces', () => {
    const text = '{"desc": "has } and { inside"}';
    expect(extractJSON(text)).toBe(text);
  });

  it('handles escaped quotes inside strings', () => {
    const text = '{"q": "say \\"hi\\""}';
    expect(extractJSON(text)).toBe(text);
  });

  it('strips ```json markdown fences', () => {
    const text = '```json\n{"a": 1}\n```';
    expect(extractJSON(text)).toBe('{"a": 1}');
  });

  it('strips plain ``` fences', () => {
    const text = '```\n{"a": 1}\n```';
    expect(extractJSON(text)).toBe('{"a": 1}');
  });

  it('returns the input unchanged when no JSON found', () => {
    const text = 'no json here';
    expect(extractJSON(text)).toBe(text);
  });

  it('returns the FIRST balanced JSON when multiple are present', () => {
    const text = '{"a": 1} and {"b": 2}';
    expect(extractJSON(text)).toBe('{"a": 1}');
  });

  it('handles empty string input', () => {
    expect(extractJSON('')).toBe('');
  });

  it('handles arrays with nested objects', () => {
    const text = 'data [{"x": 1}, {"y": 2}] end';
    expect(extractJSON(text)).toBe('[{"x": 1}, {"y": 2}]');
  });

  it('handles strings with backslash escapes', () => {
    const text = '{"path": "C:\\\\Users\\\\test"}';
    expect(extractJSON(text)).toBe(text);
  });
});
