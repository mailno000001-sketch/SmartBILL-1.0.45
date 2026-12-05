import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, fireEvent } from '@testing-library/react';
import { DateInput } from '@/components/Common/DateInput';

afterEach(() => {
  vi.restoreAllMocks();
});

function renderDate(props: Partial<Parameters<typeof DateInput>[0]> = {}) {
  const onChange = props.onChange ?? vi.fn();
  const utils = render(
    <DateInput value="" onChange={onChange} {...props} />,
  );
  const input = utils.container.querySelector('input') as HTMLInputElement;
  return { ...utils, input, onChange };
}

function typeDigits(
  input: HTMLInputElement,
  digits: string,
) {
  let current = input.value;
  for (const ch of digits) {
    current += ch;
    fireEvent.change(input, { target: { value: current } });
  }
}

describe('DateInput — 8-digit typing (smart-year must not hijack)', () => {
  it('typing the full 8-digit "27032025" yields "27/03/2025" (not the hijacked 2020)', () => {
    const { input, onChange } = renderDate();
    typeDigits(input, '27032025');
    expect(input.value).toBe('27/03/2025');
    expect(onChange).toHaveBeenLastCalledWith('2025-03-27');
  });

  it('a year starting "19" also works: typing "27031947" yields "27/03/1947"', () => {
    const { input, onChange } = renderDate();
    typeDigits(input, '27031947');
    expect(input.value).toBe('27/03/1947');
    expect(onChange).toHaveBeenLastCalledWith('1947-03-27');
  });

  it('the 6-digit smart-year expansion still fires visibly (27/03/2020 mid-typing)', () => {
    const { input, onChange } = renderDate();
    typeDigits(input, '270320');
    expect(input.value).toBe('27/03/2020');
    expect(onChange).toHaveBeenLastCalledWith('2020-03-27');
  });
});

describe('DateInput — 6-digit smart year', () => {
  it('typing "270325" expands to "27/03/2025" (yy < 70 → 20yy)', () => {
    const { input, onChange } = renderDate();
    typeDigits(input, '270325');
    expect(input.value).toBe('27/03/2025');
    expect(onChange).toHaveBeenLastCalledWith('2025-03-27');
  });

  it('yy ≥ 70 maps to 19yy: typing "010170" expands to "01/01/1970"', () => {
    const { input, onChange } = renderDate();
    typeDigits(input, '010170');
    expect(input.value).toBe('01/01/1970');
    expect(onChange).toHaveBeenLastCalledWith('1970-01-01');
  });

  it('an INVALID 6-digit date does not expand (stays a 6-digit partial)', () => {
    const { input, onChange } = renderDate();
    typeDigits(input, '320320');
    expect(input.value).toBe('32/03/20');
    expect(onChange).toHaveBeenLastCalledWith('');
  });

  it('pasting exactly 6 digits ("270325") also fires smart year', () => {
    const { input, onChange } = renderDate();
    fireEvent.change(input, { target: { value: '270325' } });
    expect(input.value).toBe('27/03/2025');
    expect(onChange).toHaveBeenLastCalledWith('2025-03-27');
  });
});

describe('DateInput — backspace does not re-fire smart year', () => {
  it('deleting from 7 digits to 6 keeps the 6-digit partial (no re-expansion)', () => {
    const { input, onChange } = renderDate();
    typeDigits(input, '2703202');
    expect(input.value).toBe('27/03/202');
    fireEvent.change(input, { target: { value: '27/03/20' } });
    expect(input.value).toBe('27/03/20');
    expect(onChange).toHaveBeenLastCalledWith('');
    fireEvent.change(input, { target: { value: '27/03/202' } });
    fireEvent.change(input, { target: { value: '27/03/2025' } });
    expect(input.value).toBe('27/03/2025');
    expect(onChange).toHaveBeenLastCalledWith('2025-03-27');
  });

  it('backspacing the auto-expanded date (8 → 7 → 6 digits) never re-expands', () => {
    const { input } = renderDate();
    typeDigits(input, '270325');
    expect(input.value).toBe('27/03/2025');
    fireEvent.change(input, { target: { value: '27/03/202' } });
    expect(input.value).toBe('27/03/202');
    fireEvent.change(input, { target: { value: '27/03/20' } });
    expect(input.value).toBe('27/03/20');
  });
});

describe('DateInput — paste of a full date', () => {
  it('pasting "27/03/2025" keeps the full date', () => {
    const { input, onChange } = renderDate();
    fireEvent.change(input, { target: { value: '27/03/2025' } });
    expect(input.value).toBe('27/03/2025');
    expect(onChange).toHaveBeenLastCalledWith('2025-03-27');
  });

  it('pasting an ISO "2025-03-27" converts to "27/03/2025"', () => {
    const { input, onChange } = renderDate();
    fireEvent.change(input, { target: { value: '2025-03-27' } });
    expect(input.value).toBe('27/03/2025');
    expect(onChange).toHaveBeenLastCalledWith('2025-03-27');
  });
});

describe('DateInput — partial typing formats progressively', () => {
  it('auto-inserts slashes after the day and the month', () => {
    const { input } = renderDate();
    fireEvent.change(input, { target: { value: '27' } });
    expect(input.value).toBe('27');
    fireEvent.change(input, { target: { value: '2703' } });
    expect(input.value).toBe('27/03');
    fireEvent.change(input, { target: { value: '27032' } });
    expect(input.value).toBe('27/03/2');
  });

  it('emits onChange("") while incomplete and the ISO once complete', () => {
    const { input, onChange } = renderDate();
    typeDigits(input, '2703');
    expect(onChange).toHaveBeenLastCalledWith('');
    typeDigits(input, '2025');
    expect(onChange).toHaveBeenLastCalledWith('2025-03-27');
  });
});
