'use client';

import DesktopLinkBridge from '@/components/smartbill/DesktopLinkBridge';
import ErrorBoundary from '@/components/smartbill/ErrorBoundary';
import dynamic from 'next/dynamic';

const WindowChrome = dynamic(() => import('@/components/smartbill/WindowChrome'), {
  ssr: false,
  loading: () => (
    <div className="h-screen w-screen flex flex-col items-center justify-center bg-background text-muted-foreground">
      <div className="relative w-12 h-12 mb-4">
        <div className="absolute inset-0 rounded-full border-2 border-slate-200" />
        <div className="absolute inset-0 rounded-full border-2 border-transparent border-t-emerald-500 animate-spin" />
      </div>
      <p className="text-sm font-semibold tracking-widest uppercase text-slate-600">
        Loading SmartBILL…
      </p>
    </div>
  ),
});

const SmartBillApp = dynamic(() => import('@/components/smartbill/SmartBillApp'), {
  ssr: false,
  loading: () => null,
});

export default function Page() {
  return (
    <>
      <a href="#main-content" className="skip-link">Skip to main content</a>
      <main id="main-content" role="main" tabIndex={-1} className="h-screen w-screen overflow-hidden">

        <DesktopLinkBridge />
        <ErrorBoundary>
          <WindowChrome>
            <SmartBillApp />
          </WindowChrome>
        </ErrorBoundary>
      </main>
    </>
  );
}
