import { describe, it, expect } from 'vitest';
import * as Common from '@/components/Common/index';
import * as IconModule from '@/components/Common/Icon';
import * as AutoTextareaModule from '@/components/Common/AutoTextarea';
import * as SkeletonModule from '@/components/Common/Skeleton';
import * as ModalModule from '@/components/Common/Modal';
import * as SubTabsModule from '@/components/Common/SubTabs';
import * as EmptyStateModule from '@/components/Common/EmptyState';
import * as MaskedInputModule from '@/components/Common/MaskedInput';
import * as HelpIconModule from '@/components/Common/HelpIcon';
import * as HighlightModule from '@/components/Common/Highlight';
import * as ToggleModule from '@/components/Common/Toggle';

describe('components/Common/index barrel', () => {
  it('re-exports Icons object', () => {
    expect(typeof Common.Icons).toBe('object');
    expect(Common.Icons).not.toBeNull();
    expect(Common.Icons).toBe(IconModule.Icons);
  });

  it('re-exports AutoTextarea (React component)', () => {
    expect(Common.AutoTextarea).toBeDefined();
    expect(Common.AutoTextarea).toBe(AutoTextareaModule.AutoTextarea);
  });

  it('re-exports Skeleton (React component)', () => {
    expect(Common.Skeleton).toBeDefined();
    expect(Common.Skeleton).toBe(SkeletonModule.Skeleton);
  });

  it('re-exports Modal (default export re-named, React component)', () => {
    expect(Common.Modal).toBeDefined();
    expect(Common.Modal).toBe(ModalModule.default);
  });

  it('re-exports SubTabs (React component)', () => {
    expect(Common.SubTabs).toBeDefined();
    expect(Common.SubTabs).toBe(SubTabsModule.SubTabs);
  });

  it('re-exports EmptyState (React component)', () => {
    expect(Common.EmptyState).toBeDefined();
    expect(Common.EmptyState).toBe(EmptyStateModule.EmptyState);
  });

  it('re-exports MaskedInput (React component)', () => {
    expect(Common.MaskedInput).toBeDefined();
    expect(Common.MaskedInput).toBe(MaskedInputModule.MaskedInput);
  });

  it('re-exports HelpIcon (React component)', () => {
    expect(Common.HelpIcon).toBeDefined();
    expect(Common.HelpIcon).toBe(HelpIconModule.HelpIcon);
  });

  it('re-exports Highlight (React component)', () => {
    expect(Common.Highlight).toBeDefined();
    expect(Common.Highlight).toBe(HighlightModule.Highlight);
  });

  it('re-exports Toggle (React component)', () => {
    expect(Common.Toggle).toBeDefined();
    expect(Common.Toggle).toBe(ToggleModule.Toggle);
  });

  it('Icons object has at least one icon component', () => {
    const iconKeys = Object.keys(Common.Icons);
    expect(iconKeys.length).toBeGreaterThan(0);
  });
});
