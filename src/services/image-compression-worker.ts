/// <reference lib="webworker" />

self.onmessage = async (e: MessageEvent) => {
  const { file, isForThumbnail, maxDim, quality, reqId } = e.data;
  try {
    const bitmap = await createImageBitmap(file);
    let { width, height } = bitmap;
    const targetMax = isForThumbnail ? (maxDim || 400) : (maxDim || 2200);
    if (width > targetMax || height > targetMax) {
      const ratio = Math.min(targetMax / width, targetMax / height);
      width = Math.round(width * ratio);
      height = Math.round(height * ratio);
    }
    const canvas = new OffscreenCanvas(width, height);
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('OffscreenCanvas 2D context not available');
    ctx.drawImage(bitmap, 0, 0, width, height);
    bitmap.close();
    const blob = await canvas.convertToBlob({ type: 'image/jpeg', quality: quality || (isForThumbnail ? 0.7 : 0.9) });
    const base64 = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        const dataUrl = reader.result as string;
        resolve(dataUrl.split(',')[1] || '');
      };
      reader.onerror = () => reject(reader.error || new Error('FileReader failed'));
      reader.readAsDataURL(blob);
    });
    self.postMessage({ reqId, base64, mime: 'image/jpeg', width, height });
  } catch (err) {
    self.postMessage({ reqId, error: (err as Error).message });
  }
};
