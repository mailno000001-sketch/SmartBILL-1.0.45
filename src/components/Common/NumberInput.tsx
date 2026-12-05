'use client';

import React from 'react';

export interface NumberInputProps
  extends Omit<React.InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange' | 'type'> {
  value: string | number | null | undefined;
  onChange: (_value: string) => void;
  selectOnFocus?: boolean;
}

function isZeroValue(v: string): boolean {
  const s = v.trim();
  if (s === '') return true;
  return /^0+([.,]0+)?$/.test(s);
}

export function NumberInput({
  value,
  onChange,
  onFocus,
  selectOnFocus = true,
  placeholder,
  ...rest
}: NumberInputProps) {
  const handleFocus = (e: React.FocusEvent<HTMLInputElement>) => {
    const current = value === null || value === undefined ? '' : String(value);
    if (isZeroValue(current)) {
      onChange('');
      e.target.value = '';
    } else if (selectOnFocus) {
      e.target.select();
    }
    onFocus?.(e);
  };

  return (
    <input
      {...rest}
      type="number"
      inputMode="decimal"
      value={value === null || value === undefined ? '' : value}
      onChange={(e) => onChange(e.target.value)}
      onFocus={handleFocus}
      placeholder={placeholder ?? '0'}
    />
  );
}

export default NumberInput;
