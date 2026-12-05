import { describe, it, expect, vi } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useSidebarHover } from '@/components/smartbill/useSidebarHover';

describe('useSidebarHover — initial state', () => {
  it('returns isSidebarHovered=false by default', () => {
    const { result } = renderHook(() => useSidebarHover());
    expect(result.current.isSidebarHovered).toBe(false);
  });

  it('returns setIsSidebarHovered, scheduleSidebarCollapse, and expandSidebar as functions', () => {
    const { result } = renderHook(() => useSidebarHover());
    expect(typeof result.current.setIsSidebarHovered).toBe('function');
    expect(typeof result.current.scheduleSidebarCollapse).toBe('function');
    expect(typeof result.current.expandSidebar).toBe('function');
  });

  it('returns 4 keys total', () => {
    const { result } = renderHook(() => useSidebarHover());
    expect(Object.keys(result.current).sort()).toEqual(
      ['expandSidebar', 'isSidebarHovered', 'scheduleSidebarCollapse', 'setIsSidebarHovered'].sort(),
    );
  });
});

describe('useSidebarHover — setIsSidebarHovered', () => {
  it('setIsSidebarHovered(true) flips isSidebarHovered to true', () => {
    const { result } = renderHook(() => useSidebarHover());
    act(() => result.current.setIsSidebarHovered(true));
    expect(result.current.isSidebarHovered).toBe(true);
  });

  it('setIsSidebarHovered(false) flips isSidebarHovered to false', () => {
    const { result } = renderHook(() => useSidebarHover());
    act(() => result.current.setIsSidebarHovered(true));
    expect(result.current.isSidebarHovered).toBe(true);
    act(() => result.current.setIsSidebarHovered(false));
    expect(result.current.isSidebarHovered).toBe(false);
  });

  it('setIsSidebarHovered accepts an updater function (React.Dispatch pattern)', () => {
    const { result } = renderHook(() => useSidebarHover());
    act(() => result.current.setIsSidebarHovered(true));
    act(() => result.current.setIsSidebarHovered((prev) => !prev));
    expect(result.current.isSidebarHovered).toBe(false);
  });
});

describe('useSidebarHover — scheduleSidebarCollapse', () => {
  it('immediately sets isSidebarHovered to false (zero-latency collapse)', () => {
    const { result } = renderHook(() => useSidebarHover());
    act(() => result.current.setIsSidebarHovered(true));
    expect(result.current.isSidebarHovered).toBe(true);
    act(() => result.current.scheduleSidebarCollapse());
    expect(result.current.isSidebarHovered).toBe(false);
  });

  it('keeps isSidebarHovered=false when called from a collapsed state', () => {
    const { result } = renderHook(() => useSidebarHover());
    act(() => result.current.scheduleSidebarCollapse());
    expect(result.current.isSidebarHovered).toBe(false);
  });

  it('scheduleSidebarCollapse identity is stable across re-renders', () => {
    const { result, rerender } = renderHook(() => useSidebarHover());
    const first = result.current.scheduleSidebarCollapse;
    rerender();
    expect(result.current.scheduleSidebarCollapse).toBe(first);
  });
});

describe('useSidebarHover — expandSidebar', () => {
  it('immediately sets isSidebarHovered to true', () => {
    const { result } = renderHook(() => useSidebarHover());
    act(() => result.current.expandSidebar());
    expect(result.current.isSidebarHovered).toBe(true);
  });

  it('keeps isSidebarHovered=true when called from an expanded state', () => {
    const { result } = renderHook(() => useSidebarHover());
    act(() => result.current.expandSidebar());
    act(() => result.current.expandSidebar());
    expect(result.current.isSidebarHovered).toBe(true);
  });

  it('expandSidebar identity is stable across re-renders', () => {
    const { result, rerender } = renderHook(() => useSidebarHover());
    const first = result.current.expandSidebar;
    rerender();
    expect(result.current.expandSidebar).toBe(first);
  });

  it('toggling expand then collapse then expand leaves the state expanded', () => {
    const { result } = renderHook(() => useSidebarHover());
    act(() => result.current.expandSidebar());
    act(() => result.current.scheduleSidebarCollapse());
    act(() => result.current.expandSidebar());
    expect(result.current.isSidebarHovered).toBe(true);
  });
});

describe('useSidebarHover — setIsSidebarHovered identity', () => {
  it('setIsSidebarHovered identity is stable across re-renders (useState returns stable setter)', () => {
    const { result, rerender } = renderHook(() => useSidebarHover());
    const first = result.current.setIsSidebarHovered;
    rerender();
    expect(result.current.setIsSidebarHovered).toBe(first);
  });
});

describe('useSidebarHover — interaction with multiple hook instances', () => {
  it('multiple instances maintain independent state', () => {
    const { result: a } = renderHook(() => useSidebarHover());
    const { result: b } = renderHook(() => useSidebarHover());
    act(() => a.current.expandSidebar());
    expect(a.current.isSidebarHovered).toBe(true);
    expect(b.current.isSidebarHovered).toBe(false);
  });
});

describe('useSidebarHover — vi.fn spy for setIsSidebarHovered', () => {
  it('setIsSidebarHovered reflects the new value after the act() flush', () => {
    const { result } = renderHook(() => useSidebarHover());
    act(() => result.current.setIsSidebarHovered(true));
    const spy = vi.fn();
    spy(result.current.isSidebarHovered);
    expect(spy).toHaveBeenCalledWith(true);
  });
});
