'use client';
import React, { useState, useEffect } from 'react';
import { Icons } from '@/components/Common';
import { LOCAL_STORAGE_KEYS } from '@/constants';

import type { SettingsPanelProps } from './settings/settingsTypes';
import { SETTINGS_TABS, SETTINGS_SEARCH_INDEX } from './settings/settingsConstants';
import PreferencesTab from './settings/PreferencesTab';
import GoogleDriveTab from './settings/GoogleDriveTab';
import ApiKeysTab from './settings/ApiKeysTab';
import SecurityTab from './settings/SecurityTab';
import DataManagementTab from './settings/DataManagementTab';

function SettingsPanel(props: SettingsPanelProps) {
  const {
    darkMode, setDarkMode,
    apiKeys, setApiKeys,
    tempApiKeys, setTempApiKeys,
    gdriveState, setGdriveState,
    gdriveStateRef,
    isOnline,
    showToast, confirmAction, navigateTo, logAction,
    companies, setCompanies,
    activeCompanyId, setActiveCompanyId,
    backupDirHandle,
    setExportModalState,
    setCustomResetState,
    setCsvImportState,
    handleSelectBackupDir, handleFactoryReset,
    handleCloseFinancialYear, handleRestoreFyArchive, handleViewFyArchive,
    fyCloseYear, setFyCloseYear, fyArchives, fyYearOptions,
    animationsEnabled, setAnimationsEnabled,
    settingsTab, setSettingsTab,
    askBackupBeforeReset,
  } = props;

const [showApiKeys, setShowApiKeys] = useState(false);
const [fontSize, setFontSize] = useState<'small' | 'medium' | 'large' | 'xl'>(() => {
  if (typeof window === 'undefined') return 'medium';
  try { return (localStorage.getItem(LOCAL_STORAGE_KEYS.A11Y_FONT_SIZE) as 'small' | 'medium' | 'large' | 'xl') || 'medium'; } catch { return 'medium'; }
});
const [smoothScroll, setSmoothScroll] = useState<boolean>(() => {
  if (typeof window === 'undefined') return true;
  try { return localStorage.getItem(LOCAL_STORAGE_KEYS.SMOOTH_SCROLL) !== '0'; } catch { return true; }
});
useEffect(() => {
  if (typeof document !== 'undefined') {
    document.documentElement.classList.toggle('smooth-scroll', smoothScroll);
    try { localStorage.setItem(LOCAL_STORAGE_KEYS.SMOOTH_SCROLL, smoothScroll ? '1' : '0'); } catch {  }
  }
}, [smoothScroll]);
const [animationSpeed, setAnimationSpeed] = useState<string>(() => {
  if (typeof window === 'undefined') return '1x';
  try { return localStorage.getItem(LOCAL_STORAGE_KEYS.ANIMATION_SPEED) || '1x'; } catch { return '1x'; }
});
useEffect(() => {
  if (typeof document !== 'undefined') {
    const multiplier = parseFloat(animationSpeed) || 1;
    if (multiplier <= 0) return;
    const val = String(1 / multiplier);
    document.documentElement.style.setProperty('--animation-speed', val);
  }
}, [animationSpeed]);
const [settingsSearch, setSettingsSearch] = useState('');
const handleSettingsSearch = (q: string) => {
  setSettingsSearch(q);
  const trimmed = q.trim().toLowerCase();
  if (!trimmed) return;
  const match = SETTINGS_SEARCH_INDEX.find(entry => entry.keywords.some(kw => {
    const kwLower = kw.toLowerCase();
    return kwLower.includes(trimmed) || trimmed.includes(kwLower);
  }));
  if (match) setSettingsTab(match.tab);
};
const handleSettingsTabKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>) => {
  if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
    e.preventDefault();
    const idx = SETTINGS_TABS.findIndex(t => t.id === settingsTab);
    const next = e.key === 'ArrowRight'
      ? (idx + 1) % SETTINGS_TABS.length
      : (idx - 1 + SETTINGS_TABS.length) % SETTINGS_TABS.length;
    setSettingsTab(SETTINGS_TABS[next].id);
    const tablist = e.currentTarget.parentElement;
    const buttons = tablist?.querySelectorAll<HTMLButtonElement>('[role="tab"]');
    buttons?.[next]?.focus();
  } else if (e.key === 'Home') {
    e.preventDefault();
    setSettingsTab(SETTINGS_TABS[0].id);
    const tablist = e.currentTarget.parentElement;
    const buttons = tablist?.querySelectorAll<HTMLButtonElement>('[role="tab"]');
    buttons?.[0]?.focus();
  } else if (e.key === 'End') {
    e.preventDefault();
    setSettingsTab(SETTINGS_TABS[SETTINGS_TABS.length - 1].id);
    const tablist = e.currentTarget.parentElement;
    const buttons = tablist?.querySelectorAll<HTMLButtonElement>('[role="tab"]');
    buttons?.[buttons.length - 1]?.focus();
  }
};

