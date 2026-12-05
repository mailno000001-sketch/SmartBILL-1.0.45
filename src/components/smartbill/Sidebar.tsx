'use client';

import React, { useState, useMemo, useEffect } from 'react';
import { SidebarItem } from './SidebarItem';
import { Icons } from '@/components/Common';
import { LOCAL_STORAGE_KEYS } from '@/constants';
import type { Company } from '@/types';
import ThemedSelect from '@/components/Common/ThemedSelect';

export interface SidebarProps {
  activeTab: string;
  showFullSidebar: boolean;
  handleSidebarItemClick: (_id: string) => void;
  isSidebarPinned: boolean;
  setIsSidebarPinned: React.Dispatch<React.SetStateAction<boolean>>;
  activeCompanyId: string;
  activeCompany: Company | Record<string, never>;
  companies: Record<string, Company>;
  handleCompanySwitch: (_id: string) => void;
  scannedDraftsCount: number;
  setIsSidebarHovered: React.Dispatch<React.SetStateAction<boolean>>;
  expandSidebar: () => void;
  scheduleSidebarCollapse: () => void;
}

interface SidebarSectionDef {
  id: string;
  label: string;
}

const SIDEBAR_LOGO_PX = 50;

const SIDEBAR_SECTIONS: SidebarSectionDef[] = [
  { id: 'overview', label: 'Overview' },
  { id: 'billing', label: 'Billing' },
  { id: 'compliance', label: 'GST & Compliance' },
  { id: 'purchases', label: 'Purchases' },
  { id: 'master', label: 'Master Data' },
  { id: 'system', label: 'System' },
];

type FlatItem = { id: string; label: string; icon: React.ReactNode; sectionLabel: string };
const FLAT_ITEMS: FlatItem[] = [
  { id: 'dashboard', label: 'Dashboard', icon: <Icons.Dashboard />, sectionLabel: 'Overview' },
  { id: 'edit', label: 'New Invoice', icon: <Icons.Plus />, sectionLabel: 'Overview' },
  { id: 'scan', label: 'AI Smart Scanner', icon: <Icons.Upload />, sectionLabel: 'Overview' },
  { id: 'scanned_drafts', label: 'Review Drafts', icon: <Icons.ListCheck />, sectionLabel: 'Overview' },
  { id: 'ledger', label: 'Sales Register', icon: <Icons.BookOpen />, sectionLabel: 'Billing' },
  { id: 'einvoice', label: 'E-Invoice', icon: <Icons.FileText />, sectionLabel: 'Billing' },
  { id: 'ewaybill', label: 'E-Way Bill', icon: <Icons.Upload />, sectionLabel: 'Billing' },
  { id: 'pnl', label: 'P&L Statement', icon: <Icons.MoneyBill />, sectionLabel: 'Billing' },
  { id: 'financial_reports', label: 'Financial Reports', icon: <Icons.ChartBar />, sectionLabel: 'Billing' },
  { id: 'accounting', label: 'Accounting', icon: <Icons.BookOpen />, sectionLabel: 'Billing' },
  { id: 'gst', label: 'GST Reports', icon: <Icons.Shield />, sectionLabel: 'GST & Compliance' },
  { id: 'itc_reversal', label: 'ITC Reversal', icon: <Icons.Shield />, sectionLabel: 'GST & Compliance' },
  { id: 'rcm', label: 'RCM Liability', icon: <Icons.Receipt />, sectionLabel: 'GST & Compliance' },
  { id: 'gst_payment', label: 'GST Payments', icon: <Icons.MoneyBill />, sectionLabel: 'GST & Compliance' },
  { id: 'purchases', label: 'Purchase Register', icon: <Icons.Receipt />, sectionLabel: 'Purchases' },
  { id: 'purchase_orders', label: 'Purchase Orders', icon: <Icons.FileText />, sectionLabel: 'Purchases' },
  { id: 'parties', label: 'Saved Parties', icon: <Icons.Users />, sectionLabel: 'Master Data' },
  { id: 'products', label: 'Products Registry', icon: <Icons.Tag />, sectionLabel: 'Master Data' },
  { id: 'vouchers', label: 'Vouchers', icon: <Icons.MoneyBill />, sectionLabel: 'Master Data' },
  { id: 'template', label: 'Invoice Templates', icon: <Icons.FileCode />, sectionLabel: 'System' },
  { id: 'companies', label: 'Manage Companies', icon: <Icons.Building />, sectionLabel: 'System' },
  { id: 'expenses', label: 'Expenses', icon: <Icons.MoneyBill />, sectionLabel: 'System' },
  { id: 'audit', label: 'Audit Log', icon: <Icons.ListCheck />, sectionLabel: 'System' },
  { id: 'diagnostics', label: 'Diagnostics & Repair', icon: <Icons.HeartPulse />, sectionLabel: 'System' },
  { id: 'settings', label: 'Settings & APIs', icon: <Icons.Settings />, sectionLabel: 'System' },
];

