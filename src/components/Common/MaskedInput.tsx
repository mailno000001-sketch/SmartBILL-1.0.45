'use client';

import { useId, useState, type ChangeEvent } from 'react';
import { cn } from '@/lib/utils';

export type InputMask =
  | 'gstin'
  | 'pan'
  | 'udyam'
  | 'phone'
  | 'ifsc'
  | 'bank-account'
  | 'pincode';

export interface MaskedInputProps {
  mask: InputMask;
  value: string;
  onChange: (_value: string) => void;
  onBlur?: () => void;
  placeholder?: string;
  ariaLabel?: string;
  className?: string;
  required?: boolean;
  error?: boolean;
}

export function validateGstinChecksum(gstin: string): boolean {
  if (!gstin || gstin.length !== 15) return false;
  const first14 = gstin.slice(0, 14);
  let sum = 0;
  for (let i = 0; i < 14; i++) {
    const c = first14[i];
    let value: number;
    if (c >= '0' && c <= '9') {
      value = c.charCodeAt(0) - '0'.charCodeAt(0);
    } else if (c >= 'A' && c <= 'Z') {
      value = c.charCodeAt(0) - 'A'.charCodeAt(0) + 10;
    } else {
      return false;
    }
    const factor = i % 2 === 0 ? 2 : 1;
    const product = value * factor;
    const digitSum = product < 10 ? product : Math.floor(product / 10) + (product % 10);
    sum += digitSum;
  }
  const checksum = (10 - (sum % 10)) % 10;
  const lastChar = gstin[14];
  if (lastChar >= '0' && lastChar <= '9') {
    return lastChar.charCodeAt(0) - '0'.charCodeAt(0) === checksum;
  }
  return false;
}

function transformGstin(v: string): string {
  const cleaned = v.toUpperCase().replace(/[^0-9A-Z]/g, '');
  const result: string[] = [];
  for (let i = 0; i < cleaned.length && result.length < 15; i++) {
    const c = cleaned[i];
    const pos = result.length;
    if (pos <= 1) {
      if (c >= '0' && c <= '9') result.push(c);
    } else if (pos <= 6) {
      if (c >= 'A' && c <= 'Z') result.push(c);
    } else if (pos <= 10) {
      if (c >= '0' && c <= '9') result.push(c);
    } else if (pos === 11) {
      if (c >= 'A' && c <= 'Z') result.push(c);
    } else if (pos === 12) {
      if ((c >= '0' && c <= '9') || (c >= 'A' && c <= 'Z')) result.push(c);
    } else if (pos === 13) {
      if (c === 'Z') {
        result.push('Z');
      } else if ((c >= '0' && c <= '9') || (c >= 'A' && c <= 'Z')) {
        result.push('Z');
        if (result.length < 15) result.push(c);
      }
    } else if (pos === 14) {
      if ((c >= '0' && c <= '9') || (c >= 'A' && c <= 'Z')) result.push(c);
    }
  }
  return result.join('');
}

function transformPan(v: string): string {
  const cleaned = v.toUpperCase().replace(/[^0-9A-Z]/g, '');
  const result: string[] = [];
  for (let i = 0; i < cleaned.length && result.length < 10; i++) {
    const c = cleaned[i];
    const pos = result.length;
    if (pos <= 4) {
      if (c >= 'A' && c <= 'Z') result.push(c);
    } else if (pos <= 8) {
      if (c >= '0' && c <= '9') result.push(c);
    } else if (pos === 9) {
      if (c >= 'A' && c <= 'Z') result.push(c);
    }
  }
  return result.join('');
}

function transformUdyam(v: string): string {
  const cleaned = v.toUpperCase().replace(/[^0-9A-Z-]/g, '');
  const lowerCleaned = cleaned.toLowerCase();
  if (lowerCleaned.length > 0 && lowerCleaned.length <= 6 && 'udyam-'.startsWith(lowerCleaned)) {
    return cleaned;
  }
  if (cleaned.startsWith('UDYAM') && !cleaned.startsWith('UDYAM-')) {
    const rest = cleaned.slice(5).replace(/^-+/, '');
    return ('UDYAM-' + rest).slice(0, 19);
  }
  if (cleaned.startsWith('UDYAM-')) {
    return cleaned.slice(0, 19);
  }
  return ('UDYAM-' + cleaned.replace(/^-+/, '')).slice(0, 19);
}

