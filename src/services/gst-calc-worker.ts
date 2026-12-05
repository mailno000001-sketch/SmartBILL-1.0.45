/// <reference lib="webworker" />
import {
  calculateGstr3b,
  calculateGstr9,
  buildGstr1Json,
  calculateGstr4,
  calculateGstr9c,
  calculateRefund,
  reconcileWithPurchases,
} from '../utils/gst-returns';
import { check180DayRule, calculateRule42Reversal } from '../utils/itc-reversal';

let _localeChecked = false;
let _localeSupported = true;
function assertLocaleSafe(): void {
  if (_localeChecked) return;
  _localeChecked = true;
  if (typeof Intl !== 'undefined' && typeof Intl.NumberFormat === 'function') {
    try {
      new Intl.NumberFormat('en-IN');
    } catch {
      _localeSupported = false;
      console.warn('[gst-calc-worker] Intl.NumberFormat does not support en-IN — locale formatters will fall back. Do not call formatCurrency in this worker.');
    }
  }
}

export const _localeFormatterSupported = (): boolean => _localeSupported;

self.onmessage = async (e: MessageEvent) => {
  assertLocaleSafe();
  const { type, payload, reqId } = e.data;
  try {
    let result: unknown;
    switch (type) {
      case 'gstr3b':
        result = await calculateGstr3b(payload.salesLedger, payload.purchaseLedger, payload.period, payload.options);
        break;
      case 'gstr9':
        result = await calculateGstr9(payload.salesLedger, payload.purchaseLedger, payload.fy, payload.activeCompany, payload.itcReversals);
        break;
      case 'gstr9c':
        result = await calculateGstr9c(payload.salesLedger, payload.purchaseLedger, payload.fy, payload.activeCompany, payload.options);
        break;
      case 'gstr1':
        result = await buildGstr1Json(payload.ledger, payload.gstin, payload.period);
        break;
      case 'gstr4':
        result = await calculateGstr4(payload.salesLedger, payload.purchaseLedger, payload.fy, payload.compositionRate, payload.activeCompany);
        break;
      case 'itc180day':
        result = await check180DayRule(payload.purchases, payload.options);
        break;
      case 'rule42':
        result = await calculateRule42Reversal(payload.commonInputs, payload.exemptTurnover, payload.totalTurnover);
        break;
      case 'refund':
        result = await calculateRefund(payload.type, payload.data);
        break;
      case 'reconcile2b':
        result = await reconcileWithPurchases(payload.gstr2b, payload.purchases);
        break;
      default:
        throw new Error('Unknown GST calculation type: ' + type);
    }
    self.postMessage({ type, reqId, result });
  } catch (err) {
    self.postMessage({ type, reqId, error: (err as Error).message });
  }
};
