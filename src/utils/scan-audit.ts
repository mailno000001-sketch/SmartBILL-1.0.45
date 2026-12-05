
import { safeNum, round2, validateGSTIN, formatDateTime } from './smartbill-utils';
import { getGstRateForHsn, getStateCodeFromPos, getStateCodeFromGst } from './gst';
import type { AuditLogEntry, Invoice, InvoiceItem, Party } from '../types';

export interface AuditWarning {
  field: string;
  severity: 'critical' | 'high' | 'medium' | 'low';
  message: string;
  suggestion?: string;
}

export interface AuditChainEntry extends AuditLogEntry {
  hash?: string;
  prevHash?: string;
  originalHash?: string;
  originalPrevHash?: string;
}

const CESS_CHARGEABLE_CHAPTERS = new Set(['24', '71', '27', '22', '17']);

export function auditScannedInvoice(invoice: Invoice): AuditWarning[] {
  const warnings: AuditWarning[] = [];

  if (invoice.sellerGst) {
    const result = validateGSTIN(invoice.sellerGst);
    if (!result?.valid) {
      warnings.push({
        field: 'sellerGst',
        severity: 'high',
        message: `Seller GSTIN "${invoice.sellerGst}" appears to be ${result?.checksum ? 'a valid format but checksum doesn\'t match' : 'invalid format'}.`,
        suggestion: 'Verify the GSTIN on the original invoice — OCR may have misread a character.',
      });
    }
  }
  if (invoice.buyerGst) {
    const result = validateGSTIN(invoice.buyerGst);
    if (!result?.valid) {
      warnings.push({
        field: 'buyerGst',
        severity: 'high',
        message: `Buyer GSTIN "${invoice.buyerGst}" appears to be ${result?.checksum ? 'a valid format but checksum doesn\'t match' : 'invalid format'}.`,
        suggestion: 'Verify the GSTIN on the original invoice — OCR may have misread a character.',
      });
    }
  }

  if (invoice.sellerGst && invoice.buyerGst && invoice.sellerGst.toUpperCase() === invoice.buyerGst.toUpperCase()) {
    warnings.push({
      field: 'buyerGst',
      severity: 'high',
      message: 'Buyer GSTIN is identical to seller GSTIN — a B2B supply cannot have the same GSTIN for both parties.',
      suggestion: 'Verify the buyer GSTIN on the original invoice — likely a copy-paste error.',
    });
  }

  if (invoice.sellerGst && invoice.sellerGst.includes('UDYAM')) {
    warnings.push({
      field: 'sellerGst',
      severity: 'critical',
      message: 'Seller GSTIN field contains a Udyam Aadhaar number instead of a GSTIN.',
      suggestion: 'Re-check the invoice for the actual 15-character GSTIN.',
    });
  }
  if (invoice.buyerGst && invoice.buyerGst.includes('UDYAM')) {
    warnings.push({
      field: 'buyerGst',
      severity: 'critical',
      message: 'Buyer GSTIN field contains a Udyam Aadhaar number instead of a GSTIN.',
      suggestion: 'Re-check the invoice for the actual 15-character GSTIN.',
    });
  }

  const items = invoice.items || [];
  items.forEach((item: InvoiceItem, idx: number) => {
    const cgst = safeNum(item.cgst);
    const sgst = safeNum(item.sgst);
    const igst = safeNum(item.igst);
    const cess = safeNum(item.cessRate);

    if (safeNum(item.quantity) < 0 || safeNum(item.price) < 0) {
      warnings.push({
        field: `items[${idx}].quantity`,
        severity: 'high',
        message: `Line item ${idx + 1} has a negative quantity or price (qty=${item.quantity}, price=${item.price}).`,
        suggestion: 'Negative values are not allowed for invoice line items — use a credit note for returns.',
      });
    }

    if (cgst > 0 && sgst > 0 && igst > 0) {
      warnings.push({
        field: `items[${idx}].tax`,
        severity: 'high',
        message: `Line item ${idx + 1} has CGST ${cgst}%, SGST ${sgst}%, AND IGST ${igst}% — all three cannot apply simultaneously.`,
        suggestion: 'Verify whether this is intra-state (CGST+SGST) or inter-state (IGST only).',
      });
    }

    if (igst === 0 && ((cgst > 0 && sgst === 0) || (sgst > 0 && cgst === 0))) {
      warnings.push({
        field: `items[${idx}].tax`,
        severity: 'high',
        message: `Line item ${idx + 1} has CGST ${cgst}% / SGST ${sgst}% but no IGST — intra-state supplies require BOTH CGST and SGST.`,
        suggestion: 'Verify the tax rates on the original invoice — one head is missing.',
      });
    }

    if (cgst > 14 || sgst > 14 || igst > 28) {
      warnings.push({
        field: `items[${idx}].tax`,
        severity: 'medium',
        message: `Line item ${idx + 1} has a tax rate exceeding 28% (CGST ${cgst}%, SGST ${sgst}%, IGST ${igst}%).`,
        suggestion: 'Verify the tax rate — the maximum GST rate in India is 28%.',
      });
    }

    const hsnRaw = String(item.hsn || '').trim();
    if (hsnRaw) {
      const lenOk = /^(?:\d{4}|\d{6}|\d{8})$/.test(hsnRaw);
      if (!lenOk) {
        warnings.push({
          field: `items[${idx}].hsn`,
          severity: 'medium',
          message: `Line item ${idx + 1} has HSN "${hsnRaw}" which is not 4, 6, or 8 digits long.`,
          suggestion: 'GSTN accepts only 4/6/8-digit HSN codes. Verify on the original invoice — OCR may have misread the code.',
        });
      } else if (getGstRateForHsn(hsnRaw) === null) {
        warnings.push({
          field: `items[${idx}].hsn`,
          severity: 'medium',
          message: `Line item ${idx + 1} has HSN "${hsnRaw}" which is not in the SmartBILL HSN master.`,
          suggestion: 'This HSN may still be valid (the master covers common packaging materials only). Cross-check on the GST rate-cut HSN search portal before filing.',
        });
      }
    }

    if (hsnRaw && hsnRaw.length >= 2) {
      const chapter = hsnRaw.substring(0, 2);
      if (CESS_CHARGEABLE_CHAPTERS.has(chapter) && cess <= 0) {
        warnings.push({
          field: `items[${idx}].cessRate`,
          severity: 'medium',
          message: `Line item ${idx + 1} has HSN "${hsnRaw}" (chapter ${chapter}) which typically attracts CESS, but no cessRate was extracted.`,
          suggestion: 'Verify on the original invoice whether CESS applies. If yes, enter the cessRate manually before saving.',
        });
      }
    }
  });

  items.forEach((item: InvoiceItem, idx: number) => {
    if (item.manualTotal && safeNum(item.manualTotal) > 0) {
      const expected = round2(safeNum(item.quantity) * safeNum(item.price));
      const printed = safeNum(item.manualTotal);
      const diff = Math.abs(expected - printed);
      const tol = Math.max(1, expected * 0.01);
      if (diff > tol) {
        warnings.push({
          field: `items[${idx}].amount`,
          severity: 'high',
          message: `Line item ${idx + 1}: Qty (${item.quantity}) × Price (${item.price}) = ₹${expected}, but invoice shows ₹${printed} (difference: ₹${diff.toFixed(2)}).`,
          suggestion: 'The quantity may be weighted (e.g. actual kg vs nominal kg). Verify and adjust if needed.',
        });
      }
    }
  });

  const noEwayBill = !invoice.ewayBillNo || invoice.ewayBillNo.trim().length === 0;
  if (noEwayBill) {
    const estimatedValue = items.reduce((sum: number, item: InvoiceItem) => {
      return sum + safeNum(item.quantity) * safeNum(item.price);
    }, 0);
    if (estimatedValue > 50000) {
      warnings.push({
        field: 'ewayBillNo',
        severity: 'medium',
        message: `No E-way Bill number is provided. Estimated consignment value ₹${estimatedValue.toFixed(0)} exceeds ₹50,000 threshold.`,
        suggestion: 'An E-way Bill is mandatory for consignments exceeding ₹50,000 (Rule 138 CGST Rules).',
      });
    }
  }

  if (invoice.bankDetails && invoice.sellerName) {
    const bankStr = String(invoice.bankDetails).toUpperCase();
    const sellerNameUpper = String(invoice.sellerName).toUpperCase();
    const holderMatch = bankStr.match(/(?:A\/?C\s*HOLDER|ACCOUNT\s*HOLDER|HOLDER\s*NAME|NAME)\s*[:\s]*([^|\n]+)/i);
    if (holderMatch) {
      const holderName = holderMatch[1].trim();
      if (holderName && !holderName.includes(sellerNameUpper.slice(0, 10)) && !sellerNameUpper.includes(holderName.slice(0, 10))) {
        warnings.push({
          field: 'bankDetails',
          severity: 'critical',
          message: `Bank account holder "${holderName}" does not match seller name "${invoice.sellerName}".`,
          suggestion: 'Verify the bank details — this could be a copy-paste error on the invoice template.',
        });
      }
    }
  }

  if (invoice.sellerGst && invoice.placeOfSupply) {
    const sellerState = getStateCodeFromGst(String(invoice.sellerGst));
    const posStr = String(invoice.placeOfSupply).trim();
    const posCode = getStateCodeFromPos(posStr);
    if (posCode && sellerState !== posCode) {
      const hasCgstSgst = items.some((item: InvoiceItem) => safeNum(item.cgst) > 0 || safeNum(item.sgst) > 0);
      const hasIgst = items.some((item: InvoiceItem) => safeNum(item.igst) > 0);
      if (hasCgstSgst && !hasIgst) {
        warnings.push({
          field: 'placeOfSupply',
          severity: 'high',
          message: `Place of Supply (${posCode}) differs from seller state (${sellerState}), but CGST/SGST is charged instead of IGST.`,
          suggestion: 'Inter-state transactions should use IGST, not CGST+SGST. Verify Place of Supply and tax rates.',
        });
      }
    } else if (posCode && sellerState === posCode) {
      const hasIgst = items.some((item: InvoiceItem) => safeNum(item.igst) > 0);
      if (hasIgst) {
        warnings.push({
          field: 'placeOfSupply',
          severity: 'high',
          message: `Place of Supply (${posCode}) matches seller state (${sellerState}), but IGST is charged instead of CGST+SGST.`,
          suggestion: 'Intra-state transactions should use CGST+SGST, not IGST. Verify Place of Supply and tax rates.',
        });
      }
    }
  }

  if (!invoice.invoiceNumber || invoice.invoiceNumber.trim().length === 0) {
    warnings.push({
      field: 'invoiceNumber',
      severity: 'critical',
      message: 'Invoice number could not be extracted from the scanned image.',
      suggestion: 'Enter the invoice number manually before saving.',
    });
  }
  if (!invoice.date) {
    warnings.push({
      field: 'date',
      severity: 'critical',
      message: 'Invoice date could not be extracted from the scanned image.',
      suggestion: 'Enter the invoice date manually before saving.',
    });
  }
  if (!invoice.sellerName || invoice.sellerName.trim().length === 0) {
    warnings.push({
      field: 'sellerName',
      severity: 'high',
      message: 'Seller name could not be extracted from the scanned image.',
      suggestion: 'Enter the seller name manually before saving.',
    });
  }
  if (!invoice.buyerName && invoice.buyerGst) {
    warnings.push({
      field: 'buyerName',
      severity: 'high',
      message: 'B2B invoice is missing the buyer name — GSTN requires a buyer name when a buyer GSTIN is present.',
      suggestion: 'Enter the buyer name manually before saving.',
    });
  }
  if (items.length === 0) {
    warnings.push({
      field: 'items',
      severity: 'critical',
      message: 'No line items were extracted from the scanned image.',
      suggestion: 'The image may be unclear. Try rescanning or add items manually.',
    });
  }

  return warnings;
}