function transformPhone(v: string): string {
  const digits = v.replace(/[^0-9]/g, '').slice(0, 12);
  if (digits.length === 10) {
    return `${digits.slice(0, 5)} ${digits.slice(5)}`;
  }
  if (digits.length === 11 && digits.startsWith('0')) {
    return `0 ${digits.slice(1, 6)} ${digits.slice(6)}`;
  }
  if (digits.length === 12 && digits.startsWith('91')) {
    return `+91 ${digits.slice(2, 7)} ${digits.slice(7)}`;
  }
  return digits;
}

function transformIfsc(v: string): string {
  const cleaned = v.toUpperCase().replace(/[^0-9A-Z]/g, '');
  const result: string[] = [];
  for (let i = 0; i < cleaned.length && result.length < 11; i++) {
    const c = cleaned[i];
    const pos = result.length;
    if (pos <= 3) {
      if (c >= 'A' && c <= 'Z') result.push(c);
    } else if (pos === 4) {
      if (c === '0') {
        result.push('0');
      } else if (c >= '0' && c <= '9') {
        result.push('0');
        if (result.length < 11) result.push(c);
      }
    } else {
      if ((c >= '0' && c <= '9') || (c >= 'A' && c <= 'Z')) result.push(c);
    }
  }
  return result.join('');
}

const maskConfigs: Record<
  InputMask,
  {
    pattern: RegExp;
    transform: (_v: string) => string;
    maxLength: number;
    placeholder: string;
  }
> = {
  gstin: {
    pattern: /^[0-9A-Z]{0,15}$/,
    transform: transformGstin,
    maxLength: 15,
    placeholder: '27AAACA1234A1Z5',
  },
  pan: {
    pattern: /^[0-9A-Z]{0,10}$/,
    transform: transformPan,
    maxLength: 10,
    placeholder: 'AAACA1234A',
  },
  udyam: {
    pattern: /^[0-9A-Z-]{0,19}$/,
    transform: transformUdyam,
    maxLength: 19,
    placeholder: 'UDYAM-MH-12-3456789',
  },
  phone: {
    pattern: /^[+0-9 ]{0,15}$/,
    transform: transformPhone,
    maxLength: 15,
    placeholder: '+91 98765 43210',
  },
  ifsc: {
    pattern: /^[0-9A-Z]{0,11}$/,
    transform: transformIfsc,
    maxLength: 11,
    placeholder: 'HDFC0001234',
  },
  'bank-account': {
    pattern: /^[0-9]{0,18}$/,
    transform: (v) => v.replace(/[^0-9]/g, ''),
    maxLength: 18,
    placeholder: '0000000000000000',
  },
  pincode: {
    pattern: /^[0-9]{0,6}$/,
    transform: (v) => v.replace(/[^0-9]/g, ''),
    maxLength: 6,
    placeholder: '440001',
  },
};

export function MaskedInput({
  mask,
  value,
  onChange,
  onBlur,
  placeholder,
  ariaLabel,
  className,
  required,
  error,
}: MaskedInputProps) {
  const config = maskConfigs[mask];
  const [checksumError, setChecksumError] = useState(false);
  const errorId = useId();

  const handleChange = (e: ChangeEvent<HTMLInputElement>) => {
    const raw = e.target.value;
    const formatted = config.transform(raw);
    if (config.pattern.test(formatted) || formatted === '') {
      onChange(formatted);
      if (mask === 'gstin') {
        if (formatted.length === 15) {
          setChecksumError(!validateGstinChecksum(formatted));
        } else if (checksumError) {
          setChecksumError(false);
        }
      }
    }
  };

  const hasError = error || checksumError;

  return (
    <>
      <input
        type="text"
        value={value}
        onChange={handleChange}
        onBlur={onBlur}
        placeholder={placeholder ?? config.placeholder}
        maxLength={config.maxLength}
        aria-label={ariaLabel}
        aria-required={required}
        aria-invalid={hasError}
        aria-describedby={checksumError ? errorId : undefined}
        inputMode={mask === 'phone' || mask === 'bank-account' || mask === 'pincode' ? 'numeric' : 'text'}
        className={cn(
          'input-field',
          hasError && 'border-destructive focus-visible:outline-destructive',
          className
        )}
        style={{
          textTransform: mask === 'gstin' || mask === 'pan' || mask === 'udyam' || mask === 'ifsc' ? 'uppercase' : 'none',
          fontFamily: mask === 'gstin' || mask === 'pan' || mask === 'udyam' || mask === 'ifsc' || mask === 'bank-account' ? 'var(--font-mono)' : undefined,
          letterSpacing: mask === 'gstin' || mask === 'pan' || mask === 'ifsc' ? '0.05em' : undefined,
        }}
      />
      {checksumError && (
        <p id={errorId} className="text-xs text-destructive mt-1">Invalid GSTIN checksum</p>
      )}
    </>
  );
}
