/// <reference lib="webworker" />

let parts: string[] = [];
let timestamp: string = '';
let inCompany: boolean = false;
let firstInvoiceInCompany: boolean = false;
let firstCompanyEmitted: boolean = false;
let extrasKv: Record<string, unknown> | null = null;
let extrasWarnings: string[] = [];
let droppedInvoiceCount: number = 0;
let invalidMetaActive: boolean = false;

const BACKUP_FORMAT_VERSION = '2.1';

function resetRunState(): void {
  parts = [];
  inCompany = false;
  firstInvoiceInCompany = false;
  extrasKv = null;
  extrasWarnings = [];
  droppedInvoiceCount = 0;
  invalidMetaActive = false;
}

self.onmessage = async (e: MessageEvent) => {
  const { type, data } = e.data;
  try {
    if (type === 'start') {
      resetRunState();
      timestamp = data.timestamp || new Date().toISOString();
      firstCompanyEmitted = false;
      parts.push('{"version":');
      parts.push(JSON.stringify(BACKUP_FORMAT_VERSION));
      parts.push(',"companies":{');
    } else if (type === 'companyStart') {
      if (firstCompanyEmitted) parts.push(',');
      firstCompanyEmitted = true;
      const isOrphan = !data.company || typeof data.company !== 'object';
      const companyId = isOrphan ? '__orphan__' : data.id;
      const companySource: Record<string, unknown> = isOrphan
        ? { id: '__orphan__', name: 'Unassigned', ledger: [] }
        : (data.company as Record<string, unknown>);
      parts.push(JSON.stringify(companyId));
      parts.push(':');
      const { ledger: _omit, ...companyMeta } = companySource || {};
      void _omit;
      const metaStr = JSON.stringify(companyMeta);
      let isValidObjectMeta = false;
      try {
        const parsed = JSON.parse(metaStr);
        isValidObjectMeta = typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed);
      } catch {
        isValidObjectMeta = false;
      }
      if (isValidObjectMeta) {
        parts.push(metaStr === '{}' ? '{' : metaStr.substring(0, metaStr.length - 1));
        parts.push(',"ledger":[');
        inCompany = true;
        invalidMetaActive = false;
        firstInvoiceInCompany = true;
      } else {
        parts.push(metaStr);
        inCompany = false;
        invalidMetaActive = true;
      }
    } else if (type === 'invoice') {
      if (inCompany) {
        if (!firstInvoiceInCompany) parts.push(',');
        parts.push(JSON.stringify(data.invoice));
        firstInvoiceInCompany = false;
      } else if (invalidMetaActive) {
        droppedInvoiceCount++;
      }
    } else if (type === 'companyEnd' && inCompany) {
      parts.push(']}');
      inCompany = false;
      invalidMetaActive = false;
    } else if (type === 'company') {
      if (firstCompanyEmitted) parts.push(',');
      firstCompanyEmitted = true;
      parts.push(JSON.stringify(data.id));
      parts.push(':');
      parts.push(JSON.stringify(data.company));
    } else if (type === 'extras') {
      const d = (data && typeof data === 'object' ? data : {}) as Record<string, unknown>;
      extrasKv = (d.kv !== null && typeof d.kv === 'object' && !Array.isArray(d.kv))
        ? (d.kv as Record<string, unknown>)
        : null;
      extrasWarnings = Array.isArray(d.warnings)
        ? (d.warnings.filter((w: unknown) => typeof w === 'string') as string[])
        : [];
    } else if (type === 'end') {
      parts.push('},"timestamp":');
      parts.push(JSON.stringify(timestamp));
      const warnings = [...extrasWarnings];
      if (droppedInvoiceCount > 0) {
        warnings.push(`${droppedInvoiceCount} invoice${droppedInvoiceCount === 1 ? '' : 's'} dropped — the company metadata failed validation, so its ledger could not be written.`);
      }
      if (extrasKv && Object.keys(extrasKv).length > 0) {
        parts.push(',"kv":');
        parts.push(JSON.stringify(extrasKv));
      }
      if (warnings.length > 0) {
        parts.push(',"warnings":');
        parts.push(JSON.stringify(warnings));
      }
      parts.push('}');
      const payloadJson = parts.join('');
      parts = [];
      let checksum = '';
      try {
        const subtle = self.crypto?.subtle;
        if (subtle) {
          const enc = new TextEncoder();
          const hashBuf = await subtle.digest('SHA-256', enc.encode(payloadJson));
          const hashArr = Array.from(new Uint8Array(hashBuf));
          checksum = hashArr.map(b => b.toString(16).padStart(2, '0')).join('');
        }
      } catch (err) {
        resetRunState();
        self.postMessage({ error: 'SHA-256 checksum computation failed: ' + (err as Error).message });
        return;
      }
      if (!checksum) {
        resetRunState();
        self.postMessage({ error: 'WebCrypto SHA-256 unavailable — cannot produce a verifiable backup.' });
        return;
      }
      const finalJson = '{"checksum":"' + checksum + '",' + payloadJson.substring(1);
      resetRunState();
      self.postMessage({ backupData: finalJson });
    }
  } catch (err) {
    resetRunState();
    self.postMessage({ error: (err as Error).message });
  }
};