export function suggestGstinCorrection(
  name: string,
  extractedGst: string,
  parties: Party[]
): { correctedGst: string; confidence: 'high' | 'medium' | 'low'; matchName: string } | null {
  if (!name || !extractedGst) return null;

  const result = validateGSTIN(extractedGst);
  if (result?.valid) return null; 

  const nameLower = name.toLowerCase().trim();
  for (const party of parties) {
    if (!party.gstNo) continue;
    const partyName = (party.name || '').toLowerCase().trim();

    const nameMatch =
      partyName === nameLower ||
      partyName.includes(nameLower.slice(0, 10)) ||
      nameLower.includes(partyName.slice(0, 10));

    if (nameMatch) {
      const partyGst = party.gstNo.toUpperCase();
      const extractedUpper = extractedGst.toUpperCase();

      if (partyGst.length === extractedUpper.length) {
        let diffs = 0;
        let weightedScore = 0;
        for (let i = 0; i < partyGst.length; i++) {
          if (partyGst[i] !== extractedUpper[i]) {
            diffs++;
            if (i < 2) weightedScore += 3;
            else if (i === 14) weightedScore += 2;
            else weightedScore += 1;
          }
        }

        if (diffs <= 2 && weightedScore <= 4) {
          return {
            correctedGst: partyGst,
            confidence: (diffs === 1 && weightedScore <= 2) ? 'high' : 'medium',
            matchName: party.name,
          };
        }
      }
    }
  }

  return null;
}

