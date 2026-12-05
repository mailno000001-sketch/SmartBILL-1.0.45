import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { MaskedInput, validateGstinChecksum } from '@/components/Common/MaskedInput';

afterEach(() => {
  vi.restoreAllMocks();
});

function renderMasked(props: Parameters<typeof MaskedInput>[0]) {
  const onChange = props.onChange ?? vi.fn();
  const ariaLabel = props.ariaLabel ?? 'test-input';
  const utils = render(
    <MaskedInput {...props} ariaLabel={ariaLabel} onChange={onChange} />,
  );
  const input = utils.getByLabelText(ariaLabel) as HTMLInputElement;
  return { ...utils, input, onChange };
}

describe('MaskedInput — gstin mask', () => {
  it('formats a partial GSTIN by auto-inserting Z at slot 13', () => {
    const { input, onChange } = renderMasked({ mask: 'gstin', value: '', onChange: vi.fn() });
    fireEvent.change(input, { target: { value: '27AAACA1234A15' } });
    expect(onChange).toHaveBeenCalledWith('27AAACA1234A1Z5');
  });

  it('uppercases letters in the GSTIN', () => {
    const { input, onChange } = renderMasked({ mask: 'gstin', value: '', onChange: vi.fn() });
    fireEvent.change(input, { target: { value: '27aaaca1234a1z5' } });
    expect(onChange).toHaveBeenCalledWith('27AAACA1234A1Z5');
  });

  it('strips non-alphanumeric characters', () => {
    const { input, onChange } = renderMasked({ mask: 'gstin', value: '', onChange: vi.fn() });
    fireEvent.change(input, { target: { value: '27-AAACA 1234@A1Z5' } });
    expect(onChange).toHaveBeenCalledWith('27AAACA1234A1Z5');
  });

  it('enforces position-by-position structure (digits at 0-1)', () => {
    const { input, onChange } = renderMasked({ mask: 'gstin', value: '', onChange: vi.fn() });
    fireEvent.change(input, { target: { value: 'AA27AAACA1234A1Z5' } });
    expect(onChange).toHaveBeenCalledWith('27AAACA1234A1Z5');
  });

  it('caps at 15 characters', () => {
    const { input, onChange } = renderMasked({ mask: 'gstin', value: '', onChange: vi.fn() });
    fireEvent.change(input, { target: { value: '27AAACA1234A1Z5EXTRA' } });
    expect(onChange).toHaveBeenCalledWith('27AAACA1234A1Z5');
  });

  it('shows the placeholder text', () => {
    renderMasked({ mask: 'gstin', value: '', onChange: vi.fn() });
    const input = screen.getByLabelText('test-input') as HTMLInputElement;
    expect(input.placeholder).toBe('27AAACA1234A1Z5');
  });
});

describe('MaskedInput — pan mask', () => {
  it('formats a valid PAN (5 letters + 4 digits + 1 letter)', () => {
    const { input, onChange } = renderMasked({ mask: 'pan', value: '', onChange: vi.fn() });
    fireEvent.change(input, { target: { value: 'aaaca1234a' } });
    expect(onChange).toHaveBeenCalledWith('AAACA1234A');
  });

  it('uppercases letters', () => {
    const { input, onChange } = renderMasked({ mask: 'pan', value: '', onChange: vi.fn() });
    fireEvent.change(input, { target: { value: 'abcde1234f' } });
    expect(onChange).toHaveBeenCalledWith('ABCDE1234F');
  });

  it('rejects digits at letter-only positions (positions 0-4)', () => {
    const { input, onChange } = renderMasked({ mask: 'pan', value: '', onChange: vi.fn() });
    fireEvent.change(input, { target: { value: '12ABC1234F' } });
    expect(onChange).toHaveBeenCalledWith('ABCF');
  });

  it('caps at 10 characters', () => {
    const { input, onChange } = renderMasked({ mask: 'pan', value: '', onChange: vi.fn() });
    fireEvent.change(input, { target: { value: 'ABCDE1234FEXTRA' } });
    expect(onChange).toHaveBeenCalledWith('ABCDE1234F');
  });

  it('shows the PAN placeholder', () => {
    renderMasked({ mask: 'pan', value: '', onChange: vi.fn() });
    const input = screen.getByLabelText('test-input') as HTMLInputElement;
    expect(input.placeholder).toBe('AAACA1234A');
  });
});

