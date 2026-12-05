'use client';
import React, { useEffect, useMemo, useState } from 'react';
import { Icons, HelpIcon, DateInput, EmptyTableState } from '@/components/Common';
import type { AuditAction, Company, Invoice } from '@/types';
import {
  safeNum,
  round2,
  formatCurrency,
  formatDate,
  uuid,
  getCachedTotals,
  todayISO,
  calculateRule42Reversal,
  check180DayRule,
  BLOCKED_ITC_CATEGORIES,
  buildItcLedger,
  calculateRule43Reversal,
  type ItcReversalEntry,
  csvCell,
  downloadCsv,
} from '@/utils';
import { idb } from '@/services';
import { persistIdbQuiet } from '@/services/persist';
import ThemedSelect from '@/components/Common/ThemedSelect';

type LogActionFn = (_action: AuditAction, _entity: string, _entityId: string, _entityName: string, _details?: string) => void;
type ShowToastFn = (_msg: string, _type?: string, _opts?: { undoAction?: () => void; undoLabel?: string }) => void;

interface BlockedItcEntry {
  id: string;
  categoryId: string;
  label: string;
  section: string;
  amount: number;
  taxHead: 'auto' | 'cgst' | 'sgst' | 'igst' | 'cess';
}

interface CapGoodItcEntry {
  id: string;
  description: string;
  value: number;
  gstRate: number;
  dateOfPurchase: string;
  monthsUsed: number;
  remainingMonths: number;
  totalItc: number;
  exemptPct: number;
  reversal: number;
  taxType: 'intra' | 'inter';
}

export interface ItcReversalPanelProps {
  purchaseLedger: Invoice[];
  activeCompany: Company;
  showToast: ShowToastFn;
  logAction?: LogActionFn;
}