export const AUDIT_GENESIS_PREV_HASH = '0'.repeat(64);

export function canonicalEntryFields(entry: AuditChainEntry): string {
  if (!entry || typeof entry !== 'object') return '';
  const { prevHash: _ph, hash: _h, ...fields } = entry;
  return JSON.stringify(fields, (_key, value) => {
    if (value && typeof value === 'object' && !Array.isArray(value)) {
      return Object.keys(value).sort().reduce<Record<string, unknown>>((acc, k) => {
        acc[k] = (value as Record<string, unknown>)[k];
        return acc;
      }, {});
    }
    return value;
  });
}

export async function computeAuditEntryHash(prevHash: string, entry: AuditChainEntry): Promise<string> {
  const subtle = typeof crypto !== 'undefined' ? crypto.subtle : null;
  if (!subtle) throw new Error('WebCrypto SHA-256 unavailable');
  const input = `${prevHash}|${canonicalEntryFields(entry)}`;
  const enc = new TextEncoder();
  const buf = await subtle.digest('SHA-256', enc.encode(input));
  return Array.from(new Uint8Array(buf)).map(b => b.toString(16).padStart(2, '0')).join('');
}

export interface AuditChainVerification {
  status: 'verified' | 'broken' | 'legacy';
  brokenAtIndex?: number; 
  message: string;
}

