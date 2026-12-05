
declare global {
  interface Window {
    __SMARTBILL_ACTIVE_TAB?: string;
    __SMARTBILL_LAST_ACTION?: string;
    __AI_PROXY_SHARED_SECRET?: string;
    showSaveFilePicker?: (_options: {
      suggestedName?: string;
      types?: Array<{ description?: string; accept: Record<string, string[]> }>;
    }) => Promise<FileSystemFileHandle & { createWritable: () => Promise<FileSystemWritableFileStream> }>;
  }

  interface BeforeInstallPromptEvent extends Event {
    readonly platforms: string[];
    readonly userChoice: Promise<{
      outcome: 'accepted' | 'dismissed';
      platform: string;
    }>;
    prompt(): Promise<void>;
  }

  interface WindowEventMap {
    beforeinstallprompt: BeforeInstallPromptEvent;
    appinstalled: Event;
  }

  interface Navigator {
    serial?: {
      requestPort: () => Promise<{
        open: (_opts: { baudRate: number }) => Promise<void>;
        readable: { getReader: () => {
          read: () => Promise<{ value?: Uint8Array; done: boolean }>;
          cancel: () => Promise<void>;
        } };
      }>;
    };
  }
}

export {};
