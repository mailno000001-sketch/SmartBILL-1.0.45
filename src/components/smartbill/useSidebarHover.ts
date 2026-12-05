'use client';
import { useState, useCallback } from 'react';

export function useSidebarHover() {
  const [isSidebarHovered, setIsSidebarHovered] = useState(false);
  const scheduleSidebarCollapse = useCallback(() => { setIsSidebarHovered(false); }, []);
  const expandSidebar = useCallback(() => { setIsSidebarHovered(true); }, []);

  return { isSidebarHovered, setIsSidebarHovered, scheduleSidebarCollapse, expandSidebar };
}