const ITEM_BY_ID: Map<string, FlatItem> = new Map(FLAT_ITEMS.map(it => [it.id, it]));

export function getTabLabel(tabId: string): string {
  return ITEM_BY_ID.get(tabId)?.label
    || tabId.replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
}

function Sidebar(props: SidebarProps) {
  const {
    activeTab,
    showFullSidebar,
    handleSidebarItemClick,
    isSidebarPinned,
    setIsSidebarPinned,
    activeCompanyId,
    activeCompany,
    companies,
    handleCompanySwitch,
    scannedDraftsCount,
    setIsSidebarHovered,
    expandSidebar,
    scheduleSidebarCollapse,
  } = props;

  const handleCompanySwitchWithConfirm = (id: string) => {
    if (id === activeCompanyId) return;
    handleCompanySwitch(id);
  };

  const [pinnedItems, setPinnedItems] = useState<string[]>(() => {
    try {
      const saved = typeof window !== 'undefined' ? window.localStorage.getItem(LOCAL_STORAGE_KEYS.PINNED_TABS) : null;
      return saved ? JSON.parse(saved) : [];
    } catch { return []; }
  });
  const togglePin = (id: string) => {
    setPinnedItems(prev => {
      const next = prev.includes(id) ? prev.filter(t => t !== id) : [...prev, id];
      try { window.localStorage.setItem(LOCAL_STORAGE_KEYS.PINNED_TABS, JSON.stringify(next)); } catch {  }
      return next;
    });
  };
  const pinnedNavItems = useMemo(
    () => pinnedItems.map(id => ITEM_BY_ID.get(id)).filter((it): it is FlatItem => !!it),
    [pinnedItems],
  );

  const [collapsedSections, setCollapsedSections] = useState<Set<string>>(() => {
    try {
      const saved = typeof window !== 'undefined' ? window.localStorage.getItem(LOCAL_STORAGE_KEYS.COLLAPSED_SECTIONS) : null;
      return new Set(saved ? JSON.parse(saved) : []);
    } catch { return new Set(); }
  });
  const toggleSection = (id: string) => {
    setCollapsedSections(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      try { window.localStorage.setItem(LOCAL_STORAGE_KEYS.COLLAPSED_SECTIONS, JSON.stringify(Array.from(next))); } catch {  }
      return next;
    });
  };

  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key !== LOCAL_STORAGE_KEYS.PINNED_TABS) return;
      try {
        const parsed = e.newValue ? JSON.parse(e.newValue) : [];
        setPinnedItems(prev => (JSON.stringify(parsed) === JSON.stringify(prev) ? prev : parsed));
      } catch {  }
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);
  const isCollapsed = (id: string) => collapsedSections.has(id);

  const renderSectionHeader = (section: SidebarSectionDef) => {
    if (!showFullSidebar) return <div className="px-3 mt-4 mb-1.5 pt-3 border-t border-sidebar-border" />;
    const collapsed = isCollapsed(section.id);
    return (
      <div className="px-3 mt-3 mb-3 pt-3 border-t border-sidebar-border">
        <h2 className="m-0">
          <button
            type="button"
            onClick={() => toggleSection(section.id)}
            className="w-full flex items-center justify-between text-xs font-semibold text-sidebar-foreground/70 dark:text-muted-foreground uppercase tracking-[0.15em] hover:text-foreground transition-colors focus:outline-none rounded px-1 py-2 min-h-[28px]"
            aria-expanded={!collapsed}
            aria-controls={`sidebar-section-${section.id}`}
            aria-label={collapsed ? `Expand ${section.label} section` : `Collapse ${section.label} section`}
          >
            <span>{section.label}</span>
            <i className={`fa-solid text-xs transition-transform ${collapsed ? 'fa-chevron-right' : 'fa-chevron-down'}`} aria-hidden="true"></i>
          </button>
        </h2>
      </div>
    );
  };

  const wrap = (sectionId: string, items: React.ReactNode) => (
    <div id={`sidebar-section-${sectionId}`} className={isCollapsed(sectionId) ? 'hidden' : ''}>{items}</div>
  );

  const overviewItems = (
    <>
      <SidebarItem id="dashboard" icon={<Icons.Dashboard />} label="Dashboard" isActive={activeTab === 'dashboard'} showFullSidebar={showFullSidebar} onClick={handleSidebarItemClick} isPinned={pinnedItems.includes("dashboard")} onTogglePin={togglePin} />
      <SidebarItem id="edit" icon={<Icons.Plus />} label="New Invoice" isActive={activeTab === 'edit'} showFullSidebar={showFullSidebar} onClick={handleSidebarItemClick} isPinned={pinnedItems.includes("edit")} onTogglePin={togglePin} />
      <SidebarItem id="scan" icon={<Icons.Upload />} label="AI Smart Scanner" isActive={activeTab === 'scan'} showFullSidebar={showFullSidebar} onClick={handleSidebarItemClick} isPinned={pinnedItems.includes("scan")} onTogglePin={togglePin} />
      <SidebarItem id="scanned_drafts" icon={<Icons.ListCheck />} label="Review Drafts" isActive={activeTab === 'scanned_drafts'} showFullSidebar={showFullSidebar} onClick={handleSidebarItemClick} badge={scannedDraftsCount} isPinned={pinnedItems.includes("scanned_drafts")} onTogglePin={togglePin} />
    </>
  );

  const billingItems = (
    <>
      <SidebarItem id="ledger" icon={<Icons.BookOpen />} label="Sales Register" isActive={activeTab === 'ledger'} showFullSidebar={showFullSidebar} onClick={handleSidebarItemClick} isPinned={pinnedItems.includes("ledger")} onTogglePin={togglePin} />
      <SidebarItem id="einvoice" icon={<Icons.FileText />} label="E-Invoice" isActive={activeTab === 'einvoice'} showFullSidebar={showFullSidebar} onClick={handleSidebarItemClick} isPinned={pinnedItems.includes("einvoice")} onTogglePin={togglePin} />
      <SidebarItem id="ewaybill" icon={<Icons.Upload />} label="E-Way Bill" isActive={activeTab === 'ewaybill'} showFullSidebar={showFullSidebar} onClick={handleSidebarItemClick} isPinned={pinnedItems.includes("ewaybill")} onTogglePin={togglePin} />
      <SidebarItem id="pnl" icon={<Icons.MoneyBill />} label="P&L Statement" isActive={activeTab === 'pnl'} showFullSidebar={showFullSidebar} onClick={handleSidebarItemClick} isPinned={pinnedItems.includes("pnl")} onTogglePin={togglePin} />
      <SidebarItem id="financial_reports" icon={<Icons.ChartBar />} label="Financial Reports" isActive={activeTab === 'financial_reports'} showFullSidebar={showFullSidebar} onClick={handleSidebarItemClick} isPinned={pinnedItems.includes("financial_reports")} onTogglePin={togglePin} />
      <SidebarItem id="accounting" icon={<Icons.BookOpen />} label="Accounting" isActive={activeTab === 'accounting'} showFullSidebar={showFullSidebar} onClick={handleSidebarItemClick} isPinned={pinnedItems.includes("accounting")} onTogglePin={togglePin} />
    </>
  );

  const complianceItems = (
    <>
      <SidebarItem id="gst" icon={<Icons.Shield />} label="GST Reports" isActive={activeTab === 'gst'} showFullSidebar={showFullSidebar} onClick={handleSidebarItemClick} isPinned={pinnedItems.includes("gst")} onTogglePin={togglePin} />
      <SidebarItem id="itc_reversal" icon={<Icons.Shield />} label="ITC Reversal" isActive={activeTab === 'itc_reversal'} showFullSidebar={showFullSidebar} onClick={handleSidebarItemClick} isPinned={pinnedItems.includes("itc_reversal")} onTogglePin={togglePin} />
      <SidebarItem id="rcm" icon={<Icons.Receipt />} label="RCM Liability" isActive={activeTab === 'rcm'} showFullSidebar={showFullSidebar} onClick={handleSidebarItemClick} isPinned={pinnedItems.includes("rcm")} onTogglePin={togglePin} />
      <SidebarItem id="gst_payment" icon={<Icons.MoneyBill />} label="GST Payments" isActive={activeTab === 'gst_payment'} showFullSidebar={showFullSidebar} onClick={handleSidebarItemClick} isPinned={pinnedItems.includes("gst_payment")} onTogglePin={togglePin} />
    </>
  );

  const purchasesItems = (
    <>
      <SidebarItem id="purchases" icon={<Icons.Receipt />} label="Purchase Register" isActive={activeTab === 'purchases'} showFullSidebar={showFullSidebar} onClick={handleSidebarItemClick} isPinned={pinnedItems.includes("purchases")} onTogglePin={togglePin} />
      <SidebarItem id="purchase_orders" icon={<Icons.FileText />} label="Purchase Orders" isActive={activeTab === 'purchase_orders'} showFullSidebar={showFullSidebar} onClick={handleSidebarItemClick} isPinned={pinnedItems.includes("purchase_orders")} onTogglePin={togglePin} />
    </>
  );

  const masterItems = (
    <>
      <SidebarItem id="parties" icon={<Icons.Users />} label="Saved Parties" isActive={activeTab === 'parties'} showFullSidebar={showFullSidebar} onClick={handleSidebarItemClick} isPinned={pinnedItems.includes("parties")} onTogglePin={togglePin} />
      <SidebarItem id="products" icon={<Icons.Tag />} label="Products Registry" isActive={activeTab === 'products'} showFullSidebar={showFullSidebar} onClick={handleSidebarItemClick} isPinned={pinnedItems.includes("products")} onTogglePin={togglePin} />
      <SidebarItem id="vouchers" icon={<Icons.MoneyBill />} label="Vouchers" isActive={activeTab === 'vouchers'} showFullSidebar={showFullSidebar} onClick={handleSidebarItemClick} isPinned={pinnedItems.includes("vouchers")} onTogglePin={togglePin} />
    </>
  );

  const systemItems = (
    <>
      <SidebarItem id="template" icon={<Icons.FileCode />} label="Invoice Templates" isActive={activeTab === 'template'} showFullSidebar={showFullSidebar} onClick={handleSidebarItemClick} isPinned={pinnedItems.includes("template")} onTogglePin={togglePin} />
      <SidebarItem id="companies" icon={<Icons.Building />} label="Manage Companies" isActive={activeTab === 'companies'} showFullSidebar={showFullSidebar} onClick={handleSidebarItemClick} isPinned={pinnedItems.includes("companies")} onTogglePin={togglePin} />
      <SidebarItem id="expenses" icon={<Icons.MoneyBill />} label="Expenses" isActive={activeTab === 'expenses'} showFullSidebar={showFullSidebar} onClick={handleSidebarItemClick} isPinned={pinnedItems.includes("expenses")} onTogglePin={togglePin} />
      <SidebarItem id="audit" icon={<Icons.ListCheck />} label="Audit Log" isActive={activeTab === 'audit'} showFullSidebar={showFullSidebar} onClick={handleSidebarItemClick} isPinned={pinnedItems.includes("audit")} onTogglePin={togglePin} />

      <SidebarItem id="diagnostics" icon={<Icons.HeartPulse />} label="Diagnostics & Repair" isActive={activeTab === 'diagnostics'} showFullSidebar={showFullSidebar} onClick={handleSidebarItemClick} isPinned={pinnedItems.includes("diagnostics")} onTogglePin={togglePin} />
      <SidebarItem id="settings" icon={<Icons.Settings />} label="Settings & APIs" isActive={activeTab === 'settings'} showFullSidebar={showFullSidebar} onClick={handleSidebarItemClick} isPinned={pinnedItems.includes("settings")} onTogglePin={togglePin} />
    </>
  );

  const sectionItems: Record<string, React.ReactNode> = {
    overview: overviewItems,
    billing: billingItems,
    compliance: complianceItems,
    purchases: purchasesItems,
    master: masterItems,
    system: systemItems,
  };

  return (
    <>

      <div
        className={`sidebar-transition sticky top-0 h-full shrink-0 z-[var(--z-sidebar)] bg-sidebar text-sidebar-foreground border-r border-border overflow-hidden self-stretch ${showFullSidebar ? 'w-[var(--sidebar-w)] translate-x-0 opacity-100' : 'w-0 translate-x-0 opacity-0 pointer-events-none'}`}
        onMouseEnter={expandSidebar}
        onMouseLeave={scheduleSidebarCollapse}
        aria-hidden={!showFullSidebar}
        inert={!showFullSidebar ? true : undefined}
        role="navigation"
        aria-label="Main navigation"
      >

        <div className="w-[var(--sidebar-w)] h-full flex flex-col">

        <div className="px-3 py-3 border-b border-sidebar-border shrink-0 overflow-hidden">
          {showFullSidebar ? (
            <div className="w-full">
              <div className="flex items-center gap-2.5 mb-3.5 select-none">
                <div className="shrink-0" aria-hidden="true">

                  {/* eslint-disable-next-line @next/next/no-img-element -- static asset, no optimization benefit */}
                  <img src="/smartbill-logo.png" alt="" className="shrink-0" style={{ width: SIDEBAR_LOGO_PX, height: SIDEBAR_LOGO_PX }} />
                </div>
                <div className="min-w-0">

                  <div className="text-[22px] font-extrabold tracking-tight leading-none"><span className="text-[var(--brand-word-smart)]">Smart</span><span className="text-[var(--brand-word-bill)]">BILL</span></div>

                  <div className="text-xs leading-4 font-semibold uppercase tracking-[0.12em] text-sidebar-foreground/50 mt-1">GST Invoice Manager</div>
                </div>
              </div>
              <label className="block text-xs font-semibold text-sidebar-foreground/70 uppercase tracking-[0.15em] mb-1.5 px-1">Active Profile</label>
              <div className="relative group">
                <div className="absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"><Icons.Building className="text-sidebar-primary" size={13} /></div>
                <ThemedSelect
                  value={activeCompanyId}
                  aria-label="Active Profile"
                  aria-describedby={activeCompany?.isCompositionDealer ? 'sidebar-company-composition-status' : undefined}
                  onChange={(e) => handleCompanySwitchWithConfirm(e.target.value)}
                  className="w-full bg-sidebar text-sidebar-foreground border border-sidebar-border rounded-lg pl-8 pr-3.5 py-2 text-sm font-semibold outline-none focus:border-sidebar-ring cursor-pointer appearance-none transition-colors hover:bg-sidebar-accent/50"
                >
                  {Object.values(companies).map(c => <option key={c.id} value={c.id} className="bg-card text-foreground">{c.name}</option>)}
                </ThemedSelect>
              </div>
              {activeCompany?.isCompositionDealer && (
                <div id="sidebar-company-composition-status" className="mt-1.5 inline-flex items-center gap-1 text-xs font-semibold uppercase tracking-wider bg-[color-mix(in_oklch,var(--sb-warning)_10%,transparent)] text-[var(--sb-warning-ink)] border border-[color-mix(in_oklch,var(--sb-warning)_20%,transparent)] rounded px-2 py-0.5">
                  <i className="fa-solid fa-percent text-xs" aria-hidden="true"></i> Composition · {activeCompany.compositionRate || 1}%
                </div>
              )}

            </div>
          ) : (
            <div className="w-full flex justify-center items-center relative">
              <button type="button" onClick={() => setIsSidebarHovered(true)} className="w-9 h-9 bg-secondary dark:bg-card/80 rounded-lg flex items-center justify-center border border-border hover:border-primary/30 hover:bg-accent dark:hover:bg-secondary transition-colors" title={`${(activeCompany || {}).name || ''}${activeCompany?.isCompositionDealer ? ` (Composition Dealer · ${activeCompany.compositionRate || 1}%)` : ''}`} aria-label="Expand sidebar">
                <Icons.Building className="text-sidebar-primary" size={16} />

                {activeCompany?.isCompositionDealer && (
                  <span className="absolute -top-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-[var(--sb-warning)] border-2 border-background" title="Composition Dealer" aria-label="Composition dealer" />
                )}
              </button>
            </div>
          )}
        </div>

        <div className="flex-1 overflow-y-auto overflow-x-hidden px-2 py-2 sidebar-scroll">
          <div dir="ltr">

          {showFullSidebar && pinnedNavItems.length > 0 && (
            <div className="px-2 mb-1">
              <div className="px-1 mb-1 mt-1 flex items-center gap-1.5 text-xs font-semibold text-[var(--sb-warning-ink)] uppercase tracking-[0.15em]">
                <i className="fa-solid fa-thumbtack text-xs" aria-hidden="true" />
                <span>Pinned</span>
              </div>
              {pinnedNavItems.map((it) => (
                <div key={`pinned-${it.id}`} className="relative group/pin">

                  <SidebarItem
                    id={it.id}
                    icon={it.icon}
                    label={it.label}
                    isActive={activeTab === it.id}
                    showFullSidebar={showFullSidebar}
                    onClick={handleSidebarItemClick}
                    reserveTrailing
                  />
                  <button
                    type="button"
                    onClick={(e) => { e.stopPropagation(); togglePin(it.id); }}
                    className="absolute right-2 top-1/2 -translate-y-1/2 w-6 h-6 inline-flex items-center justify-center text-[var(--sb-warning-ink)] hover:text-[color-mix(in_oklch,var(--sb-warning)_80%,transparent)] rounded transition-colors opacity-0 group-hover/pin:opacity-100 focus:opacity-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    aria-label={`Remove ${it.label} from Pinned`}
                    title="Remove from Pinned"
                  >
                    <i className="fa-solid fa-xmark text-xs leading-none" aria-hidden="true" />
                  </button>
                </div>
              ))}
            </div>
          )}

          {SIDEBAR_SECTIONS.map(section => (
              <React.Fragment key={section.id}>
                {section.id === 'overview'
                  ? (showFullSidebar ? (
                    <div className="px-2 mb-3 mt-1">

                      <h2 className="m-0">
                      <button
                        type="button"
                        onClick={() => toggleSection(section.id)}
                        className="w-full flex items-center justify-between text-xs font-semibold text-sidebar-foreground/60 uppercase tracking-[0.15em] hover:text-sidebar-foreground transition-colors focus:outline-none rounded px-1 py-2 min-h-[28px]"
                        aria-expanded={!isCollapsed(section.id)}
                        aria-controls={`sidebar-section-${section.id}`}
                        aria-label={isCollapsed(section.id) ? `Expand ${section.label} section` : `Collapse ${section.label} section`}
                      >
                        <span>{section.label}</span>
                        <i className={`fa-solid text-xs transition-transform ${isCollapsed(section.id) ? 'fa-chevron-right' : 'fa-chevron-down'}`} aria-hidden="true"></i>
                      </button>
                      </h2>
                    </div>
                  ) : <div className="px-2 mb-1 mt-1 h-3" />)
                  : renderSectionHeader(section)
                }
                {wrap(section.id, sectionItems[section.id])}
              </React.Fragment>
            ))}
          </div>
        </div>

        <div className="p-2.5 border-t border-sidebar-border shrink-0 overflow-hidden">
          <button
            type="button"
            onClick={() => {
              if (isSidebarPinned) {
                setIsSidebarPinned(false);
                setIsSidebarHovered(false);
              } else {
                setIsSidebarPinned(true);
              }
            }}
            className="w-full flex items-center justify-center text-sidebar-foreground hover:text-sidebar-primary hover:bg-sidebar-accent rounded-lg py-2 transition-colors group"
            aria-label={isSidebarPinned ? 'Auto-hide sidebar' : 'Pin sidebar open'}
            aria-pressed={isSidebarPinned}
            title={isSidebarPinned ? 'Auto-hide sidebar (Ctrl+B)' : 'Pin sidebar open (Ctrl+B)'}
          >
            <i className={`fa-solid ${isSidebarPinned ? 'fa-angles-left' : 'fa-angles-right'} text-sm group-hover:text-sidebar-primary transition-colors`} aria-hidden="true"></i>
            {showFullSidebar && <span className="ml-2 text-xs font-medium tracking-wide">{isSidebarPinned ? 'Collapse' : 'Expand'}</span>}
          </button>
        </div>
      </div>
      </div>
    </>
  );
}

export default React.memo(Sidebar);
