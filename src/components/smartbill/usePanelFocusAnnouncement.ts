'use client';

import { useEffect, useRef, useState } from 'react';
import { getTabLabel } from './Sidebar';

export function usePanelFocusAnnouncement(activeTab: string): string {
  const [panelAnnouncement, setPanelAnnouncement] = useState('');
  const isInitialTabRef = useRef(true);
  useEffect(() => {
    if (isInitialTabRef.current) { isInitialTabRef.current = false; return; }
    const content = document.getElementById('app-content');
    if (content) {
      content.focus({ preventScroll: true });
    }
    setPanelAnnouncement(`${getTabLabel(activeTab)} panel opened`);
  }, [activeTab]);
  return panelAnnouncement;
}