describe('MaskedInput — udyam mask', () => {
  it('auto-prepends "UDYAM-" when the user types state-code-style input', () => {
    const { input, onChange } = renderMasked({ mask: 'udyam', value: '', onChange: vi.fn() });
    fireEvent.change(input, { target: { value: 'MH-12-3456789' } });
    expect(onChange).toHaveBeenCalledWith('UDYAM-MH-12-3456789');
  });

  it('lets the user type the prefix char-by-char', () => {
    const { input, onChange } = renderMasked({ mask: 'udyam', value: '', onChange: vi.fn() });
    fireEvent.change(input, { target: { value: 'U' } });
    expect(onChange).toHaveBeenCalledWith('U');
    fireEvent.change(input, { target: { value: 'UD' } });
    expect(onChange).toHaveBeenCalledWith('UD');
    fireEvent.change(input, { target: { value: 'UDYAM' } });
    expect(onChange).toHaveBeenCalledWith('UDYAM');
  });

  it('inserts a dash when user types "UDYAM" without dash followed by more chars', () => {
    const { input, onChange } = renderMasked({ mask: 'udyam', value: '', onChange: vi.fn() });
    fireEvent.change(input, { target: { value: 'UDYAMMH-12-3456789' } });
    expect(onChange).toHaveBeenCalledWith('UDYAM-MH-12-3456789');
  });

  it('caps at 19 chars', () => {
    const { input, onChange } = renderMasked({ mask: 'udyam', value: '', onChange: vi.fn() });
    fireEvent.change(input, { target: { value: 'UDYAM-MH-12-3456789-EXTRA-LONG' } });
    expect(((onChange as ReturnType<typeof vi.fn>).mock.calls[0][0] as string).length).toBeLessThanOrEqual(19);
  });

  it('uppercases letters and strips invalid chars', () => {
    const { input, onChange } = renderMasked({ mask: 'udyam', value: '', onChange: vi.fn() });
    fireEvent.change(input, { target: { value: 'mh-12-3456789' } });
    expect(onChange).toHaveBeenCalledWith('UDYAM-MH-12-3456789');
  });
});

describe('MaskedInput — phone mask', () => {
  it('formats a 10-digit phone as XXXXX XXXXX', () => {
    const { input, onChange } = renderMasked({ mask: 'phone', value: '', onChange: vi.fn() });
    fireEvent.change(input, { target: { value: '9876543210' } });
    expect(onChange).toHaveBeenCalledWith('98765 43210');
  });

  it('formats an 11-digit phone starting with 0', () => {
    const { input, onChange } = renderMasked({ mask: 'phone', value: '', onChange: vi.fn() });
    fireEvent.change(input, { target: { value: '09876543210' } });
    expect(onChange).toHaveBeenCalledWith('0 98765 43210');
  });

  it('formats a 12-digit phone starting with 91 (international)', () => {
    const { input, onChange } = renderMasked({ mask: 'phone', value: '', onChange: vi.fn() });
    fireEvent.change(input, { target: { value: '919876543210' } });
    expect(onChange).toHaveBeenCalledWith('+91 98765 43210');
  });

  it('strips non-digit characters', () => {
    const { input, onChange } = renderMasked({ mask: 'phone', value: '', onChange: vi.fn() });
    fireEvent.change(input, { target: { value: '+91 (987) 654-3210' } });
    expect(onChange).toHaveBeenCalledWith('+91 98765 43210');
  });

  it('caps at 12 digits', () => {
    const { input, onChange } = renderMasked({ mask: 'phone', value: '', onChange: vi.fn() });
    fireEvent.change(input, { target: { value: '9198765432109999' } });
    expect(onChange).toHaveBeenCalledWith('+91 98765 43210');
  });

  it('returns plain digits when length is between 1-9', () => {
    const { input, onChange } = renderMasked({ mask: 'phone', value: '', onChange: vi.fn() });
    fireEvent.change(input, { target: { value: '12345' } });
    expect(onChange).toHaveBeenCalledWith('12345');
  });
});

describe('MaskedInput — ifsc mask', () => {
  it('formats a valid IFSC (4 letters + 0 + 6 alphanumeric)', () => {
    const { input, onChange } = renderMasked({ mask: 'ifsc', value: '', onChange: vi.fn() });
    fireEvent.change(input, { target: { value: 'hdfc0001234' } });
    expect(onChange).toHaveBeenCalledWith('HDFC0001234');
  });

  it('auto-inserts 0 at slot 4 when user types a non-zero digit', () => {
    const { input, onChange } = renderMasked({ mask: 'ifsc', value: '', onChange: vi.fn() });
    fireEvent.change(input, { target: { value: 'HDFC5' } });
    expect(onChange).toHaveBeenCalledWith('HDFC05');
  });

  it('rejects letters at slot 4 (zero position)', () => {
    const { input, onChange } = renderMasked({ mask: 'ifsc', value: '', onChange: vi.fn() });
    fireEvent.change(input, { target: { value: 'HDFCB' } });
    expect(onChange).toHaveBeenCalledWith('HDFC');
  });

  it('caps at 11 characters', () => {
    const { input, onChange } = renderMasked({ mask: 'ifsc', value: '', onChange: vi.fn() });
    fireEvent.change(input, { target: { value: 'HDFC0001234EXTRA' } });
    expect(onChange).toHaveBeenCalledWith('HDFC0001234');
  });
});