function ItcReversalPanel(props: ItcReversalPanelProps) {
  const { purchaseLedger, activeCompany, showToast, logAction } = props;

  const fyNow = (() => { const d = new Date(); const m = d.getMonth(); const y = d.getFullYear(); const sy = m >= 3 ? y : y - 1; return `${sy}-${String(sy + 1).slice(2)}`; })();
  const [openingItc, setOpeningItc] = useState<{ cgst: number; sgst: number; igst: number; cess: number }>({ cgst: 0, sgst: 0, igst: 0, cess: 0 });
  useEffect(() => {
    const cid = activeCompany?.id || 'default';
    let cancelled = false;
    idb.get<{ cgst: number; sgst: number; igst: number; cess: number }>(`smartbill_itc_opening_${cid}_${fyNow}`).then(s => {
      if (cancelled) return;
      if (s && typeof s === 'object') setOpeningItc({ cgst: safeNum(s.cgst), sgst: safeNum(s.sgst), igst: safeNum(s.igst), cess: safeNum(s.cess) });
      else setOpeningItc({ cgst: 0, sgst: 0, igst: 0, cess: 0 });
    }).catch(() => {  });
    return () => { cancelled = true; };
  }, [activeCompany?.id, fyNow]);
  useEffect(() => {
    const cid = activeCompany?.id || 'default';
    const key = `smartbill_itc_opening_${cid}_${fyNow}`;
    const t = setTimeout(() => persistIdbQuiet(key, openingItc, showToast, 'ITC opening balance'), 400);
    return () => clearTimeout(t);
  }, [openingItc, activeCompany?.id, fyNow, showToast]);

  const [commonInputs, setCommonInputs] = useState({ cgst: 0, sgst: 0, igst: 0, cess: 0 });
  const [exemptTurnover, setExemptTurnover] = useState(0);
  const [totalTurnover, setTotalTurnover] = useState(0);

  const [blockedCategory, setBlockedCategory] = useState(BLOCKED_ITC_CATEGORIES[0].id);
  const [blockedAmount, setBlockedAmount] = useState(0);
  const [blockedTaxHead, setBlockedTaxHead] = useState<'auto' | 'cgst' | 'sgst' | 'igst' | 'cess'>('auto');
  const [blockedEntries, setBlockedEntries] = useState<BlockedItcEntry[]>([]);

  const [capGood, setCapGood] = useState({ description: '', value: 0, gstRate: 18, dateOfPurchase: '', exemptTurnover: 0, totalTurnover: 0, taxType: 'intra' as 'intra' | 'inter' });
  const [capGoodEntries, setCapGoodEntries] = useState<CapGoodItcEntry[]>([]);

  useEffect(() => {
    const cid = activeCompany?.id || 'default';
    let cancelled = false;
    Promise.all([
      idb.get<{ commonInputs: typeof commonInputs; exemptTurnover: number; totalTurnover: number }>(`smartbill_itc_rule42_${cid}`).catch(() => undefined),
      idb.get<BlockedItcEntry[]>(`smartbill_itc_blocked_${cid}`).catch(() => undefined),
      idb.get<CapGoodItcEntry[]>(`smartbill_itc_rule43_${cid}`).catch(() => undefined),
    ]).then(([r42, blk, r43]) => {
      if (cancelled) return;
      if (r42 && typeof r42 === 'object') {
        if (r42.commonInputs && typeof r42.commonInputs === 'object') setCommonInputs(r42.commonInputs);
        if (typeof r42.exemptTurnover === 'number') setExemptTurnover(r42.exemptTurnover);
        if (typeof r42.totalTurnover === 'number') setTotalTurnover(r42.totalTurnover);
      }
      if (Array.isArray(blk)) setBlockedEntries(blk);
      if (Array.isArray(r43)) setCapGoodEntries(r43);
    }).catch(() => {  });
    return () => { cancelled = true; };
  }, [activeCompany?.id]);

  useEffect(() => {
    const key = `smartbill_itc_rule42_${activeCompany?.id || 'default'}`;
    const payload = { commonInputs, exemptTurnover, totalTurnover };
    const t = setTimeout(() => persistIdbQuiet(key, payload, showToast, 'Rule 42 inputs'), 400);
    return () => clearTimeout(t);
  }, [commonInputs, exemptTurnover, totalTurnover, activeCompany?.id, showToast]);

  useEffect(() => {
    const key = `smartbill_itc_blocked_${activeCompany?.id || 'default'}`;
    const t = setTimeout(() => persistIdbQuiet(key, blockedEntries, showToast, 'Blocked ITC entries'), 400);
    return () => clearTimeout(t);
  }, [blockedEntries, activeCompany?.id, showToast]);

  useEffect(() => {
    const key = `smartbill_itc_rule43_${activeCompany?.id || 'default'}`;
    const t = setTimeout(() => persistIdbQuiet(key, capGoodEntries, showToast, 'Rule 43 capital goods entries'), 400);
    return () => clearTimeout(t);
  }, [capGoodEntries, activeCompany?.id, showToast]);

  const capGoodResult = useMemo(() => {
    return calculateRule43Reversal(
      { value: safeNum(capGood.value), gstRate: safeNum(capGood.gstRate), dateOfPurchase: capGood.dateOfPurchase },
      safeNum(capGood.exemptTurnover),
      safeNum(capGood.totalTurnover),
    );
  }, [capGood]);
  const capGoodTotals = useMemo(() => capGoodEntries.reduce((s, e) => s + safeNum(e.reversal), 0), [capGoodEntries]);

  const claimedFromPurchases = useMemo(() => {
    const agg = { cgst: 0, sgst: 0, igst: 0, cess: 0 };
    (purchaseLedger || []).forEach(inv => {
      const tType = String(inv.transactionType || 'purchase');
      if (tType !== 'purchase' && tType !== 'purchase_debit_note') return;
      const sign = tType === 'purchase_debit_note' ? -1 : 1;
      const t = inv._totals || getCachedTotals(inv);
      agg.cgst += safeNum(t.totalCgst) * sign;
      agg.sgst += safeNum(t.totalSgst) * sign;
      agg.igst += safeNum(t.totalIgst) * sign;
      agg.cess += safeNum(t.totalCess) * sign;
    });
    return { cgst: round2(agg.cgst), sgst: round2(agg.sgst), igst: round2(agg.igst), cess: round2(agg.cess) };
  }, [purchaseLedger]);

  const rule42 = useMemo(
    () => calculateRule42Reversal(commonInputs, safeNum(exemptTurnover), safeNum(totalTurnover)),
    [commonInputs, exemptTurnover, totalTurnover]
  );

  const rule37 = useMemo(() => check180DayRule(purchaseLedger), [purchaseLedger]);
  const rule37Totals = useMemo(() => {
    const rev = { cgst: 0, sgst: 0, igst: 0, cess: 0, interest: 0 };
    rule37.forEach(r => {
      rev.cgst += r.itcToReverse.cgst;
      rev.sgst += r.itcToReverse.sgst;
      rev.igst += r.itcToReverse.igst;
      rev.cess += r.itcToReverse.cess;
      rev.interest += r.interest;
    });
    return { cgst: round2(rev.cgst), sgst: round2(rev.sgst), igst: round2(rev.igst), cess: round2(rev.cess), interest: round2(rev.interest) };
  }, [rule37]);

  const blockedTotals = useMemo(() => {
    const total = blockedEntries.reduce((s, e) => s + safeNum(e.amount), 0);
    return round2(total);
  }, [blockedEntries]);

  const itcLedger = useMemo(() => {
    const opening = openingItc;
    const entries: ItcReversalEntry[] = [];
    entries.push({ type: 'claim', ...claimedFromPurchases });
    entries.push({ type: 'reversal', ...rule42, _label: 'Rule 42 — exempt turnover' });
    entries.push({ type: 'reversal', ...rule37Totals, _label: 'Rule 37 — 180-day non-payment' });
    const claimedTotal = claimedFromPurchases.cgst + claimedFromPurchases.sgst + claimedFromPurchases.igst + claimedFromPurchases.cess;
    blockedEntries.forEach((e: BlockedItcEntry) => {
      const amount = safeNum(e.amount);
      if (amount <= 0) return;
      if (e.taxHead && e.taxHead !== 'auto') {
        const row: ItcReversalEntry = { type: 'reversal', cgst: 0, sgst: 0, igst: 0, cess: 0, _label: `Section 17(5) — ${e.label}` };
        row[e.taxHead] = round2(amount);
        entries.push(row);
      } else {
        const row: ItcReversalEntry = { type: 'reversal', cgst: 0, sgst: 0, igst: 0, cess: 0, _label: `Section 17(5) — ${e.label}` };
        if (claimedTotal > 0) {
          row.cgst = round2(amount * (claimedFromPurchases.cgst / claimedTotal));
          row.sgst = round2(amount * (claimedFromPurchases.sgst / claimedTotal));
          row.igst = round2(amount * (claimedFromPurchases.igst / claimedTotal));
          row.cess = round2(amount * (claimedFromPurchases.cess / claimedTotal));
        } else {
          row.cgst = round2(amount / 2);
          row.sgst = round2(amount / 2);
        }
        entries.push(row);
      }
    });
    capGoodEntries.forEach((e: CapGoodItcEntry) => {
      const amount = safeNum(e.reversal);
      if (amount <= 0) return;
      const row: ItcReversalEntry = { type: 'reversal', cgst: 0, sgst: 0, igst: 0, cess: 0, _label: `Rule 43 — ${e.description || 'capital goods'}` };
      if (e.taxType === 'inter') {
        row.igst = round2(amount);
      } else {
        row.cgst = round2(amount / 2);
        row.sgst = round2(amount / 2);
      }
      entries.push(row);
    });
    return buildItcLedger(entries, opening);
  }, [claimedFromPurchases, rule42, rule37Totals, blockedEntries, capGoodEntries, openingItc]);

  const addBlockedEntry = () => {
    if (safeNum(blockedAmount) <= 0) { showToast('Enter a valid blocked amount.', 'error'); return; }
    const existing = blockedEntries.find(e => e.categoryId === blockedCategory);
    if (existing) {
      showToast(`A blocked ITC entry for "${existing.label}" already exists. Adding another entry will inflate the blocked total — proceed only if the categories are distinct.`, 'warning');
    }
    const cat = BLOCKED_ITC_CATEGORIES.find(c => c.id === blockedCategory) || BLOCKED_ITC_CATEGORIES[0];
    const newEntry = { id: uuid(), categoryId: cat.id, label: cat.label, section: cat.section, amount: round2(safeNum(blockedAmount)), taxHead: blockedTaxHead };
    setBlockedEntries(prev => [...prev, newEntry]);
    setBlockedAmount(0);
    if (logAction) logAction('CREATE', 'ITC-BLOCKED', newEntry.id, `Blocked ITC added — ${cat.label}`, `amount=${newEntry.amount.toFixed(2)}; taxHead=${newEntry.taxHead}; section=${cat.section}`);
    showToast(`Blocked ITC entry added — ${cat.label}.`);
  };

  const removeBlockedEntry = (id: string) => {
    const e = blockedEntries.find(x => x.id === id);
    setBlockedEntries(prev => prev.filter(e => e.id !== id));
    if (logAction) logAction('DELETE', 'ITC-BLOCKED', id, `Blocked ITC removed — ${e?.label || ''}`, `amount=${e?.amount.toFixed(2) || ''}`);
    showToast('Blocked ITC entry removed.');
  };

  const addCapGoodEntry = () => {
    if (!capGood.description.trim()) { showToast('Enter a description for the capital good.', 'error'); return; }
    if (safeNum(capGood.value) <= 0) { showToast('Enter a valid capital good value.', 'error'); return; }
    if (!capGood.dateOfPurchase) { showToast('Enter the date of purchase.', 'error'); return; }
    if (safeNum(capGood.totalTurnover) <= 0) { showToast('Total turnover must be greater than zero to compute the Rule 43 reversal ratio.', 'error'); return; }
    const newEntry = {
      id: uuid(),
      description: capGood.description,
      value: round2(safeNum(capGood.value)),
      gstRate: safeNum(capGood.gstRate),
      dateOfPurchase: capGood.dateOfPurchase,
      monthsUsed: capGoodResult.monthsUsed,
      remainingMonths: capGoodResult.remainingMonths,
      totalItc: capGoodResult.totalItc,
      exemptPct: safeNum(capGoodResult.exemptRatio),
      reversal: capGoodResult.reversal,
      taxType: capGood.taxType,
    };
    setCapGoodEntries(prev => [...prev, newEntry]);
    setCapGood({ description: '', value: 0, gstRate: 18, dateOfPurchase: '', exemptTurnover: 0, totalTurnover: 0, taxType: 'intra' });
    if (logAction) logAction('CREATE', 'ITC-RULE43', newEntry.id, `Rule 43 reversal added — ${newEntry.description}`, `amount=${newEntry.reversal.toFixed(2)}; taxType=${newEntry.taxType}`);
    showToast(`Rule 43 reversal entry added — ₹${capGoodResult.reversal.toFixed(2)}.`);
  };

  const removeCapGoodEntry = (id: string) => {
    const e = capGoodEntries.find(x => x.id === id);
    setCapGoodEntries(prev => prev.filter(e => e.id !== id));
    if (logAction) logAction('DELETE', 'ITC-RULE43', id, `Rule 43 entry removed — ${e?.description || ''}`, `amount=${e?.reversal.toFixed(2) || ''}`);
    showToast('Rule 43 entry removed.');
  };

  const exportWorksheet = () => {
    const rows: string[][] = [
      ['SmartBILL — ITC Reversal Worksheet'],
      [`Company: ${activeCompany?.name || '—'}`],
      [],
      ['RULE 42 — PROPORTIONAL REVERSAL'],
      ['Common Inputs CGST', commonInputs.cgst.toFixed(2)],
      ['Common Inputs SGST', commonInputs.sgst.toFixed(2)],
      ['Common Inputs IGST', commonInputs.igst.toFixed(2)],
      ['Common Inputs CESS', commonInputs.cess.toFixed(2)],
      ['Exempt Turnover', exemptTurnover.toFixed(2)],
      ['Total Turnover', totalTurnover.toFixed(2)],
      ['Exempt Ratio %', String(rule42.ratio)],
      ['Reversal CGST', rule42.cgst.toFixed(2)],
      ['Reversal SGST', rule42.sgst.toFixed(2)],
      ['Reversal IGST', rule42.igst.toFixed(2)],
      ['Reversal CESS', rule42.cess.toFixed(2)],
      [],
      ['RULE 37 — 180-DAY NON-PAYMENT'],
      ['Invoice No', 'Supplier', 'Date', 'Days Overdue', 'CGST', 'SGST', 'IGST', 'CESS', 'Interest'],
      ...rule37.map(r => [
        r.invoice.invoiceNumber || '—',
        r.invoice.sellerName || '—',
        formatDate(r.invoice.date) || '',
        String(r.daysOverdue),
        r.itcToReverse.cgst.toFixed(2),
        r.itcToReverse.sgst.toFixed(2),
        r.itcToReverse.igst.toFixed(2),
        r.itcToReverse.cess.toFixed(2),
        r.interest.toFixed(2),
      ]),
      [],
      ['SECTION 17(5) — BLOCKED ITC'],
      ['Category', 'Section', 'Amount'],
      ...blockedEntries.map(e => [e.label, e.section, e.amount.toFixed(2)]),
      [],
      ['ITC LEDGER SUMMARY'],
      ['Head', 'Opening', 'Claimed', 'Reversed', 'Closing'],
      ['CGST', itcLedger.opening.cgst.toFixed(2), itcLedger.claimed.cgst.toFixed(2), itcLedger.reversed.cgst.toFixed(2), itcLedger.closing.cgst.toFixed(2)],
      ['SGST', itcLedger.opening.sgst.toFixed(2), itcLedger.claimed.sgst.toFixed(2), itcLedger.reversed.sgst.toFixed(2), itcLedger.closing.sgst.toFixed(2)],
      ['IGST', itcLedger.opening.igst.toFixed(2), itcLedger.claimed.igst.toFixed(2), itcLedger.reversed.igst.toFixed(2), itcLedger.closing.igst.toFixed(2)],
      ['CESS', itcLedger.opening.cess.toFixed(2), itcLedger.claimed.cess.toFixed(2), itcLedger.reversed.cess.toFixed(2), itcLedger.closing.cess.toFixed(2)],
    ];
    downloadCsv(`ITC_Reversal_${todayISO()}.csv`, rows.map(r => r.map(c => csvCell(c)).join(',')));
    showToast('ITC reversal worksheet exported to CSV.');
  };

  return (
    <div className="space-y-4 animate-fade-in">
      <div className="flex items-center justify-between pb-2 border-b border-border">
        <h2 className="section-title"><Icons.Shield className="mr-3 text-primary" /> ITC Reversal &amp; Blocked Credits</h2>
        <button type="button" onClick={exportWorksheet} className="btn-primary text-sm py-2 px-4"><Icons.FileCsv size={16} className="mr-2" /> Export Worksheet</button>
      </div>
      <p className="text-muted-foreground text-sm font-medium">Compute Rule 42 (proportional), Rule 37 (180-day auto-scan), and Section 17(5) blocked credits. Closing ITC ledger balance feeds into your GSTR-3B net liability.</p>

      <div className="stat-grid">
        <div className="card p-5 flex items-center gap-4">
          <span className="inline-flex items-center justify-center w-10 h-10 rounded-xl badge-success shrink-0"><Icons.Receipt /></span>
          <div><span className="block text-xs font-bold uppercase tracking-wider text-muted-foreground">ITC Claimed</span><span className="text-lg font-bold text-primary tabular-nums">{formatCurrency(itcLedger.claimed.cgst + itcLedger.claimed.sgst + itcLedger.claimed.igst + itcLedger.claimed.cess)}</span></div>
        </div>
        <div className="card p-5 flex items-center gap-4">
          <span className="inline-flex items-center justify-center w-10 h-10 rounded-xl badge-danger shrink-0"><Icons.ArrowDown /></span>
          <div><span className="block text-xs font-bold uppercase tracking-wider text-muted-foreground">ITC Reversed</span><span className="text-lg font-bold text-destructive tabular-nums">{formatCurrency(itcLedger.reversed.cgst + itcLedger.reversed.sgst + itcLedger.reversed.igst + itcLedger.reversed.cess)}</span></div>
        </div>
        <div className="card p-5 flex items-center gap-4">
          <span className="inline-flex items-center justify-center w-10 h-10 rounded-xl bg-secondary text-muted-foreground shrink-0"><Icons.Shield /></span>
          <div><span className="block text-xs font-bold uppercase tracking-wider text-muted-foreground">Closing Balance</span><span className="text-lg font-bold text-foreground tabular-nums">{formatCurrency(itcLedger.closing.cgst + itcLedger.closing.sgst + itcLedger.closing.igst + itcLedger.closing.cess)}</span></div>
        </div>
        <div className="card p-5 flex items-center gap-4">
          <span className="inline-flex items-center justify-center w-10 h-10 rounded-xl badge-warning shrink-0"><Icons.AlertCircle /></span>
          <div><span className="block text-xs font-bold uppercase tracking-wider text-muted-foreground">Rule 37 Interest</span><span className="text-lg font-bold text-[var(--sb-warning-ink)] tabular-nums">{formatCurrency(rule37Totals.interest)}</span></div>
        </div>
      </div>

      <div className="card p-6">
        <h3 className="text-xs font-bold text-muted-foreground uppercase tracking-widest mb-3 pb-1.5 border-b border-border flex items-center gap-1.5">Opening ITC Balance — FY {fyNow} <span className="text-xs font-medium text-muted-foreground ml-2">(carry-forward from previous FY — persisted per company per FY)</span></h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div><label className="block text-xs font-semibold text-muted-foreground mb-1.5 uppercase tracking-wider" htmlFor="itc-openingCGST">Opening CGST</label><input id="itc-openingCGST" type="number" min="0" step="0.01" value={openingItc.cgst || ''} onChange={e => setOpeningItc(prev => ({ ...prev, cgst: safeNum(e.target.value) }))} className="input-field text-right font-mono" placeholder="0.00" /></div>
          <div><label className="block text-xs font-semibold text-muted-foreground mb-1.5 uppercase tracking-wider" htmlFor="itc-openingSGST">Opening SGST</label><input id="itc-openingSGST" type="number" min="0" step="0.01" value={openingItc.sgst || ''} onChange={e => setOpeningItc(prev => ({ ...prev, sgst: safeNum(e.target.value) }))} className="input-field text-right font-mono" placeholder="0.00" /></div>
          <div><label className="block text-xs font-semibold text-muted-foreground mb-1.5 uppercase tracking-wider" htmlFor="itc-openingIGST">Opening IGST</label><input id="itc-openingIGST" type="number" min="0" step="0.01" value={openingItc.igst || ''} onChange={e => setOpeningItc(prev => ({ ...prev, igst: safeNum(e.target.value) }))} className="input-field text-right font-mono" placeholder="0.00" /></div>
          <div><label className="block text-xs font-semibold text-muted-foreground mb-1.5 uppercase tracking-wider" htmlFor="itc-openingCESS">Opening CESS</label><input id="itc-openingCESS" type="number" min="0" step="0.01" value={openingItc.cess || ''} onChange={e => setOpeningItc(prev => ({ ...prev, cess: safeNum(e.target.value) }))} className="input-field text-right font-mono" placeholder="0.00" /></div>
        </div>
      </div>

      <div className="card p-6">
        <h3 className="text-xs font-bold text-muted-foreground uppercase tracking-widest mb-3 pb-1.5 border-b border-border flex items-center gap-1.5">Rule 42 — Proportional Reversal (Exempt Supplies) <HelpIcon text="Rule 42 CGST Rules: When common inputs are used for both taxable and exempt supplies, ITC must be reversed proportionally based on the ratio of exempt turnover to total turnover. Formula: ITC × (Exempt Turnover ÷ Total Turnover)." /></h3>
        <p className="text-sm text-muted-foreground font-medium mb-4">Common inputs used for both taxable and exempt supplies must be reversed in the ratio of exempt turnover to total turnover.</p>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 mb-4">
          <div><label className="block text-xs font-semibold text-muted-foreground mb-1.5 uppercase tracking-wider" htmlFor="itc-commonCGST">Common CGST</label><input id="itc-commonCGST" type="number" min="0" step="0.01" value={commonInputs.cgst || ''} onChange={e => setCommonInputs(prev => ({ ...prev, cgst: safeNum(e.target.value) }))} className="input-field text-right font-mono" placeholder="0.00" /></div>
          <div><label className="block text-xs font-semibold text-muted-foreground mb-1.5 uppercase tracking-wider" htmlFor="itc-commonSGST">Common SGST</label><input id="itc-commonSGST" type="number" min="0" step="0.01" value={commonInputs.sgst || ''} onChange={e => setCommonInputs(prev => ({ ...prev, sgst: safeNum(e.target.value) }))} className="input-field text-right font-mono" placeholder="0.00" /></div>
          <div><label className="block text-xs font-semibold text-muted-foreground mb-1.5 uppercase tracking-wider" htmlFor="itc-commonIGST">Common IGST</label><input id="itc-commonIGST" type="number" min="0" step="0.01" value={commonInputs.igst || ''} onChange={e => setCommonInputs(prev => ({ ...prev, igst: safeNum(e.target.value) }))} className="input-field text-right font-mono" placeholder="0.00" /></div>
          <div><label className="block text-xs font-semibold text-muted-foreground mb-1.5 uppercase tracking-wider" htmlFor="itc-commonCESS">Common CESS</label><input id="itc-commonCESS" type="number" min="0" step="0.01" value={commonInputs.cess || ''} onChange={e => setCommonInputs(prev => ({ ...prev, cess: safeNum(e.target.value) }))} className="input-field text-right font-mono" placeholder="0.00" /></div>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-4">
          <div><label className="block text-xs font-semibold text-muted-foreground mb-1.5 uppercase tracking-wider" htmlFor="itc-exemptTurnover">Exempt Turnover (₹)</label><input id="itc-exemptTurnover" type="number" min="0" step="0.01" value={exemptTurnover || ''} onChange={e => setExemptTurnover(safeNum(e.target.value))} className="input-field text-right font-mono" placeholder="0.00" /></div>
          <div><label className="block text-xs font-semibold text-muted-foreground mb-1.5 uppercase tracking-wider" htmlFor="itc-totalTurnover">Total Turnover (₹, exempt + taxable)</label><input id="itc-totalTurnover" type="number" min="0" step="0.01" value={totalTurnover || ''} onChange={e => setTotalTurnover(safeNum(e.target.value))} className="input-field text-right font-mono" placeholder="0.00" /></div>
        </div>
        <div className="p-4 rounded-xl bg-primary/10 border border-primary/20">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-bold text-primary uppercase tracking-wider">Exempt Ratio</span>
            <span className="font-mono text-sm font-bold text-primary">{rule42.ratio}%</span>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-sm">
            <div className="flex justify-between"><span className="text-muted-foreground">CGST:</span><span className="font-mono font-bold text-destructive">{formatCurrency(rule42.cgst)}</span></div>
            <div className="flex justify-between"><span className="text-muted-foreground">SGST:</span><span className="font-mono font-bold text-destructive">{formatCurrency(rule42.sgst)}</span></div>
            <div className="flex justify-between"><span className="text-muted-foreground">IGST:</span><span className="font-mono font-bold text-destructive">{formatCurrency(rule42.igst)}</span></div>
            <div className="flex justify-between"><span className="text-muted-foreground">CESS:</span><span className="font-mono font-bold text-destructive">{formatCurrency(rule42.cess)}</span></div>
          </div>
        </div>
      </div>

      <div className="card p-6">
        <h3 className="text-xs font-bold text-muted-foreground uppercase tracking-widest mb-3 pb-1.5 border-b border-border flex items-center gap-1.5">Rule 37 — 180-Day Non-Payment Auto-Scan <HelpIcon text="Rule 37 CGST Rules: ITC claimed on a purchase must be reversed if payment to the supplier is not made within 180 days from the invoice date. Interest @ 18% p.a. applies on the reversed amount (Section 50(3) CGST Act)." /></h3>
        <p className="text-sm text-muted-foreground font-medium mb-4">ITC must be reversed if payment to the supplier is not made within 180 days from the invoice date. Interest @ 18% p.a. applies on the reversed amount for the overdue period.</p>

        <div className="overflow-x-auto scrollbar-thin mb-3">
          <table className="sb-col-rules w-full text-left" aria-label="ITC Rule 37 reversals">
            <thead className="bg-muted">
              <tr>
                <th scope="col" className="table-header border-none pl-3">Invoice</th>
                <th scope="col" className="table-header border-none">Supplier</th>
                <th scope="col" className="table-header border-none">Date</th>
                <th scope="col" className="table-header text-right border-none">Days Overdue</th>
                <th scope="col" className="table-header text-right border-none">ITC to Reverse</th>
                <th scope="col" className="table-header text-right border-none pr-3">Interest @18%</th>
              </tr>
            </thead>
            <tbody>
              {rule37.length === 0 ? (
                <EmptyTableState cols={6}>
                  <div className="flex flex-col items-center py-8">
                    <div className="w-14 h-14 rounded-2xl bg-gradient-to-br from-primary/10 to-card flex items-center justify-center mb-3 ring-1 ring-primary/20"><Icons.Shield size={24} className="text-primary" /></div>
                    <p className="text-sm font-bold text-muted-foreground">No 180-day overdue invoices</p>
                    <p className="text-xs text-muted-foreground font-medium">All purchase invoices are either paid within 180 days or not yet overdue.</p>
                  </div>
                </EmptyTableState>
              ) : rule37.map(r => {
                    const itc = r.itcToReverse.cgst + r.itcToReverse.sgst + r.itcToReverse.igst + r.itcToReverse.cess;
                    return (
                      <tr key={r.invoice.id || r.invoice.invoiceNumber} className="border-b border-border hover:bg-muted/50 transition-colors">
                        <td className="table-cell pl-3 font-semibold text-foreground">{r.invoice.invoiceNumber || '—'}</td>
                        <td className="table-cell text-muted-foreground">{r.invoice.sellerName || '—'}</td>
                        <td className="table-cell text-muted-foreground font-mono text-sm">{formatDate(r.invoice.date) || '—'}</td>
                        <td className="table-cell text-right font-mono text-destructive font-bold">{r.daysOverdue}</td>
                        <td className="table-cell text-right font-mono font-bold text-destructive">{formatCurrency(itc)}</td>
                        <td className="table-cell text-right font-mono font-bold text-[var(--sb-warning-ink)] pr-3">{formatCurrency(r.interest)}</td>
                      </tr>
                    );
              })}
            </tbody>
            <tfoot><tr className="border-t-2 border-border bg-muted">
              <td className="table-cell font-bold text-foreground pl-3" colSpan={3}>TOTAL</td>
              <td className="table-cell text-right font-mono text-destructive font-bold">{rule37.reduce((s, r) => s + r.daysOverdue, 0)}</td>
              <td className="table-cell text-right font-mono font-bold text-destructive">{formatCurrency(rule37Totals.cgst + rule37Totals.sgst + rule37Totals.igst + rule37Totals.cess)}</td>
              <td className="table-cell text-right font-mono font-bold text-[var(--sb-warning-ink)] pr-3">{formatCurrency(rule37Totals.interest)}</td>
            </tr></tfoot>
          </table>
        </div>
      </div>

      <div className="card p-6">
        <h3 className="text-xs font-bold text-muted-foreground uppercase tracking-widest mb-3 pb-1.5 border-b border-border flex items-center gap-1.5">Section 17(5) — Blocked ITC Categories <HelpIcon text="Section 17(5) CGST Act: ITC is NOT available on certain categories of inward supplies — e.g. motor vehicles (except specified use), food/beverages, club memberships, works contract for immovable property (except plant & machinery), goods lost/destroyed/theft, and goods used for personal consumption. These must be excluded from ITC claims." /></h3>
        <p className="text-sm text-muted-foreground font-medium mb-4">ITC is not available on these categories. Record excluded amounts here so they do not inflate your ITC ledger.</p>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 mb-4 items-end">
          <div className="lg:col-span-5"><label className="block text-xs font-semibold text-muted-foreground mb-1.5 uppercase tracking-wider" htmlFor="itc-category">Category</label>
            <ThemedSelect id="itc-category" value={blockedCategory} onChange={e => setBlockedCategory(e.target.value)} className="input-field cursor-pointer text-sm py-2">
              {BLOCKED_ITC_CATEGORIES.map(c => <option key={c.id} value={c.id}>{c.label}</option>)}
            </ThemedSelect>
          </div>
          <div className="lg:col-span-2"><label className="block text-xs font-semibold text-muted-foreground mb-1.5 uppercase tracking-wider" htmlFor="itc-amount">Amount (₹)</label><input id="itc-amount" type="number" min="0" step="0.01" value={blockedAmount || ''} onChange={e => setBlockedAmount(safeNum(e.target.value))} className="input-field text-right font-mono" placeholder="0.00" /></div>
          <div className="lg:col-span-3"><label className="block text-xs font-semibold text-muted-foreground mb-1.5 uppercase tracking-wider" htmlFor="itc-taxHead">Tax Head</label>
            <ThemedSelect id="itc-taxHead" value={blockedTaxHead} onChange={e => setBlockedTaxHead(e.target.value as 'auto' | 'cgst' | 'sgst' | 'igst' | 'cess')} className="input-field cursor-pointer text-sm py-2">
              <option value="auto">Auto (by claimed ratio)</option>
              <option value="cgst">CGST</option>
              <option value="sgst">SGST</option>
              <option value="igst">IGST</option>
              <option value="cess">CESS</option>
            </ThemedSelect>
          </div>
          <div className="lg:col-span-2"><button type="button" onClick={addBlockedEntry} className="btn-primary w-full text-sm py-2"><Icons.Plus size={14} className="mr-2" /> Add</button></div>
        </div>

        <div className="overflow-x-auto scrollbar-thin">
          <table className="sb-col-rules w-full text-left" aria-label="Section 17(5) blocked ITC entries">
            <thead className="bg-muted">
              <tr>
                <th scope="col" className="table-header border-none pl-3">Category</th>
                <th scope="col" className="table-header border-none">Section</th>
                <th scope="col" className="table-header border-none">Tax Head</th>
                <th scope="col" className="table-header text-right border-none pr-3">Amount</th>
                <th scope="col" className="table-header text-center border-none pr-3">Action</th>
              </tr>
            </thead>
            <tbody>
              {blockedEntries.length === 0 ? (
                <EmptyTableState cols={5}><p className="text-sm text-muted-foreground font-medium py-2">No blocked ITC entries recorded yet.</p></EmptyTableState>
              ) : blockedEntries.map(e => (
                  <tr key={e.id} className="border-b border-border hover:bg-muted/50 transition-colors">
                    <td className="table-cell pl-3 font-semibold text-foreground">{e.label}</td>
                    <td className="table-cell"><span className="px-2 py-1 rounded text-xs font-bold uppercase tracking-wider badge-danger">{e.section}</span></td>
                    <td className="table-cell"><span className="px-2 py-1 rounded text-xs font-bold uppercase tracking-wider bg-secondary text-muted-foreground border border-border">{(e.taxHead || 'auto').toUpperCase()}</span></td>
                    <td className="table-cell text-right font-mono font-bold text-destructive pr-3">{formatCurrency(e.amount)}</td>
                    <td className="table-cell text-center pr-3"><button type="button" onClick={() => removeBlockedEntry(e.id)} title="Remove" className="text-xs uppercase tracking-wider bg-transparent text-destructive hover:text-destructive/80 font-semibold px-3 py-2 min-h-[40px] inline-flex items-center rounded font-bold transition-colors">Remove</button></td>
                  </tr>
              ))}
            </tbody>
            <tfoot><tr className="border-t-2 border-border bg-muted">
              <td className="table-cell font-bold text-foreground pl-3" colSpan={3}>TOTAL BLOCKED</td>
              <td className="table-cell text-right font-mono font-bold text-destructive pr-3">{formatCurrency(blockedTotals)}</td>
              <td className="table-cell pr-3"></td>
            </tr></tfoot>
          </table>
        </div>
      </div>

      <div className="card p-6">
        <h3 className="text-xs font-bold text-muted-foreground uppercase tracking-widest mb-3 pb-1.5 border-b border-border flex items-center gap-1.5">Rule 43 — Capital Goods ITC Reversal <HelpIcon text="Rule 43 CGST Rules: ITC on capital goods is spread over 60 months (useful life). If capital goods are used partly for exempt supplies, ITC must be reversed proportionally. Formula: ITC × (remaining useful life in months ÷ 60) × (exempt turnover ÷ total turnover)." /></h3>
        <p className="text-sm text-muted-foreground font-medium mb-4">Capital goods ITC is spread over a 60-month useful life (5 years). When a capital good is used partly for exempt supplies, the credit attributable to the remaining useful life must be reversed in the ratio of exempt turnover to total turnover.</p>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mb-4">

          <div className="sm:col-span-3"><label className="block text-xs font-semibold text-muted-foreground mb-1.5 uppercase tracking-wider" htmlFor="itc-description">Description</label><input id="itc-description" type="text" value={capGood.description} onChange={e => setCapGood(prev => ({ ...prev, description: e.target.value }))} className="input-field" placeholder="e.g. Corrugator machine — plant 2" /></div>
          <div><label className="block text-xs font-semibold text-muted-foreground mb-1.5 uppercase tracking-wider" htmlFor="itc-value">Value (₹)</label><input id="itc-value" type="number" min="0" step="0.01" value={capGood.value || ''} onChange={e => setCapGood(prev => ({ ...prev, value: safeNum(e.target.value) }))} className="input-field text-right font-mono" placeholder="0.00" /></div>
          <div><label className="block text-xs font-semibold text-muted-foreground mb-1.5 uppercase tracking-wider" htmlFor="itc-gstRate">GST Rate (%)</label><input id="itc-gstRate" type="number" min="0" max="100" step="0.01" value={capGood.gstRate || ''} onChange={e => setCapGood(prev => ({ ...prev, gstRate: safeNum(e.target.value) }))} className="input-field text-right font-mono" placeholder="18" /></div>
          <div><label className="block text-xs font-semibold text-muted-foreground mb-1.5 uppercase tracking-wider" htmlFor="itc-purchaseDate">Purchase Date</label><DateInput id="itc-purchaseDate" value={capGood.dateOfPurchase} onChange={(iso) => setCapGood(prev => ({ ...prev, dateOfPurchase: iso }))} /></div>
          <div><label className="block text-xs font-semibold text-muted-foreground mb-1.5 uppercase tracking-wider" htmlFor="itc-exemptTurnover-2">Exempt Turnover (₹)</label><input id="itc-exemptTurnover-2" type="number" min="0" step="0.01" value={capGood.exemptTurnover || ''} onChange={e => setCapGood(prev => ({ ...prev, exemptTurnover: safeNum(e.target.value) }))} className="input-field text-right font-mono" placeholder="0.00" /></div>
          <div><label className="block text-xs font-semibold text-muted-foreground mb-1.5 uppercase tracking-wider" htmlFor="itc-totalTurnover-2">Total Turnover (₹, exempt + taxable)</label><input id="itc-totalTurnover-2" type="number" min="0" step="0.01" value={capGood.totalTurnover || ''} onChange={e => setCapGood(prev => ({ ...prev, totalTurnover: safeNum(e.target.value) }))} className="input-field text-right font-mono" placeholder="0.00" /></div>
          <div><label className="block text-xs font-semibold text-muted-foreground mb-1.5 uppercase tracking-wider" htmlFor="itc-taxType">Tax Type</label>
            <ThemedSelect id="itc-taxType" value={capGood.taxType} onChange={e => setCapGood(prev => ({ ...prev, taxType: e.target.value as 'intra' | 'inter' }))} className="input-field cursor-pointer text-sm py-2">
              <option value="intra">Intra-state (CGST + SGST)</option>
              <option value="inter">Inter-state (IGST)</option>
            </ThemedSelect>
          </div>

          <div className="sm:col-span-3 flex justify-end">
            <button type="button" onClick={addCapGoodEntry} className="btn-primary px-6"><Icons.Calculator size={16} className="mr-2" /> Calculate</button>
          </div>
        </div>

        <div className="mb-4 p-3 rounded-lg bg-[var(--sb-info-soft)] border border-[color-mix(in_oklch,var(--sb-info)_20%,transparent)] flex items-start gap-2">
          <i className="fa-solid fa-circle-info text-[var(--sb-info-ink)] text-sm mt-0.5" aria-hidden="true"></i>
          <p className="text-xs text-[var(--sb-info-ink)] font-medium leading-5">Rule 43 CGST Rules — capital goods ITC is spread over 60 months. Reversal = ITC × (remaining months / 60) × exempt ratio.</p>
        </div>

        <div className="p-4 rounded-xl bg-[var(--sb-info-soft)] border border-[color-mix(in_oklch,var(--sb-info)_20%,transparent)] mb-4">
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 text-sm">
            <div><span className="block text-xs font-bold uppercase tracking-wider text-muted-foreground">Total ITC</span><span className="font-mono font-bold text-foreground">{formatCurrency(capGoodResult.totalItc)}</span></div>
            <div><span className="block text-xs font-bold uppercase tracking-wider text-muted-foreground">Months Used</span><span className="font-mono font-bold text-foreground">{capGoodResult.monthsUsed}</span></div>
            <div><span className="block text-xs font-bold uppercase tracking-wider text-muted-foreground">Remaining Months</span><span className="font-mono font-bold text-foreground">{capGoodResult.remainingMonths} / 60</span></div>
            <div><span className="block text-xs font-bold uppercase tracking-wider text-muted-foreground">Exempt %</span><span className="font-mono font-bold text-foreground">{capGoodResult.exemptRatio}%</span></div>
            <div><span className="block text-xs font-bold uppercase tracking-wider text-muted-foreground">ITC to Reverse</span><span className="font-mono font-bold text-destructive">{formatCurrency(capGoodResult.reversal)}</span></div>
          </div>
        </div>

        <div className="overflow-x-auto scrollbar-thin">
          <table className="sb-col-rules w-full text-left" aria-label="Rule 43 capital goods reversals">
            <thead className="bg-muted">
              <tr>
                <th scope="col" className="table-header border-none pl-3">Description</th>
                <th scope="col" className="table-header text-right border-none">Value</th>
                <th scope="col" className="table-header text-center border-none">GST %</th>
                <th scope="col" className="table-header text-center border-none">Purchase Date</th>
                <th scope="col" className="table-header text-center border-none">Months Used</th>
                <th scope="col" className="table-header text-center border-none">Remaining</th>
                <th scope="col" className="table-header text-right border-none">Exempt %</th>
                <th scope="col" className="table-header text-right border-none pr-3">Reversal</th>
                <th scope="col" className="table-header text-center border-none pr-3">Action</th>
              </tr>
            </thead>
            <tbody>
              {capGoodEntries.length === 0 ? (
                <EmptyTableState cols={9}><p className="text-sm text-muted-foreground font-medium py-2">No Rule 43 reversal entries recorded yet.</p></EmptyTableState>
              ) : capGoodEntries.map(e => (
                  <tr key={e.id} className="border-b border-border hover:bg-muted/50 transition-colors">
                    <td className="table-cell pl-3 font-semibold text-foreground">{e.description}</td>
                    <td className="table-cell text-right font-mono text-muted-foreground">{formatCurrency(e.value)}</td>
                    <td className="table-cell text-center font-mono text-muted-foreground">{e.gstRate}%</td>
                    <td className="table-cell text-center font-mono text-muted-foreground text-sm">{formatDate(e.dateOfPurchase)}</td>
                    <td className="table-cell text-center font-mono text-muted-foreground font-semibold">{e.monthsUsed}</td>
                    <td className="table-cell text-center font-mono text-muted-foreground">{e.remainingMonths} / 60</td>
                    <td className="table-cell text-right font-mono text-muted-foreground">{e.exemptPct}%</td>
                    <td className="table-cell text-right font-mono font-bold text-destructive pr-3">{formatCurrency(e.reversal)}</td>
                    <td className="table-cell text-center pr-3"><button type="button" onClick={() => removeCapGoodEntry(e.id)} title="Remove" className="text-xs uppercase tracking-wider bg-transparent text-destructive hover:text-destructive/80 font-semibold px-3 py-2 min-h-[40px] inline-flex items-center rounded font-bold transition-colors">Remove</button></td>
                  </tr>
              ))}
            </tbody>
            <tfoot><tr className="border-t-2 border-border bg-muted">
              <td className="table-cell font-bold text-foreground pl-3" colSpan={7}>TOTAL RULE 43 REVERSAL</td>
              <td className="table-cell text-right font-mono font-bold text-destructive pr-3">{formatCurrency(capGoodTotals)}</td>
              <td className="table-cell pr-3"></td>
            </tr></tfoot>
          </table>
        </div>
      </div>

      <div className="card p-6">
        <h3 className="text-xs font-bold text-muted-foreground uppercase tracking-widest mb-3 pb-1.5 border-b border-border">ITC Ledger Summary</h3>
        <div className="overflow-x-auto scrollbar-thin">
          <table className="sb-col-rules w-full text-left" aria-label="ITC ledger summary">
            <thead className="bg-muted">
              <tr>
                <th scope="col" className="table-header border-none pl-3">Tax Head</th>
                <th scope="col" className="table-header text-right border-none">Opening</th>
                <th scope="col" className="table-header text-right border-none">Claimed</th>
                <th scope="col" className="table-header text-right border-none">Reversed</th>
                <th scope="col" className="table-header text-right border-none pr-3">Closing</th>
              </tr>
            </thead>
            <tbody>
              {(['cgst', 'sgst', 'igst', 'cess'] as const).map(head => (
                <tr key={head} className="border-b border-border hover:bg-muted/50 transition-colors">
                  <td className="table-cell pl-3 font-bold text-foreground uppercase">{head}</td>
                  <td className="table-cell text-right font-mono text-muted-foreground">{formatCurrency(itcLedger.opening[head])}</td>
                  <td className="table-cell text-right font-mono text-primary font-semibold">{formatCurrency(itcLedger.claimed[head])}</td>
                  <td className="table-cell text-right font-mono text-destructive font-semibold">{formatCurrency(itcLedger.reversed[head])}</td>
                  <td className="table-cell text-right font-mono font-bold text-foreground pr-3">{formatCurrency(itcLedger.closing[head])}</td>
                </tr>
              ))}
            </tbody>
            <tfoot><tr className="border-t-2 border-border bg-muted">
              <td className="table-cell font-bold text-foreground pl-3">TOTAL</td>
              <td className="table-cell text-right font-mono text-muted-foreground">{formatCurrency(itcLedger.opening.cgst + itcLedger.opening.sgst + itcLedger.opening.igst + itcLedger.opening.cess)}</td>
              <td className="table-cell text-right font-mono text-primary font-bold">{formatCurrency(itcLedger.claimed.cgst + itcLedger.claimed.sgst + itcLedger.claimed.igst + itcLedger.claimed.cess)}</td>
              <td className="table-cell text-right font-mono text-destructive font-bold">{formatCurrency(itcLedger.reversed.cgst + itcLedger.reversed.sgst + itcLedger.reversed.igst + itcLedger.reversed.cess)}</td>
              <td className="table-cell text-right font-mono font-bold text-foreground pr-3">{formatCurrency(itcLedger.closing.cgst + itcLedger.closing.sgst + itcLedger.closing.igst + itcLedger.closing.cess)}</td>
            </tr></tfoot>
          </table>
        </div>
      </div>
    </div>
  );
}

export default React.memo(ItcReversalPanel);
