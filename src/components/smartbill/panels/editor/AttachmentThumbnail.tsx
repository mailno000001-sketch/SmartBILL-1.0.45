'use client';
import React, { useState, useEffect } from 'react';
import { idb } from '@/services';
import type { EditorAttachment } from './editorTypes';

export default function AttachmentThumbnail({ att, className }: { att: EditorAttachment; className?: string }) {
  const [src, setSrc] = useState<string>(att.dataUrl || '');
  if (!att.isBlob && att.dataUrl && src !== att.dataUrl) {
    setSrc(att.dataUrl);
  }
  useEffect(() => {
    let cancelled = false;
    let url: string | null = null;
    if (att.isBlob && att.blobKey) {
      idb.getBlob(att.blobKey).then(blob => {
        if (cancelled || !blob) return;
        url = URL.createObjectURL(blob);
        setSrc(url);
      }).catch(() => {  });
    }
    return () => {
      cancelled = true;
      if (url) URL.revokeObjectURL(url);
    };
  }, [att.blobKey, att.isBlob]);
  if (!src) return <div className={className + ' bg-secondary animate-pulse'} />;
  /* eslint-disable-next-line @next/next/no-img-element */
  return <img src={src} alt={att.name} className={className} />;
}
