'use client';
import { useState, useEffect, useMemo } from 'react';
import { FILING_KEY, MONTH_LABELS } from './gstReportsConstants';
import type { LogAction, ShowToast } from './gstReportsTypes';
import { todayISO, dateToLocalISO, MS_PER_DAY } from '@/utils';
import type { Invoice } from '@/types';
import ThemedSelect from '@/components/Common/ThemedSelect';

export interface FilingStatusTrackerProps {
  logAction?: LogAction;
  showToast: ShowToast;
  ledger?: Invoice[];
}

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export default function FilingStatusTracker({ logAction, showToast, ledger = [] }: FilingStatusTrackerProps) {
  const [filingData, setFilingData] = useState<Record<string, { gstr1?: string; gstr3b?: string }>>(() => {
    try {
      const saved = localStorage.getItem(FILING_KEY);
      if (saved) return JSON.parse(saved);
    } catch {  }
    return {};
  });
  const [fy, setFy] = useState(() => {
    const now = new Date();
    const m = now.getMonth();
    const y = now.getFullYear();
    const sy = m >= 3 ? y : y - 1;
    return `${sy}-${String(sy + 1).slice(2)}`;
  });

  useEffect(() => {
    try { localStorage.setItem(FILING_KEY, JSON.stringify(filingData)); } catch {  }
  }, [filingData]);

  const { earliestIso, activeMonths } = useMemo(() => {
    let min = '';
    const months = new Set<string>();
    for (const inv of ledger) {
      const d = inv?.date;
      if (typeof d !== 'string' || !ISO_DATE_RE.test(d)) continue;
      if (!min || d < min) min = d;
      months.add(d.substring(0, 7));
    }
    return { earliestIso: min || null, activeMonths: months };
  }, [ledger]);
  const earliestMonth = earliestIso ? earliestIso.substring(0, 7) : null;

  const saveFiling = (data: Record<string, { gstr1?: string; gstr3b?: string }>) => {
    setFilingData(data);
  };

  const markFiled = (month: string, type: 'gstr1' | 'gstr3b') => {
    const today = todayISO();
    saveFiling({ ...filingData, [month]: { ...filingData[month], [type]: today } });
    if (logAction) logAction('FILE', type.toUpperCase(), month, `${type.toUpperCase()} filed for ${month}`, `Filed on ${today}`);
    showToast(`${type.toUpperCase()} marked as filed for ${month}.`, 'success');
  };

  const unmarkFiled = (month: string, type: 'gstr1' | 'gstr3b') => {
    const next = { ...filingData, [month]: { ...(filingData[month] || {}) } };
    if (next[month]) { delete next[month][type]; if (!next[month].gstr1 && !next[month].gstr3b) delete next[month]; }
    saveFiling(next);
    if (logAction) logAction('UNFILE', type.toUpperCase(), month, `${type.toUpperCase()} unfiled for ${month}`, 'Filing status removed');
    showToast(`${type.toUpperCase()} unfiled for ${month}.`, 'warning');
  };

  const [sy] = fy.split('-').map(Number);
  const months: { key: string; label: string; year: number; month: number; dueDate: Date; gstr3bDue: Date }[] = [];
  for (let i = 0; i < 12; i++) {
    const m = ((3 + i) % 12);
    const y = sy + (i >= 9 ? 1 : 0);
    const dueDate = new Date(y, m + 1, 11);
    const gstr3bDue = new Date(y, m + 1, 20);
    months.push({ key: `${y}-${String(m + 1).padStart(2, '0')}`, label: `${MONTH_LABELS[i]} ${y}`, year: y, month: m, dueDate, gstr3bDue });
  }

  const todayStr = todayISO();

  const fyOptions = useMemo(() => {
    const n = new Date();
    const currentFyStart = (n.getMonth() >= 3 ? n.getFullYear() : n.getFullYear() - 1);
    let earliestFyStart: number | null = null;
    if (earliestIso) {
      const y = parseInt(earliestIso.substring(0, 4), 10);
      const m = parseInt(earliestIso.substring(5, 7), 10);
      earliestFyStart = m >= 4 ? y : y - 1;
    }
    const minStart = Math.min(currentFyStart - 4, earliestFyStart ?? currentFyStart);
    const out: number[] = [];
    for (let s = currentFyStart; s >= minStart; s--) out.push(s);
    return out;
  }, [earliestIso]);

  const renderNeutralChip = (label: string, title: string) => (
    <span className="inline-flex items-center gap-1 text-xs font-bold text-muted-foreground bg-muted border border-dashed border-border rounded-md px-2 py-1" title={title}>
      <i className="fa-solid fa-minus" aria-hidden="true"></i> {label}
    </span>
  );

  return (
    <div className="card p-6">
      <div className="flex items-center justify-between mb-4">
        <h3 className="text-sm font-semibold text-foreground uppercase tracking-wider flex items-center">
          <i className="fa-solid fa-calendar-check text-primary mr-2" aria-hidden="true"></i>
          Filing Status — FY {fy}
        </h3>
        <ThemedSelect aria-label="Select financial year" value={fy} onChange={(e) => setFy(e.target.value)} className="text-xs border border-border rounded-md px-2 py-1 bg-card font-medium cursor-pointer">
          {fyOptions.map(s => <option key={s} value={`${s}-${String(s + 1).slice(2)}`}>FY {s}-{String(s + 1).slice(2)}</option>)}
        </ThemedSelect>
      </div>
      <p className="text-xs text-muted-foreground mb-3 font-medium">
        {earliestIso
          ? <>Tracking from <span className="font-bold text-foreground">{earliestIso.split('-').reverse().join('/')}</span> — the date of your earliest saved bill. Months with no transactions are never marked Overdue.</>
          : <>No bills saved yet — filing tracking will start from the month of your earliest saved bill.</>}
      </p>
      <div className="overflow-x-auto scrollbar-thin">
        <table className="sb-col-rules w-full text-left" aria-label="GstReports register">
          <thead>
            <tr className="border-b border-border">
              <th scope="col" className="table-header text-left">Month</th>
              <th scope="col" className="table-header text-left">Due Date</th>
              <th scope="col" className="table-header text-center">GSTR-1</th>
              <th scope="col" className="table-header text-center">GSTR-3B</th>
              <th scope="col" className="table-header text-left">Actions</th>
            </tr>
          </thead>
          <tbody>
            {months.map(mo => {
              const filed = filingData[mo.key] || {};
              const beforeFirst = !earliestMonth || mo.key < earliestMonth;
              const noActivity = !beforeFirst && !activeMonths.has(mo.key);
              const neutral = beforeFirst ? 'No Data' : noActivity ? 'No Transactions' : null;
              const neutralTitle = beforeFirst
                ? 'This month is before your earliest saved bill — nothing to track.'
                : 'No transactions were saved in this month.';
              const statusFor = (which: 'gstr1' | 'gstr3b'): 'filed' | 'overdue' | 'pending' | 'neutral' => {
                if (filed[which]) return 'filed';
                if (neutral) return 'neutral';
                const due = which === 'gstr1' ? mo.dueDate : mo.gstr3bDue;
                return todayStr > dateToLocalISO(due) ? 'overdue' : 'pending';
              };
              const gstr1Status = statusFor('gstr1');
              const gstr3bStatus = statusFor('gstr3b');
              const nextDue = filed.gstr1 ? mo.gstr3bDue : mo.dueDate;
              const dueDateStr = dateToLocalISO(nextDue).split('-').reverse().join('/'); 
              const showCountdown = !neutral && (!filed.gstr1 || !filed.gstr3b);
              const nowMs = new Date(todayStr + 'T00:00:00').getTime();
              const daysToDeadline = Math.ceil((nextDue.getTime() - nowMs) / MS_PER_DAY);
              const countdownStr = daysToDeadline > 0 ? `${daysToDeadline} day${daysToDeadline === 1 ? '' : 's'} left` : daysToDeadline === 0 ? 'Due today' : `${Math.abs(daysToDeadline)} day${Math.abs(daysToDeadline) === 1 ? '' : 's'} overdue`;
              const statusChip = (status: 'filed' | 'overdue' | 'pending' | 'neutral', filedDate?: string) => {
                if (status === 'filed') {
                  return <span className="inline-flex items-center gap-1 text-xs font-bold text-primary bg-primary/10 border border-primary/20 rounded-md px-2 py-1"><i className="fa-solid fa-circle-check" aria-hidden="true"></i> Filed {filedDate}</span>;
                }
                if (status === 'overdue') {
                  return <span className="inline-flex items-center gap-1 text-xs font-bold text-[var(--sb-danger-ink)] bg-[var(--sb-danger-soft)] border border-[var(--sb-danger)]/30 rounded-md px-2 py-1"><i className="fa-solid fa-triangle-exclamation" aria-hidden="true"></i> Overdue</span>;
                }
                if (status === 'neutral') {
                  return renderNeutralChip(neutral as string, neutralTitle);
                }
                return <span className="inline-flex items-center gap-1 text-xs font-bold text-foreground bg-muted border border-border rounded-md px-2 py-1"><i className="fa-solid fa-clock" aria-hidden="true"></i> Not Filed</span>;
              };
              return (
                <tr key={mo.key} className={`border-b border-border ${neutral ? 'opacity-70' : 'hover:bg-muted'}`}>
                  <td className="table-cell font-semibold text-muted-foreground text-left">{mo.label}</td>
                  <td className="table-cell text-muted-foreground text-sm text-left tabular-nums">{dueDateStr}{showCountdown && <span className={`block text-xs font-semibold ${daysToDeadline <= 2 ? 'text-destructive' : daysToDeadline <= 7 ? 'text-[var(--sb-warning-ink)]' : 'text-muted-foreground'}`}>{countdownStr}</span>}</td>
                  <td className="table-cell text-center">{statusChip(gstr1Status, filed.gstr1)}</td>
                  <td className="table-cell text-center">{statusChip(gstr3bStatus, filed.gstr3b)}</td>
                  <td className="table-cell text-left">
                    <div className="flex items-center gap-1">
                      <button type="button" aria-label={filed.gstr1 ? 'Unmark GSTR-1 as filed' : 'Mark GSTR-1 as filed'} onClick={() => filed.gstr1 ? unmarkFiled(mo.key, 'gstr1') : markFiled(mo.key, 'gstr1')} className={`text-xs font-bold px-2.5 py-1 rounded border transition-colors ${filed.gstr1 ? 'text-muted-foreground border-border hover:bg-secondary' : 'text-primary border-primary bg-primary/20 hover:bg-primary/30'}`} title={filed.gstr1 ? 'Unmark GSTR-1' : 'Mark GSTR-1 as Filed'}>
                        {filed.gstr1 ? <i className="fa-solid fa-rotate-left" aria-hidden="true"></i> : 'GSTR-1 ✓'}
                      </button>
                      <button type="button" aria-label={filed.gstr3b ? 'Unmark GSTR-3B as filed' : 'Mark GSTR-3B as filed'} onClick={() => filed.gstr3b ? unmarkFiled(mo.key, 'gstr3b') : markFiled(mo.key, 'gstr3b')} className={`text-xs font-bold px-2.5 py-1 rounded border transition-colors ${filed.gstr3b ? 'text-muted-foreground border-border hover:bg-secondary' : 'text-primary border-primary bg-primary/20 hover:bg-primary/30'}`} title={filed.gstr3b ? 'Unmark GSTR-3B' : 'Mark GSTR-3B as Filed'}>
                        {filed.gstr3b ? <i className="fa-solid fa-rotate-left" aria-hidden="true"></i> : 'GSTR-3B ✓'}
                      </button>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="text-xs text-muted-foreground mt-3 italic">GSTR-1 is due on the 11th and GSTR-3B on the 20th of the following month. Late filing attracts ₹50/day (max ₹5,000) for non-nil returns and ₹20/day (max ₹2,000) for nil returns under Section 47 CGST Act.</p>
    </div>
  );
}