export async function verifyAuditChain(entries: AuditChainEntry[]): Promise<AuditChainVerification> {
  if (!Array.isArray(entries) || entries.length === 0) {
    return { status: 'verified', message: 'Audit log is empty.' };
  }
  let hasAnyHash = false;
  for (let i = 0; i < entries.length; i++) {
    const entry = entries[i];
    if (entry && typeof entry.hash === 'string' && entry.hash.length === 64) {
      hasAnyHash = true;
      break;
    }
  }
  if (!hasAnyHash) {
    return {
      status: 'legacy',
      message: 'Audit log entries were created before hash-chain verification was enabled. These entries are NOT tamper-evident. New entries (created after the next app update) will be hash-chained automatically.',
    };
  }
  let prevHash = AUDIT_GENESIS_PREV_HASH;
  let skippedLegacy = 0;
  let chainedVerified = 0;
  for (let i = 0; i < entries.length; i++) {
    const entry = entries[i];
    if (!entry || typeof entry !== 'object') {
      return { status: 'broken', brokenAtIndex: i, message: `Audit log tamper detected — entry at position ${i + 1} is not a valid object.` };
    }
    if (typeof entry.hash !== 'string' || entry.hash.length !== 64) {
      const h = entry.hash;
      const legacyShaped = typeof h !== 'string' || h.length === 0 || h.startsWith('INSECURE_LEGACY') || h.startsWith('INSECURE:fallback:');
      if (!legacyShaped) {
        return { status: 'broken', brokenAtIndex: i, message: `Audit log tamper detected — entry at position ${i + 1} (timestamp ${entry.timestamp ? formatDateTime(entry.timestamp) : 'unknown'}) has an invalid hash (length ${typeof h === 'string' ? h.length : 0}, expected 64). The entry's contents cannot be verified.` };
      }
      skippedLegacy++;
      continue;
    }
    if (chainedVerified === 0 && typeof entry.prevHash === 'string' && entry.prevHash.startsWith('INSECURE_LEGACY')) {
      prevHash = entry.prevHash;
    }
    if (typeof entry.prevHash !== 'string' || entry.prevHash !== prevHash) {
      return { status: 'broken', brokenAtIndex: i, message: `Audit log tamper detected — entry at position ${i + 1} has a broken prevHash link (expected ${prevHash.slice(0, 8)}…, got ${(entry.prevHash || '').slice(0, 8)}…).` };
    }
    const recomputed = await computeAuditEntryHash(prevHash, entry);
    if (recomputed !== entry.hash) {
      return { status: 'broken', brokenAtIndex: i, message: `Audit log tamper detected — entry at position ${i + 1} (action "${entry.action || '?'}", entity "${entry.entityName || entry.entity || '?'}") has a hash mismatch. The entry's contents were modified after creation.` };
    }
    prevHash = entry.hash;
    chainedVerified++;
  }
  if (skippedLegacy > 0) {
    return {
      status: 'legacy',
      message: `Audit log contains ${skippedLegacy} pre-chain ${skippedLegacy === 1 ? 'entry' : 'entries'} (created before hash-chain verification was enabled — not tamper-evident). The ${chainedVerified} hash-chained ${chainedVerified === 1 ? 'entry' : 'entries'} on top verified intact.`,
    };
  }
  return { status: 'verified', message: 'Audit log integrity verified — hash chain intact.' };
}

