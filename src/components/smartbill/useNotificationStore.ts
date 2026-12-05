'use client';

import { create } from 'zustand';

export type NotificationKind = 'success' | 'info' | 'warning' | 'error';

export interface AppNotification {
  id: number;
  message: string;
  kind: NotificationKind;
  ts: number;
}

interface NotificationStore {
  notifications: AppNotification[];
  panelOpen: boolean;
  push: (_message: string, _kind: NotificationKind) => void;
  clear: (_id: number) => void;
  clearAll: () => void;
  setPanelOpen: (_open: boolean) => void;
}

const MAX_NOTIFICATIONS = 20;

let nextId = 1;

export const useNotificationStore = create<NotificationStore>((set) => ({
  notifications: [],
  panelOpen: false,
  push: (message, kind) =>
    set((s) => {
      const next = [...s.notifications, { id: nextId++, message, kind, ts: Date.now() }];
      return { notifications: next.length > MAX_NOTIFICATIONS ? next.slice(-MAX_NOTIFICATIONS) : next };
    }),
  clear: (id) => set((s) => ({ notifications: s.notifications.filter((n) => n.id !== id) })),
  clearAll: () => set({ notifications: [] }),
  setPanelOpen: (open) => set({ panelOpen: open }),
}));

export function recordNotification(message: string, kind: NotificationKind): void {
  useNotificationStore.getState().push(message, kind);
}