return (
<div className="space-y-4 animate-fade-in">
<h1 className="sr-only">Settings</h1>
<div className="flex items-center justify-between pb-2 border-b border-border"><h2 className="section-title"><Icons.Settings className="mr-3 text-primary" /> System Settings</h2></div>

<div className="card overflow-hidden p-0">
<div className="settings-tabbar px-4 pt-4 pb-3">

<div className="mb-2.5 relative">
<span className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground"><i className="fa-solid fa-magnifying-glass text-xs" aria-hidden="true"></i></span>
<input type="text" aria-label="Search settings" value={settingsSearch} onChange={(e) => handleSettingsSearch(e.target.value)} placeholder="Search settings (e.g. backup, gemini, theme)..." className="input-field pl-8 h-9 py-0 text-sm border-border" />
</div>

<div role="tablist" aria-label="Settings sections" className="settings-tablist gap-1.5" id="settings-tablist">

{SETTINGS_TABS.map(t => (
<button key={t.id} type="button" role="tab" id={`tab-${t.id}`} aria-selected={settingsTab === t.id} aria-controls={`tabpanel-${t.id}`} tabIndex={settingsTab === t.id ? 0 : -1} onKeyDown={handleSettingsTabKeyDown} onClick={() => setSettingsTab(t.id)} title={t.label} className={`h-9 min-w-0 px-1 flex items-center justify-center gap-1.5 rounded-lg text-sm leading-5 font-semibold transition-all duration-[var(--transition-press)] ${settingsTab === t.id ? "btn-primary !text-primary-foreground" : "settings-tab text-muted-foreground hover:text-foreground"}`}>{t.icon.startsWith('fa-brands') ? <i className={`${t.icon} text-xs shrink-0`} aria-hidden="true"></i> : <i className={`fa-solid fa-${t.icon} text-xs shrink-0`} aria-hidden="true"></i>}<span className="truncate">{t.label}</span></button>
))}
</div>
</div>

<div className="p-4" role="tabpanel" id={`tabpanel-${settingsTab}`} aria-labelledby={`tab-${settingsTab}`} tabIndex={0}>
{settingsTab === 'preferences' && (
  <PreferencesTab
    darkMode={darkMode}
    setDarkMode={setDarkMode}
    animationsEnabled={animationsEnabled}
    setAnimationsEnabled={setAnimationsEnabled}
    showToast={showToast}
    fontSize={fontSize}
    setFontSize={setFontSize}
    smoothScroll={smoothScroll}
    setSmoothScroll={setSmoothScroll}
    animationSpeed={animationSpeed}
    setAnimationSpeed={setAnimationSpeed}
  />
)}

{settingsTab === 'gdrive' && (
  <GoogleDriveTab
    gdriveState={gdriveState}
    setGdriveState={setGdriveState}
    gdriveStateRef={gdriveStateRef}
    isOnline={isOnline}
    activeCompanyId={activeCompanyId}
    companies={companies}
    setCompanies={setCompanies}
    setActiveCompanyId={setActiveCompanyId}
    showToast={showToast}
    backupDirHandle={backupDirHandle}
    handleSelectBackupDir={handleSelectBackupDir}
    confirmAction={confirmAction}
    logAction={logAction}
  />
)}
{settingsTab === 'api' && (
  <ApiKeysTab
    apiKeys={apiKeys}
    setApiKeys={setApiKeys}
    tempApiKeys={tempApiKeys}
    setTempApiKeys={setTempApiKeys}
    showApiKeys={showApiKeys}
    setShowApiKeys={setShowApiKeys}
    confirmAction={confirmAction}
    showToast={showToast}
    navigateTo={navigateTo}
  />
)}
{settingsTab === 'security' && (
  <SecurityTab
    showToast={showToast}
    confirmAction={confirmAction}
    logAction={logAction}
  />
)}
{settingsTab === 'data' && (
  <DataManagementTab
    setExportModalState={setExportModalState}
    setCustomResetState={setCustomResetState}
    setCsvImportState={setCsvImportState}
    confirmAction={confirmAction}
    askBackupBeforeReset={askBackupBeforeReset}
    handleFactoryReset={handleFactoryReset}
    companies={companies}
    setCompanies={setCompanies}
    setActiveCompanyId={setActiveCompanyId}
    fyCloseYear={fyCloseYear}
    setFyCloseYear={setFyCloseYear}
    fyYearOptions={fyYearOptions}
    fyArchives={fyArchives}
    handleCloseFinancialYear={handleCloseFinancialYear}
    handleRestoreFyArchive={handleRestoreFyArchive}
    handleViewFyArchive={handleViewFyArchive}
    showToast={showToast}
    logAction={logAction}
  />
)}
</div>
</div>
</div>
);
}

export default React.memo(SettingsPanel);