export interface VerifyCursor {
  length: number;
  newestHash: string | null;
}

export async function verifyAuditChainIncremental(
  entries: AuditChainEntry[],
  cursor: VerifyCursor | null
): Promise<{ result: AuditChainVerification; cursor: VerifyCursor }> {
  const len = Array.isArray(entries) ? entries.length : 0;
  const RESET_CURSOR: VerifyCursor = { length: 0, newestHash: null };

  if (len === 0) {
    return {
      result: { status: 'verified', message: 'Audit log is empty.' },
      cursor: RESET_CURSOR,
    };
  }

  const hasCursor = !!cursor && cursor.length > 0;
  const lengthSame = hasCursor && len === cursor.length;
  const lengthShrank = hasCursor && len < cursor.length;
  const mutatedAtSameLength = lengthSame && (cursor!.newestHash === null || entries[len - 1]?.hash !== cursor!.newestHash);

  if (!hasCursor || lengthShrank || mutatedAtSameLength) {
    const result = await verifyAuditChain(entries);
    if (result.status === 'verified') {
      const newest = entries[len - 1];
      const newestHash = (newest && typeof newest.hash === 'string' && newest.hash.length === 64) ? newest.hash : null;
      return { result, cursor: { length: len, newestHash } };
    }
    if (result.status === 'legacy') {
      return { result, cursor: RESET_CURSOR };
    }
    return { result, cursor: RESET_CURSOR };
  }

  if (lengthSame && !mutatedAtSameLength) {
    return {
      result: { status: 'verified', message: 'Audit log integrity verified — hash chain intact.' },
      cursor: { length: len, newestHash: cursor!.newestHash },
    };
  }

  let prevHash: string = cursor!.newestHash || AUDIT_GENESIS_PREV_HASH;
  for (let i = cursor!.length; i < len; i++) {
    const entry = entries[i];
    if (!entry || typeof entry !== 'object') {
      return { result: { status: 'broken', brokenAtIndex: i, message: `Audit log tamper detected — entry at position ${i + 1} is not a valid object.` }, cursor: RESET_CURSOR };
    }
    if (typeof entry.hash !== 'string' || entry.hash.length !== 64) {
      return { result: { status: 'broken', brokenAtIndex: i, message: `Audit log tamper detected — entry at position ${i + 1} (timestamp ${entry.timestamp ? formatDateTime(entry.timestamp) : 'unknown'}) is missing its hash. The chain cannot be verified past this point.` }, cursor: RESET_CURSOR };
    }
    if (typeof entry.prevHash !== 'string' || entry.prevHash !== prevHash) {
      return { result: { status: 'broken', brokenAtIndex: i, message: `Audit log tamper detected — entry at position ${i + 1} has a broken prevHash link (expected ${prevHash.slice(0, 8)}…, got ${(entry.prevHash || '').slice(0, 8)}…).` }, cursor: RESET_CURSOR };
    }
    const recomputed = await computeAuditEntryHash(prevHash, entry);
    if (recomputed !== entry.hash) {
      return { result: { status: 'broken', brokenAtIndex: i, message: `Audit log tamper detected — entry at position ${i + 1} (action "${entry.action || '?'}", entity "${entry.entityName || entry.entity || '?'}") has a hash mismatch. The entry's contents were modified after creation.` }, cursor: RESET_CURSOR };
    }
    prevHash = entry.hash;
  }

  return {
    result: { status: 'verified', message: 'Audit log integrity verified — hash chain intact.' },
    cursor: { length: len, newestHash: entries[len - 1].hash ?? null },
  };
}

