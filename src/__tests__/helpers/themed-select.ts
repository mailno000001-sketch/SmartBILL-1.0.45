
import { fireEvent, screen } from '@testing-library/react';
import { expect } from 'vitest';

function norm(s: string | null): string {
  return (s ?? '').replace(/\s+/g, ' ').trim();
}

export function getSelect(name?: string | RegExp): HTMLElement {
  return screen.getByRole(
    'combobox',
    name === undefined ? undefined : { name },
  );
}

export function getAllSelects(): HTMLElement[] {
  return screen.getAllByRole('combobox');
}

export function openSelect(trigger: HTMLElement): void {
  if (trigger.getAttribute('aria-expanded') === 'true') return;
  fireEvent.click(trigger);
}

export function closeSelect(trigger: HTMLElement): void {
  if (trigger.getAttribute('aria-expanded') !== 'true') return;
  fireEvent.keyDown(trigger, { key: 'Escape' });
}

export function getSelectValue(trigger: HTMLElement): string {
  return trigger.getAttribute('data-value') ?? '';
}

export function getSelectLabel(trigger: HTMLElement): string {
  return norm(trigger.querySelector('.tselect-value')?.textContent ?? null);
}

export function isSelectDisabled(trigger: HTMLElement): boolean {
  return (
    (trigger as HTMLButtonElement).disabled === true ||
    trigger.getAttribute('aria-disabled') === 'true'
  );
}

export function getSelectOptions(
  trigger: HTMLElement,
): Array<{ value: string; label: string; disabled: boolean; el: HTMLElement }> {
  openSelect(trigger);
  const els = screen.getAllByRole('option');
  const entries = els.map((el) => ({
    value: el.getAttribute('data-value') ?? '',
    label: norm(el.textContent ?? null),
    disabled:
      el.getAttribute('aria-disabled') === 'true' ||
      el.classList.contains('is-disabled'),
    el: el as HTMLElement,
  }));
  closeSelect(trigger);
  return entries;
}

export function selectOptionByValue(trigger: HTMLElement, value: string): void {
  openSelect(trigger);
  const opts = screen.getAllByRole('option');
  const opt = opts.find((el) => el.getAttribute('data-value') === value);
  if (!opt) {
    const available = opts
      .map((el) => el.getAttribute('data-value'))
      .join(', ');
    throw new Error(
      `ThemedSelect: no option with data-value "${value}". Available: [${available}]`,
    );
  }
  fireEvent.click(opt);
}

export function selectOptionByLabel(
  trigger: HTMLElement,
  label: string | RegExp,
): void {
  openSelect(trigger);
  const opts = screen.getAllByRole('option');
  const matches = (text: string): boolean =>
    typeof label === 'string' ? text === label : label.test(text);
  const opt = opts.find((el) => matches(norm(el.textContent ?? null)));
  if (!opt) {
    const available = opts
      .map((el) => norm(el.textContent ?? null))
      .join(', ');
    throw new Error(
      `ThemedSelect: no option with label "${String(label)}". Available: [${available}]`,
    );
  }
  fireEvent.click(opt);
}

export function expectSelectValue(trigger: HTMLElement, value: string): void {
  expect(getSelectValue(trigger)).toBe(value);
}
