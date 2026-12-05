'use client';

import { create } from 'zustand';
import type { Invoice, ScanStatus, MultiScanState } from '@/types';

type SetStateAction<T> = T | ((_prev: T) => T);

interface ScanStoreState {
  selectedScanModel: string;
  scanStatus: ScanStatus;
  scannedDrafts: Invoice[];
  multiScanState: MultiScanState;
  scanControlState: string;
  unifiedScanFiles: File[];
  isDragging: boolean;
  previewBlobUrl: string | null;
  showRawAIModal: string | null;
  setSelectedScanModel: (_v: SetStateAction<string>) => void;
  setScanStatus: (_v: SetStateAction<ScanStatus>) => void;
  setScannedDrafts: (_v: SetStateAction<Invoice[]>) => void;
  setMultiScanState: (_v: SetStateAction<MultiScanState>) => void;
  setScanControlState: (_v: SetStateAction<string>) => void;
  setUnifiedScanFiles: (_v: SetStateAction<File[]>) => void;
  setIsDragging: (_v: SetStateAction<boolean>) => void;
  setPreviewBlobUrl: (_v: SetStateAction<string | null>) => void;
  setShowRawAIModal: (_v: SetStateAction<string | null>) => void;
}

export const useScanStore = create<ScanStoreState>((set, get) => ({
  selectedScanModel: 'auto',
  scanStatus: { loading: false, error: null, success: false, rawText: null },
  scannedDrafts: [],
  multiScanState: { isScanning: false, current: 0, total: 0, currentFileName: '', currentPreview: null, fileType: null },
  scanControlState: 'idle',
  unifiedScanFiles: [],
  isDragging: false,
  previewBlobUrl: null,
  showRawAIModal: null,

  setSelectedScanModel: (v) => set({ selectedScanModel: typeof v === 'function' ? v(get().selectedScanModel) : v }),
  setScanStatus: (v) => set({ scanStatus: typeof v === 'function' ? v(get().scanStatus) : v }),
  setScannedDrafts: (v) => set({ scannedDrafts: typeof v === 'function' ? v(get().scannedDrafts) : v }),
  setMultiScanState: (v) => set({ multiScanState: typeof v === 'function' ? v(get().multiScanState) : v }),
  setScanControlState: (v) => set({ scanControlState: typeof v === 'function' ? v(get().scanControlState) : v }),
  setUnifiedScanFiles: (v) => set({ unifiedScanFiles: typeof v === 'function' ? v(get().unifiedScanFiles) : v }),
  setIsDragging: (v) => set({ isDragging: typeof v === 'function' ? v(get().isDragging) : v }),
  setPreviewBlobUrl: (v) => set({ previewBlobUrl: typeof v === 'function' ? v(get().previewBlobUrl) : v }),
  setShowRawAIModal: (v) => set({ showRawAIModal: typeof v === 'function' ? v(get().showRawAIModal) : v }),
}));

if (typeof window !== 'undefined' && typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function') {
  let lastUrl: string | null = null;
  useScanStore.subscribe((state, prev) => {
    if (state.unifiedScanFiles === prev.unifiedScanFiles) return; 
    if (lastUrl) {
      try { URL.revokeObjectURL(lastUrl); } catch {  }
      lastUrl = null;
    }
    if (state.unifiedScanFiles.length === 1 && state.unifiedScanFiles[0].type.startsWith('image/')) {
      lastUrl = URL.createObjectURL(state.unifiedScanFiles[0]);
      useScanStore.getState().setPreviewBlobUrl(lastUrl);
    } else {
      useScanStore.getState().setPreviewBlobUrl(null);
    }
  });
}