export interface AuditChainFullVerification {
  status: 'verified' | 'broken' | 'legacy';
  tamperedIndices: number[];
  tamperedIds: string[];
  checkedCount: number;
  message: string;
}

export function normalizeAuditLogToAppendOrder(entries: AuditChainEntry[]): AuditChainEntry[] {
  if (!Array.isArray(entries) || entries.length < 2) return entries;
  const first = entries[0];
  const second = entries[1];
  const last = entries[entries.length - 1];
  if (
    typeof second?.prevHash === 'string' && typeof first?.hash === 'string' &&
    second.prevHash === first.hash
  ) {
    return entries;
  }
  if (
    typeof first?.prevHash === 'string' && typeof second?.hash === 'string' &&
    first.prevHash === second.hash
  ) {
    return [...entries].reverse();
  }
  const t0 = typeof first?.timestamp === 'number' ? first.timestamp : 0;
  const tN = typeof last?.timestamp === 'number' ? last.timestamp : 0;
  if (t0 > tN) return [...entries].reverse();
  return entries;
}

export async function verifyAuditChainFull(entries: AuditChainEntry[]): Promise<AuditChainFullVerification> {
  const tamperedIndices: number[] = [];
  const tamperedIds: string[] = [];
  if (!Array.isArray(entries) || entries.length === 0) {
    return { status: 'verified', tamperedIndices, tamperedIds, checkedCount: 0, message: 'Audit log is empty.' };
  }

  let hasAnyHash = false;
  for (let i = 0; i < entries.length; i++) {
    const e = entries[i];
    if (e && typeof e.hash === 'string' && e.hash.length === 64) { hasAnyHash = true; break; }
  }
  if (!hasAnyHash) {
    return {
      status: 'legacy',
      tamperedIndices,
      tamperedIds,
      checkedCount: 0,
      message: 'Audit log entries were created before hash-chain verification was enabled. These entries are NOT tamper-evident. New entries (created after the next app update) will be hash-chained automatically.',
    };
  }

  let prevHash = AUDIT_GENESIS_PREV_HASH;
  let checkedCount = 0;
  for (let i = 0; i < entries.length; i++) {
    const entry = entries[i];
    if (!entry || typeof entry !== 'object') {
      tamperedIndices.push(i);
      tamperedIds.push((entry as AuditChainEntry | null)?.id ?? '');
      prevHash = AUDIT_GENESIS_PREV_HASH;
      continue;
    }
    if (typeof entry.hash !== 'string' || entry.hash.length !== 64) {
      const h = entry.hash;
      const legacyShaped = typeof h !== 'string' || h.length === 0 || h.startsWith('INSECURE_LEGACY') || h.startsWith('INSECURE:fallback:');
      if (!legacyShaped) {
        tamperedIndices.push(i);
        tamperedIds.push(typeof entry.id === 'string' ? entry.id : '');
      }
      continue;
    }
    checkedCount++;
    let entryTampered = false;
    if (typeof entry.prevHash !== 'string' || entry.prevHash !== prevHash) {
      if (checkedCount === 1 && typeof entry.prevHash === 'string' && entry.prevHash.startsWith('INSECURE_LEGACY')) {
        prevHash = entry.prevHash;
      } else {
        entryTampered = true;
      }
    }
    const recomputed = await computeAuditEntryHash(prevHash, entry);
    if (recomputed !== entry.hash) {
      entryTampered = true;
    }
    if (entryTampered) {
      tamperedIndices.push(i);
      tamperedIds.push(typeof entry.id === 'string' ? entry.id : '');
    }
    prevHash = entry.hash;
  }

  if (tamperedIndices.length > 0) {
    return {
      status: 'broken',
      tamperedIndices,
      tamperedIds,
      checkedCount,
      message: `Audit log tamper detected — ${tamperedIndices.length} entr${tamperedIndices.length === 1 ? 'y' : 'ies'} failed verification (hash mismatch or broken prevHash link). Flagged entries are highlighted in the table below.`,
    };
  }
  return {
    status: 'verified',
    tamperedIndices,
    tamperedIds,
    checkedCount,
    message: `Audit log integrity verified — full hash chain intact (${checkedCount} entr${checkedCount === 1 ? 'y' : 'ies'} checked).`,
  };
}

