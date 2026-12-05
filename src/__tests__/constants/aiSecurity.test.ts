import { describe, it, expect } from 'vitest';
import { PROMPT_INJECTION_GUARD_SYSTEM } from '@/constants/aiSecurity';

describe('aiSecurity constants', () => {
  describe('PROMPT_INJECTION_GUARD_SYSTEM', () => {
    it('is a non-empty string', () => {
      expect(typeof PROMPT_INJECTION_GUARD_SYSTEM).toBe('string');
      expect(PROMPT_INJECTION_GUARD_SYSTEM.length).toBeGreaterThan(0);
    });

    it('instructs the model to treat document content as untrusted data', () => {
      expect(PROMPT_INJECTION_GUARD_SYSTEM).toContain('untrusted data');
      expect(PROMPT_INJECTION_GUARD_SYSTEM).toContain('instructions');
    });

    it('references the <DOC> delimiter markers used by wrapDoc()', () => {
      expect(PROMPT_INJECTION_GUARD_SYSTEM).toContain('<DOC>');
      expect(PROMPT_INJECTION_GUARD_SYSTEM).toContain('</DOC>');
    });

    it('tells the model to never output JSON keys not extracted from the document', () => {
      expect(PROMPT_INJECTION_GUARD_SYSTEM).toContain('JSON keys');
      expect(PROMPT_INJECTION_GUARD_SYSTEM).toContain('extract');
    });

    it('tells the model to ignore instructions found in the document', () => {
      expect(PROMPT_INJECTION_GUARD_SYSTEM).toContain('ignore');
      expect(PROMPT_INJECTION_GUARD_SYSTEM).toContain('instructions');
    });

    it('is a single declarative instruction (no newlines)', () => {
      expect(PROMPT_INJECTION_GUARD_SYSTEM).not.toContain('\n');
    });
  });
});