describe('MaskedInput — bank-account mask', () => {
  it('keeps digits only', () => {
    const { input, onChange } = renderMasked({ mask: 'bank-account', value: '', onChange: vi.fn() });
    fireEvent.change(input, { target: { value: '12-34-56-78-90' } });
    expect(onChange).toHaveBeenCalledWith('1234567890');
  });

  it('does not call onChange when the input exceeds 18 digits (pattern rejects)', () => {
    const { input, onChange } = renderMasked({ mask: 'bank-account', value: '', onChange: vi.fn() });
    fireEvent.change(input, { target: { value: '1234567890123456789012' } });
    expect(onChange).not.toHaveBeenCalled();
  });

  it('accepts an 18-digit bank account number', () => {
    const { input, onChange } = renderMasked({ mask: 'bank-account', value: '', onChange: vi.fn() });
    fireEvent.change(input, { target: { value: '123456789012345678' } });
    expect(onChange).toHaveBeenCalledWith('123456789012345678');
  });
});

describe('MaskedInput — pincode mask', () => {
  it('keeps digits only', () => {
    const { input, onChange } = renderMasked({ mask: 'pincode', value: '', onChange: vi.fn() });
    fireEvent.change(input, { target: { value: '44-00-01' } });
    expect(onChange).toHaveBeenCalledWith('440001');
  });

  it('does not call onChange when the input exceeds 6 digits (pattern rejects)', () => {
    const { input, onChange } = renderMasked({ mask: 'pincode', value: '', onChange: vi.fn() });
    fireEvent.change(input, { target: { value: '440001999' } });
    expect(onChange).not.toHaveBeenCalled();
  });

  it('accepts a 6-digit pincode', () => {
    const { input, onChange } = renderMasked({ mask: 'pincode', value: '', onChange: vi.fn() });
    fireEvent.change(input, { target: { value: '440001' } });
    expect(onChange).toHaveBeenCalledWith('440001');
  });
});

describe('validateGstinChecksum', () => {
  it('returns true for a known-valid GSTIN (27AAACA1234A1Z2)', () => {
    expect(validateGstinChecksum('27AAACA1234A1Z2')).toBe(true);
  });

  it('returns false for a GSTIN with a wrong checksum', () => {
    expect(validateGstinChecksum('27AAACA1234A1Z9')).toBe(false);
  });

  it('returns false for a GSTIN that is too short', () => {
    expect(validateGstinChecksum('27AAACA1234A1Z')).toBe(false);
  });

  it('returns false for a GSTIN that is too long', () => {
    expect(validateGstinChecksum('27AAACA1234A1Z22')).toBe(false);
  });

  it('returns false for an empty string', () => {
    expect(validateGstinChecksum('')).toBe(false);
  });

  it('returns false when the 15th char is a letter (checksum is always a digit)', () => {
    expect(validateGstinChecksum('27AAACA1234A1ZA')).toBe(false);
  });

  it('returns false when the GSTIN contains invalid characters', () => {
    expect(validateGstinChecksum('27AAACA1234A1Z-')).toBe(false);
  });
});

describe('MaskedInput — checksum error indicator', () => {
  it('shows an error message when a 15-char GSTIN has an invalid checksum', () => {
    const { input, container } = renderMasked({ mask: 'gstin', value: '', onChange: vi.fn() });
    fireEvent.change(input, { target: { value: '27AAACA1234A1Z9' } });
    expect(container.textContent).toContain('Invalid GSTIN checksum');
  });

  it('does not show an error message when the GSTIN checksum is valid', () => {
    const { input, container } = renderMasked({ mask: 'gstin', value: '', onChange: vi.fn() });
    fireEvent.change(input, { target: { value: '27AAACA1234A1Z2' } });
    expect(container.textContent).not.toContain('Invalid GSTIN checksum');
  });

  it('does not show an error message for partial GSTINs (< 15 chars)', () => {
    const { input, container } = renderMasked({ mask: 'gstin', value: '', onChange: vi.fn() });
    fireEvent.change(input, { target: { value: '27AAACA' } });
    expect(container.textContent).not.toContain('Invalid GSTIN checksum');
  });

  it('clears the checksum error when the user corrects the GSTIN', () => {
    const { input, container } = renderMasked({ mask: 'gstin', value: '', onChange: vi.fn() });
    fireEvent.change(input, { target: { value: '27AAACA1234A1Z9' } });
    expect(container.textContent).toContain('Invalid GSTIN checksum');
    fireEvent.change(input, { target: { value: '27AAACA1234A1Z2' } });
    expect(container.textContent).not.toContain('Invalid GSTIN checksum');
  });

  it('reflects parent-controlled error prop via aria-invalid', () => {
    renderMasked({ mask: 'gstin', value: '', onChange: vi.fn(), error: true });
    const input = screen.getByLabelText('test-input') as HTMLInputElement;
    expect(input.getAttribute('aria-invalid')).toBe('true');
  });
});