export function detectDuplicateParties(
  scannedName: string,
  scannedGst: string,
  parties: Party[]
): Array<{ existingParty: Party; matchType: 'name' | 'gst' | 'both'; confidence: 'high' | 'medium' }> {
  if (!scannedName) return [];
  const nameLower = scannedName.toLowerCase().trim();
  const scannedGstUpper = (scannedGst || '').toUpperCase().trim();
  const matches: Array<{ existingParty: Party; matchType: 'name' | 'gst' | 'both'; confidence: 'high' | 'medium' }> = [];

  for (const party of parties) {
    const partyName = (party.name || '').toLowerCase().trim();
    const partyGst = (party.gstNo || '').toUpperCase().trim();

    const nameMatch =
      partyName === nameLower ||
      partyName.includes(nameLower.slice(0, 10)) ||
      nameLower.includes(partyName.slice(0, 10));

    const gstMatch = !!(partyGst && scannedGstUpper && partyGst === scannedGstUpper);

    if (nameMatch && gstMatch) {
      matches.push({ existingParty: party, matchType: 'both', confidence: 'high' });
    } else if (nameMatch && !gstMatch) {
      matches.push({ existingParty: party, matchType: 'name', confidence: 'medium' });
    } else if (gstMatch && !nameMatch) {
      matches.push({ existingParty: party, matchType: 'gst', confidence: 'high' });
    }
  }

  return matches;
}
