import { describe, it, expect } from 'vitest';
import {
  DEFAULT_TEMPLATE,
  EXTRACTION_PROMPT,
  LOCAL_STORAGE_KEYS,
  AI_MODEL_PRICING,
} from '@/constants/index';

describe('constants/index', () => {
  describe('DEFAULT_TEMPLATE', () => {
    it('has the expected id, name, currency', () => {
      expect(DEFAULT_TEMPLATE.id).toBe('tpl_legacy');
      expect(DEFAULT_TEMPLATE.name).toBe('Standard Template');
      expect(DEFAULT_TEMPLATE.currency).toBe('INR');
    });

    it('is marked as the default template', () => {
      expect(DEFAULT_TEMPLATE.isDefault).toBe(true);
    });

    it('has the 7 optional fields added in TASK 18-d FIX', () => {
      expect(DEFAULT_TEMPLATE.defaultDiscountType).toBe('flat');
      expect(DEFAULT_TEMPLATE.defaultDiscount).toBe(0);
      expect(DEFAULT_TEMPLATE.defaultTcsType).toBe('percentage');
      expect(DEFAULT_TEMPLATE.defaultTdsRate).toBe(0);
      expect(DEFAULT_TEMPLATE.defaultReverseCharge).toBe('No');
      expect(DEFAULT_TEMPLATE.defaultPlaceOfSupply).toBe('');
      expect(DEFAULT_TEMPLATE.updatedAt).toBeTypeOf('number');
    });

    it('has columns and fields objects', () => {
      expect(DEFAULT_TEMPLATE.columns).toEqual({ hsn: true, cgst: true, sgst: true, igst: false, unit: true, cess: true, actions: true });
      expect(DEFAULT_TEMPLATE.fields.placeOfSupply).toBe(true);
      expect(DEFAULT_TEMPLATE.fields.udyam).toBe(true);
    });

    it('has empty items array', () => {
      expect(Array.isArray(DEFAULT_TEMPLATE.items)).toBe(true);
      expect(DEFAULT_TEMPLATE.items).toHaveLength(0);
    });
  });

  describe('EXTRACTION_PROMPT', () => {
    it('is a non-empty string', () => {
      expect(typeof EXTRACTION_PROMPT).toBe('string');
      expect(EXTRACTION_PROMPT.length).toBeGreaterThan(100);
    });

    it('mentions key extraction instructions', () => {
      expect(EXTRACTION_PROMPT).toMatch(/GSTIN/i);
      expect(EXTRACTION_PROMPT).toMatch(/line items/i);
      expect(EXTRACTION_PROMPT).toMatch(/JSON/i);
    });
  });

  describe('LOCAL_STORAGE_KEYS', () => {
    it('every value is prefixed smartbill_', () => {
      for (const v of Object.values(LOCAL_STORAGE_KEYS)) {
        expect(v).toMatch(/^smartbill_/);
      }
    });

    it('each value is unique', () => {
      const values = Object.values(LOCAL_STORAGE_KEYS);
      expect(new Set(values).size).toBe(values.length);
    });

    it('exposes exactly the documented 24-key inventory (no silent additions/removals)', () => {
      expect(Object.keys(LOCAL_STORAGE_KEYS).sort()).toEqual([
        'A11Y_FONT_SIZE', 'ACCENT', 'ACTIVE_BRANCH', 'ACTIVE_TAB', 'AI_MODELS', 'ANIMATION_SPEED',
        'AUDIT_LOG_CAP', 'COLLAPSED_SECTIONS', 'CRASH_STASH_FAILED',
        'DARK_MODE', 'FONT_SCALE', 'FONT_SIZE', 'HIGH_CONTRAST',
        'IDLE_TIMEOUT_MS', 'PINNED_TABS', 'RECENT_OPENED', 'RECON_2B_ACTIONS',
        'REMINDER_WEBHOOK', 'SAVED_VIEWS', 'SIDEBAR_PINNED', 'SMOOTH_SCROLL', 'TEXT_STYLE', 'THEME_PREF',
        'TOUR_DISMISSED', 'WARMTH',
      ].sort());
    });

    it('FOUC-critical keys match the literals the layout.tsx inline script reads', () => {
      expect(LOCAL_STORAGE_KEYS.THEME_PREF).toBe('smartbill_theme_pref');
      expect(LOCAL_STORAGE_KEYS.DARK_MODE).toBe('smartbill_dark_mode');
      expect(LOCAL_STORAGE_KEYS.A11Y_FONT_SIZE).toBe('smartbill_a11y_font_size');
      expect(LOCAL_STORAGE_KEYS.FONT_SIZE).toBe('smartbill_font_size');
      expect(LOCAL_STORAGE_KEYS.TEXT_STYLE).toBe('smartbill_text_style');
      expect(LOCAL_STORAGE_KEYS.HIGH_CONTRAST).toBe('smartbill_high_contrast');
      expect(LOCAL_STORAGE_KEYS.ACCENT).toBe('smartbill_accent');
      expect(LOCAL_STORAGE_KEYS.WARMTH).toBe('smartbill_warmth');
      expect(LOCAL_STORAGE_KEYS.SMOOTH_SCROLL).toBe('smartbill_smooth_scroll');
      expect(LOCAL_STORAGE_KEYS.ANIMATION_SPEED).toBe('smartbill_animation_speed');
    });

    it('FOUC-critical keys match the literals the global-error.tsx fallback reads', () => {
      expect(LOCAL_STORAGE_KEYS.THEME_PREF).toBe('smartbill_theme_pref');
      expect(LOCAL_STORAGE_KEYS.DARK_MODE).toBe('smartbill_dark_mode');
    });

    it('key values consumed by named subsystems are stable', () => {
      expect(LOCAL_STORAGE_KEYS.FONT_SCALE).toBe('smartbill_font_scale');
      expect(LOCAL_STORAGE_KEYS.AUDIT_LOG_CAP).toBe('smartbill_audit_log_cap');
      expect(LOCAL_STORAGE_KEYS.IDLE_TIMEOUT_MS).toBe('smartbill_idle_timeout_ms');
      expect(LOCAL_STORAGE_KEYS.TOUR_DISMISSED).toBe('smartbill_tour_dismissed');
      expect(LOCAL_STORAGE_KEYS.RECENT_OPENED).toBe('smartbill_recent_opened');
    });
  });

  describe('AI_MODEL_PRICING', () => {
    it('has entries for the current-generation models (v37 refresh)', () => {
      expect(AI_MODEL_PRICING).toHaveProperty('gemini-4-carbon');
      expect(AI_MODEL_PRICING).toHaveProperty('gemini-4-argon');
      expect(AI_MODEL_PRICING).toHaveProperty('gemini-3.8-flash');
      expect(AI_MODEL_PRICING).toHaveProperty('gemini-3.6-flash');
      expect(AI_MODEL_PRICING).toHaveProperty('gemini-3.5-flash-lite');
      expect(AI_MODEL_PRICING).toHaveProperty('gemini-3.1-flash-lite');
      expect(AI_MODEL_PRICING).toHaveProperty('mistral-ocr-4-1');
      expect(AI_MODEL_PRICING).toHaveProperty('mistral-small-2603');
    });

    it('has $0 entries for the free-tier vision providers (v1.0.23)', () => {
      expect(AI_MODEL_PRICING['meta-llama/llama-4-scout:free']).toEqual({ input: 0, output: 0 });
      expect(AI_MODEL_PRICING['meta-llama/llama-4-scout-17b-16e-instruct']).toEqual({ input: 0, output: 0 });
    });

    it('retains legacy 2.x entries for historical usage records', () => {
      expect(AI_MODEL_PRICING).toHaveProperty('gemini-2.5-pro');
      expect(AI_MODEL_PRICING).toHaveProperty('gemini-2.0-flash');
      expect(AI_MODEL_PRICING).toHaveProperty('mistral-ocr-latest');
    });

    it('each entry has input + output numeric rates', () => {
      for (const [id, p] of Object.entries(AI_MODEL_PRICING)) {
        expect(p).toHaveProperty('input');
        expect(p).toHaveProperty('output');
        expect(typeof p.input).toBe('number');
        expect(typeof p.output).toBe('number');
        const isFreeModel = id.endsWith(':free') || id === 'meta-llama/llama-4-scout-17b-16e-instruct';
        expect(p.input).toBeGreaterThanOrEqual(0);
        expect(p.output).toBeGreaterThanOrEqual(0);
        if (!isFreeModel) {
          expect(p.input).toBeGreaterThan(0);
          expect(p.output).toBeGreaterThan(0);
        }
      }
    });

    it('gemini-4-carbon has the highest input rate (verified 2026-11-11)', () => {
      const carbon = AI_MODEL_PRICING['gemini-4-carbon'];
      expect(carbon.input).toBe(2.00);
      expect(carbon.output).toBe(10.00);
      for (const [id, p] of Object.entries(AI_MODEL_PRICING)) {
        if (id === 'gemini-4-carbon') continue;
        expect(p.input).toBeLessThanOrEqual(carbon.input);
      }
    });

    it('gemini-3.5-flash-lite is priced below the full 3.8-flash tier', () => {
      const lite = AI_MODEL_PRICING['gemini-3.5-flash-lite'];
      const flash = AI_MODEL_PRICING['gemini-3.8-flash'];
      expect(lite.input).toBeLessThan(flash.input);
      expect(lite.output).toBeLessThan(flash.output);
    });
  });
});
