'use client';
 
import { useEffect } from 'react';
import { KNOWN_TABS } from './useAppShellStore';

const canonicalizeTab = (raw: string): string | null => {
  if (KNOWN_TABS.has(raw)) return raw;
  const underscored = raw.replace(/-/g, '_');
  if (KNOWN_TABS.has(underscored)) return underscored;
  return null;
};

export function useUrlHashSync(activeTab: string, setActiveTab: (_t: string) => void, isAppLoading: boolean) {
  useEffect(() => {
    if (typeof window === 'undefined') return;
    if (isAppLoading) return;
    if (activeTab && activeTab !== 'dashboard') {
      window.history.replaceState(null, '', `#${activeTab}`);
    } else if (window.location.hash) {
      window.history.replaceState(null, '', window.location.pathname + window.location.search);
    }
  }, [activeTab, isAppLoading]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    if (isAppLoading) return;
    const hash = window.location.hash.slice(1);
    if (hash && hash !== activeTab) {
      const canonical = canonicalizeTab(hash);
      setActiveTab(canonical || 'dashboard');
    }
  }, [isAppLoading, activeTab, setActiveTab]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handlePopState = () => {
      const hash = window.location.hash.slice(1);
      const canonical = hash ? canonicalizeTab(hash) : null;
      if (canonical) {
        setActiveTab(canonical);
      } else {
        setActiveTab('dashboard');
      }
      window.scrollTo(0, 0);
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
}
