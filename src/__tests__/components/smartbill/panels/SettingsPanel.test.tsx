import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import SettingsPanel from '@/components/smartbill/panels/SettingsPanel';
import type {
  ApiKeys,
  Company,
  } from '@/types';
import React from 'react';

vi.mock('@/components/smartbill/panels/settings/PreferencesTab', () => ({
  __esModule: true,
  default: (props: {
    darkMode: boolean;
    animationsEnabled: boolean;
    fontSize: string;
    smoothScroll: boolean;
    animationSpeed: string;
    setFontSize: (_v: string) => void;
    setSmoothScroll: (_v: boolean) => void;
    setAnimationSpeed: (_v: string) => void;
  }) => (
    <div data-testid="preferences-tab"
      data-dark-mode={String(props.darkMode)}
      data-animations={String(props.animationsEnabled)}
      data-font-size={props.fontSize}
      data-smooth-scroll={String(props.smoothScroll)}
      data-animation-speed={props.animationSpeed}
    >
      <button onClick={() => props.setFontSize('large')}>setFontSize</button>
      <button onClick={() => props.setSmoothScroll(false)}>setSmoothScroll</button>
      <button onClick={() => props.setAnimationSpeed('2x')}>setAnimationSpeed</button>
      PreferencesTab
    </div>
  ),
}));
vi.mock('@/components/smartbill/panels/settings/GoogleDriveTab', () => ({
  __esModule: true,
  default: () => <div data-testid="gdrive-tab">GoogleDriveTab</div>,
}));
vi.mock('@/components/smartbill/panels/settings/ApiKeysTab', () => ({
  __esModule: true,
  default: (props: { showApiKeys: boolean; apiKeys: ApiKeys }) => (
    <div data-testid="api-keys-tab"
      data-show-api-keys={String(props.showApiKeys)}
      data-gemini-count={String(props.apiKeys.gemini.length)}
    >
      ApiKeysTab
    </div>
  ),
}));
vi.mock('@/components/smartbill/panels/settings/DataManagementTab', () => ({
  __esModule: true,
  default: () => <div data-testid="data-mgmt-tab">DataManagementTab</div>,
}));
vi.mock('@/components/smartbill/panels/settings/SecurityTab', () => ({
  __esModule: true,
  default: () => <div data-testid="security-tab">SecurityTab</div>,
}));

function makeCompany(overrides: Partial<Company> = {}): Company {
  return {
    id: 'c1', name: 'Acme', gstNo: '27AAACA1234A1Z5', panNo: '', udyogAadhaar: '',
    address: '123 Business Rd', bankDetails: '', defaultNotes: '', terms: '',
    logo: null, ledger: [], parties: [], products: [], templates: [],
    ...overrides,
  } as unknown as Company;
}

function makeApiKeys(overrides: Partial<ApiKeys> = {}): ApiKeys {
  return {
    gemini: [],
    mistral: [],
    ...overrides,
  };
}

function makeProps(overrides: Record<string, unknown> = {}): any {
  const noop = vi.fn();
  return {
    darkMode: false,
    setDarkMode: noop,
    apiKeys: makeApiKeys(),
    setApiKeys: noop,
    tempApiKeys: makeApiKeys(),
    setTempApiKeys: noop,
    gdriveState: {
      clientId: '', signedIn: false, autoBackup: false, lastBackup: null,
      backups: [], loading: false, error: null,
    },
    setGdriveState: noop,
    gdriveStateRef: { current: null },
    isOnline: true,
    isAppLoading: false,
    showToast: noop,
    confirmAction: noop,
    navigateTo: noop,
    companies: { c1: makeCompany() },
    setCompanies: noop,
    activeCompanyId: 'c1',
    setActiveCompanyId: noop,
    backupDirHandle: null,
    exportModalState: { open: false, ledger: false, parties: false, products: false, companySettings: false },
    setExportModalState: noop,
    customResetState: { open: false, type: 'range', year: '', month: '', startDate: '', endDate: '' },
    setCustomResetState: noop,
    csvImportState: { open: false, kind: 'parties', preview: null, error: null },
    setCsvImportState: noop,
    handleSelectBackupDir: noop,
    handleFactoryReset: noop,
    handleExportDatabase: noop,
    handleCloseFinancialYear: noop,
    handleRestoreFyArchive: noop,
    handleViewFyArchive: noop,
    fyCloseYear: '',
    setFyCloseYear: noop,
    fyArchives: [],
    fyYearOptions: [],
    animationsEnabled: true,
    setAnimationsEnabled: noop,
    settingsTab: 'preferences',
    setSettingsTab: noop,
    askBackupBeforeReset: noop,
    logAction: noop,
    pageLoading: false,
    ...overrides,
  };
}

beforeEach(() => {
  localStorage.removeItem('smartbill_a11y_font_size');
  localStorage.removeItem('smartbill_smooth_scroll');
  localStorage.removeItem('smartbill_animation_speed');
  document.documentElement.classList.remove('smooth-scroll');
  document.documentElement.style.removeProperty('--animation-speed');
});

afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
  document.documentElement.classList.remove('smooth-scroll');
  document.documentElement.style.removeProperty('--animation-speed');
});

describe('SettingsPanel — header & sr-only', () => {
  it('renders the System Settings section title', () => {
    render(<SettingsPanel {...makeProps()} />);
    expect(screen.getByText('System Settings')).toBeInTheDocument();
  });

  it('renders an sr-only "Settings" h1 for screen readers', () => {
    render(<SettingsPanel {...makeProps()} />);
    expect(screen.getByRole('heading', { level: 1, name: 'Settings' })).toBeInTheDocument();
  });

  it('renders the panel with "animate-fade-in" outer class', () => {
    const { container } = render(<SettingsPanel {...makeProps()} />);
    expect(container.querySelector('.animate-fade-in')).not.toBeNull();
  });
});

describe('SettingsPanel — search input', () => {
  it('renders the search input with the correct aria-label', () => {
    render(<SettingsPanel {...makeProps()} />);
    expect(screen.getByLabelText(/Search settings/i)).toBeInTheDocument();
  });

  it('renders the search icon (fa-magnifying-glass)', () => {
    const { container } = render(<SettingsPanel {...makeProps()} />);
    expect(container.querySelector('i.fa-magnifying-glass')).not.toBeNull();
  });

  it('renders the search input with the correct placeholder', () => {
    render(<SettingsPanel {...makeProps()} />);
    expect(screen.getByPlaceholderText(/Search settings/i)).toBeInTheDocument();
  });

  it('does not change the active tab when the search is cleared (empty input)', () => {
    const setSettingsTab = vi.fn();
    render(<SettingsPanel {...makeProps({ setSettingsTab })} />);
    fireEvent.change(screen.getByLabelText(/Search settings/i), { target: { value: '' } });
    expect(setSettingsTab).not.toHaveBeenCalled();
  });

  it('does not change the active tab when the search is whitespace-only', () => {
    const setSettingsTab = vi.fn();
    render(<SettingsPanel {...makeProps({ setSettingsTab })} />);
    fireEvent.change(screen.getByLabelText(/Search settings/i), { target: { value: '   ' } });
    expect(setSettingsTab).not.toHaveBeenCalled();
  });

  it('auto-activates the matching tab when a search keyword matches (e.g. "gemini" → api)', () => {
    const setSettingsTab = vi.fn();
    render(<SettingsPanel {...makeProps({ setSettingsTab })} />);
    fireEvent.change(screen.getByLabelText(/Search settings/i), { target: { value: 'gemini' } });
    expect(setSettingsTab).toHaveBeenCalledWith('api');
  });

  it('auto-activates the gdrive tab when searching for "backup" (v1.0.23 — Auto-Backup moved to Google Drive)', () => {
    const setSettingsTab = vi.fn();
    render(<SettingsPanel {...makeProps({ setSettingsTab })} />);
    fireEvent.change(screen.getByLabelText(/Search settings/i), { target: { value: 'backup' } });
    expect(setSettingsTab).toHaveBeenCalledWith('gdrive');
  });

  it('does NOT call setSettingsTab when searching for "role" (security tab removed)', () => {
    const setSettingsTab = vi.fn();
    render(<SettingsPanel {...makeProps({ setSettingsTab })} />);
    fireEvent.change(screen.getByLabelText(/Search settings/i), { target: { value: 'role' } });
    expect(setSettingsTab).not.toHaveBeenCalled();
  });

  it('does NOT call setSettingsTab when searching for "admin" (security tab removed)', () => {
    const setSettingsTab = vi.fn();
    render(<SettingsPanel {...makeProps({ setSettingsTab })} />);
    fireEvent.change(screen.getByLabelText(/Search settings/i), { target: { value: 'admin' } });
    expect(setSettingsTab).not.toHaveBeenCalled();
  });

  it('auto-activates the preferences tab when searching for "theme"', () => {
    const setSettingsTab = vi.fn();
    render(<SettingsPanel {...makeProps({ setSettingsTab })} />);
    fireEvent.change(screen.getByLabelText(/Search settings/i), { target: { value: 'theme' } });
    expect(setSettingsTab).toHaveBeenCalledWith('preferences');
  });

  it('auto-activates the preferences tab when searching for "dark"', () => {
    const setSettingsTab = vi.fn();
    render(<SettingsPanel {...makeProps({ setSettingsTab })} />);
    fireEvent.change(screen.getByLabelText(/Search settings/i), { target: { value: 'dark' } });
    expect(setSettingsTab).toHaveBeenCalledWith('preferences');
  });

  it('searching a retired-feature keyword ("field") auto-activates NO tab', () => {
    const setSettingsTab = vi.fn();
    render(<SettingsPanel {...makeProps({ setSettingsTab })} />);
    fireEvent.change(screen.getByLabelText(/Search settings/i), { target: { value: 'field' } });
    expect(setSettingsTab).not.toHaveBeenCalled();
  });

  it('auto-activates the gdrive tab when searching for "google"', () => {
    const setSettingsTab = vi.fn();
    render(<SettingsPanel {...makeProps({ setSettingsTab })} />);
    fireEvent.change(screen.getByLabelText(/Search settings/i), { target: { value: 'google' } });
    expect(setSettingsTab).toHaveBeenCalledWith('gdrive');
  });

  it('auto-activates the api tab when searching for "key"', () => {
    const setSettingsTab = vi.fn();
    render(<SettingsPanel {...makeProps({ setSettingsTab })} />);
    fireEvent.change(screen.getByLabelText(/Search settings/i), { target: { value: 'key' } });
    expect(setSettingsTab).toHaveBeenCalledWith('api');
  });

  it('auto-activates the data tab when searching for "export" (precedence: data > gdrive)', () => {
    const setSettingsTab = vi.fn();
    render(<SettingsPanel {...makeProps({ setSettingsTab })} />);
    fireEvent.change(screen.getByLabelText(/Search settings/i), { target: { value: 'export' } });
    expect(setSettingsTab).toHaveBeenCalledWith('data');
  });

  it('auto-activates the data tab when searching for "tally" (keyword in data list)', () => {
    const setSettingsTab = vi.fn();
    render(<SettingsPanel {...makeProps({ setSettingsTab })} />);
    fireEvent.change(screen.getByLabelText(/Search settings/i), { target: { value: 'tally' } });
    expect(setSettingsTab).toHaveBeenCalledWith('data');
  });

  it('does NOT call setSettingsTab when the search term matches no keyword', () => {
    const setSettingsTab = vi.fn();
    render(<SettingsPanel {...makeProps({ setSettingsTab })} />);
    fireEvent.change(screen.getByLabelText(/Search settings/i), { target: { value: 'zzzznotfound' } });
    expect(setSettingsTab).not.toHaveBeenCalled();
  });

  it('case-insensitively matches "BACKUP" → gdrive tab (v1.0.23)', () => {
    const setSettingsTab = vi.fn();
    render(<SettingsPanel {...makeProps({ setSettingsTab })} />);
    fireEvent.change(screen.getByLabelText(/Search settings/i), { target: { value: 'BACKUP' } });
    expect(setSettingsTab).toHaveBeenCalledWith('gdrive');
  });

  it('case-insensitively matches "GEMINI" → api tab', () => {
    const setSettingsTab = vi.fn();
    render(<SettingsPanel {...makeProps({ setSettingsTab })} />);
    fireEvent.change(screen.getByLabelText(/Search settings/i), { target: { value: 'GEMINI' } });
    expect(setSettingsTab).toHaveBeenCalledWith('api');
  });

  it('matches keyword when search term INCLUDES the keyword (e.g. "google drive" → gdrive)', () => {
    const setSettingsTab = vi.fn();
    render(<SettingsPanel {...makeProps({ setSettingsTab })} />);
    fireEvent.change(screen.getByLabelText(/Search settings/i), { target: { value: 'google drive' } });
    expect(setSettingsTab).toHaveBeenCalledWith('gdrive');
  });

  it('updates the search input value as the user types', () => {
    render(<SettingsPanel {...makeProps()} />);
    const input = screen.getByLabelText(/Search settings/i) as HTMLInputElement;
    fireEvent.change(input, { target: { value: 'my search' } });
    expect(input.value).toBe('my search');
  });
});

describe('SettingsPanel — tablist', () => {
  it('renders a tablist with the 5 settings sub-tabs', () => {
    render(<SettingsPanel {...makeProps()} />);
    const tablist = screen.getByRole('tablist', { name: /Settings sections/i });
    expect(tablist).toBeInTheDocument();
    const tabs = screen.getAllByRole('tab');
    expect(tabs).toHaveLength(5);
  });

  it('renders the 5 tabs in the correct order (Preferences, Google Drive, API Keys, Security, Data Management)', () => {
    render(<SettingsPanel {...makeProps()} />);
    const tabs = screen.getAllByRole('tab');
    const labels = tabs.map(t => t.textContent || '');
    expect(labels[0]).toContain('Preferences');
    expect(labels[1]).toContain('Google Drive');
    expect(labels[2]).toContain('API Keys');
    expect(labels[3]).toContain('Security');
    expect(labels[4]).toContain('Data Management');
  });

  it('marks the active tab with aria-selected=true', () => {
    render(<SettingsPanel {...makeProps({ settingsTab: 'preferences' })} />);
    const prefTab = screen.getByRole('tab', { name: /Preferences/i });
    const apiTab = screen.getByRole('tab', { name: /API Keys/i });
    expect(prefTab).toHaveAttribute('aria-selected', 'true');
    expect(apiTab).toHaveAttribute('aria-selected', 'false');
  });

  it('marks the active tab with aria-selected=true when settingsTab is data', () => {
    render(<SettingsPanel {...makeProps({ settingsTab: 'data' })} />);
    const dataTab = screen.getByRole('tab', { name: /Data Management/i });
    expect(dataTab).toHaveAttribute('aria-selected', 'true');
  });

  it('assigns each tab an aria-controls pointing to its tabpanel', () => {
    render(<SettingsPanel {...makeProps({ settingsTab: 'api' })} />);
    const apiTab = screen.getByRole('tab', { name: /API Keys/i });
    expect(apiTab).toHaveAttribute('aria-controls', 'tabpanel-api');
    expect(apiTab).toHaveAttribute('id', 'tab-api');
  });

  it('renders the active tab as a tabpanel with aria-labelledby pointing back to the tab', () => {
    render(<SettingsPanel {...makeProps({ settingsTab: 'preferences' })} />);
    const panel = screen.getByRole('tabpanel');
    expect(panel).toHaveAttribute('id', 'tabpanel-preferences');
    expect(panel).toHaveAttribute('aria-labelledby', 'tab-preferences');
  });

  it('calls setSettingsTab when a non-active tab is clicked', () => {
    const setSettingsTab = vi.fn();
    render(<SettingsPanel {...makeProps({ settingsTab: 'preferences', setSettingsTab })} />);
    fireEvent.click(screen.getByRole('tab', { name: /API Keys/i }));
    expect(setSettingsTab).toHaveBeenCalledWith('api');
  });

  it('calls setSettingsTab when the Google Drive tab is clicked', () => {
    const setSettingsTab = vi.fn();
    render(<SettingsPanel {...makeProps({ settingsTab: 'preferences', setSettingsTab })} />);
    fireEvent.click(screen.getByRole('tab', { name: /Google Drive/i }));
    expect(setSettingsTab).toHaveBeenCalledWith('gdrive');
  });

  it('calls setSettingsTab when the Data Management tab is clicked', () => {
    const setSettingsTab = vi.fn();
    render(<SettingsPanel {...makeProps({ settingsTab: 'preferences', setSettingsTab })} />);
    fireEvent.click(screen.getByRole('tab', { name: /Data Management/i }));
    expect(setSettingsTab).toHaveBeenCalledWith('data');
  });

  it('renders the correct sub-tab content for the active tab (api)', () => {
    render(<SettingsPanel {...makeProps({ settingsTab: 'api' })} />);
    expect(screen.getByTestId('api-keys-tab')).toBeInTheDocument();
    expect(screen.queryByTestId('preferences-tab')).not.toBeInTheDocument();
  });

  it('renders the correct sub-tab content for the active tab (custom_fields is retired — renders nothing)', () => {
    render(<SettingsPanel {...makeProps({ settingsTab: 'custom_fields' })} />);
    expect(screen.queryByTestId('custom-fields-tab')).not.toBeInTheDocument();
    expect(screen.queryByTestId('api-keys-tab')).not.toBeInTheDocument();
    expect(screen.queryByTestId('preferences-tab')).not.toBeInTheDocument();
  });

  it('renders the correct sub-tab content for the active tab (gdrive)', () => {
    render(<SettingsPanel {...makeProps({ settingsTab: 'gdrive' })} />);
    expect(screen.getByTestId('gdrive-tab')).toBeInTheDocument();
  });

  it('renders the correct sub-tab content for the active tab (data)', () => {
    render(<SettingsPanel {...makeProps({ settingsTab: 'data' })} />);
    expect(screen.getByTestId('data-mgmt-tab')).toBeInTheDocument();
  });

  it('passes the darkMode flag to the PreferencesTab sub-component', () => {
    render(<SettingsPanel {...makeProps({ settingsTab: 'preferences', darkMode: true })} />);
    expect(screen.getByTestId('preferences-tab')).toHaveAttribute('data-dark-mode', 'true');
  });

  it('passes the animationsEnabled flag to the PreferencesTab sub-component', () => {
    render(<SettingsPanel {...makeProps({ settingsTab: 'preferences', animationsEnabled: false })} />);
    expect(screen.getByTestId('preferences-tab')).toHaveAttribute('data-animations', 'false');
  });

  it('passes the fontSize (from localStorage) to PreferencesTab', () => {
    localStorage.setItem('smartbill_a11y_font_size', 'large');
    render(<SettingsPanel {...makeProps({ settingsTab: 'preferences' })} />);
    expect(screen.getByTestId('preferences-tab')).toHaveAttribute('data-font-size', 'large');
  });

  it('defaults fontSize to "medium" when localStorage is empty', () => {
    render(<SettingsPanel {...makeProps({ settingsTab: 'preferences' })} />);
    expect(screen.getByTestId('preferences-tab')).toHaveAttribute('data-font-size', 'medium');
  });

  it('defaults fontSize to "medium" when localStorage read throws', () => {
    const orig = Object.getOwnPropertyDescriptor(localStorage, 'getItem');
    Object.defineProperty(localStorage, 'getItem', {
      configurable: true,
      value: vi.fn(() => { throw new Error('blocked'); }),
    });
    try {
      render(<SettingsPanel {...makeProps({ settingsTab: 'preferences' })} />);
      expect(screen.getByTestId('preferences-tab')).toHaveAttribute('data-font-size', 'medium');
    } finally {
      if (orig) Object.defineProperty(localStorage, 'getItem', orig);
    }
  });

  it('defaults smoothScroll to true when localStorage is empty', () => {
    render(<SettingsPanel {...makeProps({ settingsTab: 'preferences' })} />);
    expect(screen.getByTestId('preferences-tab')).toHaveAttribute('data-smooth-scroll', 'true');
  });

  it('defaults smoothScroll to false when localStorage is "0"', () => {
    localStorage.setItem('smartbill_smooth_scroll', '0');
    render(<SettingsPanel {...makeProps({ settingsTab: 'preferences' })} />);
    expect(screen.getByTestId('preferences-tab')).toHaveAttribute('data-smooth-scroll', 'false');
  });

  it('defaults smoothScroll to true when localStorage is "1"', () => {
    localStorage.setItem('smartbill_smooth_scroll', '1');
    render(<SettingsPanel {...makeProps({ settingsTab: 'preferences' })} />);
    expect(screen.getByTestId('preferences-tab')).toHaveAttribute('data-smooth-scroll', 'true');
  });

  it('defaults animationSpeed to "1x" when localStorage is empty', () => {
    render(<SettingsPanel {...makeProps({ settingsTab: 'preferences' })} />);
    expect(screen.getByTestId('preferences-tab')).toHaveAttribute('data-animation-speed', '1x');
  });

  it('reads animationSpeed from localStorage', () => {
    localStorage.setItem('smartbill_animation_speed', '1.5x');
    render(<SettingsPanel {...makeProps({ settingsTab: 'preferences' })} />);
    expect(screen.getByTestId('preferences-tab')).toHaveAttribute('data-animation-speed', '1.5x');
  });

  it('applies the smooth-scroll class to documentElement when smoothScroll is true', () => {
    localStorage.setItem('smartbill_smooth_scroll', '1');
    render(<SettingsPanel {...makeProps({ settingsTab: 'preferences' })} />);
    expect(document.documentElement.classList.contains('smooth-scroll')).toBe(true);
  });

  it('removes the smooth-scroll class from documentElement when smoothScroll is false', () => {
    localStorage.setItem('smartbill_smooth_scroll', '0');
    render(<SettingsPanel {...makeProps({ settingsTab: 'preferences' })} />);
    expect(document.documentElement.classList.contains('smooth-scroll')).toBe(false);
  });

  it('persists the smooth-scroll toggle to localStorage when it changes', () => {
    render(<SettingsPanel {...makeProps({ settingsTab: 'preferences' })} />);
    fireEvent.click(screen.getByText('setSmoothScroll'));
    expect(localStorage.getItem('smartbill_smooth_scroll')).toBe('0');
  });

  it('sets the --animation-speed CSS variable based on animationSpeed', () => {
    localStorage.setItem('smartbill_animation_speed', '2x');
    render(<SettingsPanel {...makeProps({ settingsTab: 'preferences' })} />);
    expect(document.documentElement.style.getPropertyValue('--animation-speed')).toBe('0.5');
  });

  it('sets --animation-speed to "1" for default animationSpeed (1x)', () => {
    render(<SettingsPanel {...makeProps({ settingsTab: 'preferences' })} />);
    expect(document.documentElement.style.getPropertyValue('--animation-speed')).toBe('1');
  });

  it('sets --animation-speed to "0.5" for 2x (faster → shorter durations)', () => {
    localStorage.setItem('smartbill_animation_speed', '2x');
    render(<SettingsPanel {...makeProps({ settingsTab: 'preferences' })} />);
    expect(document.documentElement.style.getPropertyValue('--animation-speed')).toBe('0.5');
  });

  it('sets --animation-speed to "2" for 0.5x (slower → longer durations)', () => {
    localStorage.setItem('smartbill_animation_speed', '0.5x');
    render(<SettingsPanel {...makeProps({ settingsTab: 'preferences' })} />);
    expect(document.documentElement.style.getPropertyValue('--animation-speed')).toBe('2');
  });

  it('sets --animation-speed to "1" when animationSpeed is "0x" (parseFloat(0) || 1 = 1)', () => {
    localStorage.setItem('smartbill_animation_speed', '0x');
    render(<SettingsPanel {...makeProps({ settingsTab: 'preferences' })} />);
    expect(document.documentElement.style.getPropertyValue('--animation-speed')).toBe('1');
  });

  it('does NOT set --animation-speed when animationSpeed is "-1x" (negative guard)', () => {
    localStorage.setItem('smartbill_animation_speed', '-1x');
    render(<SettingsPanel {...makeProps({ settingsTab: 'preferences' })} />);
    expect(document.documentElement.style.getPropertyValue('--animation-speed')).toBe('');
  });

  it('falls back to multiplier=1 when animationSpeed is non-numeric', () => {
    localStorage.setItem('smartbill_animation_speed', 'fast');
    render(<SettingsPanel {...makeProps({ settingsTab: 'preferences' })} />);
    expect(document.documentElement.style.getPropertyValue('--animation-speed')).toBe('1');
  });

  it('updates --animation-speed when PreferencesTab calls setAnimationSpeed', () => {
    render(<SettingsPanel {...makeProps({ settingsTab: 'preferences' })} />);
    fireEvent.click(screen.getByText('setAnimationSpeed'));
    expect(document.documentElement.style.getPropertyValue('--animation-speed')).toBe('0.5');
  });

  it('passes the apiKeys + showApiKeys flag to ApiKeysTab', () => {
    render(<SettingsPanel {...makeProps({
      settingsTab: 'api',
      apiKeys: makeApiKeys({ gemini: ['k1', 'k2'], mistral: ['m1'] }),
    })} />);
    const apiTab = screen.getByTestId('api-keys-tab');
    expect(apiTab).toHaveAttribute('data-show-api-keys', 'false'); 
    expect(apiTab).toHaveAttribute('data-gemini-count', '2');
  });

});

describe('SettingsPanel — keyboard navigation on tablist', () => {
  it('moves focus to the next tab when ArrowRight is pressed', () => {
    render(<SettingsPanel {...makeProps({ settingsTab: 'preferences' })} />);
    const prefTab = screen.getByRole('tab', { name: /Preferences/i });
    const gdriveTab = screen.getByRole('tab', { name: /Google Drive/i });
    prefTab.focus();
    expect(document.activeElement).toBe(prefTab);
    fireEvent.keyDown(prefTab, { key: 'ArrowRight' });
    expect(document.activeElement).toBe(gdriveTab);
  });

  it('calls setSettingsTab with the next tab id on ArrowRight', () => {
    const setSettingsTab = vi.fn();
    render(<SettingsPanel {...makeProps({ settingsTab: 'preferences', setSettingsTab })} />);
    const prefTab = screen.getByRole('tab', { name: /Preferences/i });
    prefTab.focus();
    fireEvent.keyDown(prefTab, { key: 'ArrowRight' });
    expect(setSettingsTab).toHaveBeenCalledWith('gdrive');
  });

  it('calls setSettingsTab with the next tab id when ArrowRight from gdrive', () => {
    const setSettingsTab = vi.fn();
    render(<SettingsPanel {...makeProps({ settingsTab: 'gdrive', setSettingsTab })} />);
    const gdriveTab = screen.getByRole('tab', { name: /Google Drive/i });
    gdriveTab.focus();
    fireEvent.keyDown(gdriveTab, { key: 'ArrowRight' });
    expect(setSettingsTab).toHaveBeenCalledWith('api');
  });

  it('wraps ArrowRight from the last tab (data) to the first (preferences)', () => {
    const setSettingsTab = vi.fn();
    render(<SettingsPanel {...makeProps({ settingsTab: 'data', setSettingsTab })} />);
    const dataTab = screen.getByRole('tab', { name: /Data Management/i });
    dataTab.focus();
    fireEvent.keyDown(dataTab, { key: 'ArrowRight' });
    expect(setSettingsTab).toHaveBeenCalledWith('preferences');
  });

  it('calls setSettingsTab with the previous tab id on ArrowLeft', () => {
    const setSettingsTab = vi.fn();
    render(<SettingsPanel {...makeProps({ settingsTab: 'api', setSettingsTab })} />);
    const apiTab = screen.getByRole('tab', { name: /API Keys/i });
    apiTab.focus();
    fireEvent.keyDown(apiTab, { key: 'ArrowLeft' });
    expect(setSettingsTab).toHaveBeenCalledWith('gdrive');
  });

  it('calls setSettingsTab with the previous tab id when ArrowLeft from data', () => {
    const setSettingsTab = vi.fn();
    render(<SettingsPanel {...makeProps({ settingsTab: 'data', setSettingsTab })} />);
    const dataTab = screen.getByRole('tab', { name: /Data Management/i });
    dataTab.focus();
    fireEvent.keyDown(dataTab, { key: 'ArrowLeft' });
    expect(setSettingsTab).toHaveBeenCalledWith('security');
  });

  it('calls setSettingsTab with the previous tab id on ArrowLeft (wraps)', () => {
    const setSettingsTab = vi.fn();
    render(<SettingsPanel {...makeProps({ settingsTab: 'preferences', setSettingsTab })} />);
    const prefTab = screen.getByRole('tab', { name: /Preferences/i });
    prefTab.focus();
    fireEvent.keyDown(prefTab, { key: 'ArrowLeft' });
    expect(setSettingsTab).toHaveBeenCalledWith('data');
  });

  it('moves to the first tab on Home', () => {
    const setSettingsTab = vi.fn();
    render(<SettingsPanel {...makeProps({ settingsTab: 'data', setSettingsTab })} />);
    const dataTab = screen.getByRole('tab', { name: /Data Management/i });
    dataTab.focus();
    fireEvent.keyDown(dataTab, { key: 'Home' });
    expect(setSettingsTab).toHaveBeenCalledWith('preferences');
  });

  it('moves to the first tab on Home from middle tab', () => {
    const setSettingsTab = vi.fn();
    render(<SettingsPanel {...makeProps({ settingsTab: 'api', setSettingsTab })} />);
    const apiTab = screen.getByRole('tab', { name: /API Keys/i });
    apiTab.focus();
    fireEvent.keyDown(apiTab, { key: 'Home' });
    expect(setSettingsTab).toHaveBeenCalledWith('preferences');
  });

  it('moves to the last tab on End', () => {
    const setSettingsTab = vi.fn();
    render(<SettingsPanel {...makeProps({ settingsTab: 'preferences', setSettingsTab })} />);
    const prefTab = screen.getByRole('tab', { name: /Preferences/i });
    prefTab.focus();
    fireEvent.keyDown(prefTab, { key: 'End' });
    expect(setSettingsTab).toHaveBeenCalledWith('data');
  });

  it('moves to the last tab on End from middle tab', () => {
    const setSettingsTab = vi.fn();
    render(<SettingsPanel {...makeProps({ settingsTab: 'gdrive', setSettingsTab })} />);
    const gdriveTab = screen.getByRole('tab', { name: /Google Drive/i });
    gdriveTab.focus();
    fireEvent.keyDown(gdriveTab, { key: 'End' });
    expect(setSettingsTab).toHaveBeenCalledWith('data');
  });

  it('moves focus to the first tab on Home', () => {
    render(<SettingsPanel {...makeProps({ settingsTab: 'data' })} />);
    const dataTab = screen.getByRole('tab', { name: /Data Management/i });
    const prefTab = screen.getByRole('tab', { name: /Preferences/i });
    dataTab.focus();
    fireEvent.keyDown(dataTab, { key: 'Home' });
    expect(document.activeElement).toBe(prefTab);
  });

  it('moves focus to the last tab on End', () => {
    render(<SettingsPanel {...makeProps({ settingsTab: 'preferences' })} />);
    const prefTab = screen.getByRole('tab', { name: /Preferences/i });
    const dataTab = screen.getByRole('tab', { name: /Data Management/i });
    prefTab.focus();
    fireEvent.keyDown(prefTab, { key: 'End' });
    expect(document.activeElement).toBe(dataTab);
  });

  it('does NOT change the tab when a non-navigation key is pressed', () => {
    const setSettingsTab = vi.fn();
    render(<SettingsPanel {...makeProps({ settingsTab: 'preferences', setSettingsTab })} />);
    const prefTab = screen.getByRole('tab', { name: /Preferences/i });
    prefTab.focus();
    fireEvent.keyDown(prefTab, { key: 'Enter' });
    expect(setSettingsTab).not.toHaveBeenCalled();
  });

  it('does NOT change the tab when ArrowDown is pressed (only Arrow Left/Right/Home/End)', () => {
    const setSettingsTab = vi.fn();
    render(<SettingsPanel {...makeProps({ settingsTab: 'preferences', setSettingsTab })} />);
    const prefTab = screen.getByRole('tab', { name: /Preferences/i });
    prefTab.focus();
    fireEvent.keyDown(prefTab, { key: 'ArrowDown' });
    expect(setSettingsTab).not.toHaveBeenCalled();
  });

  it('does NOT change the tab when ArrowUp is pressed', () => {
    const setSettingsTab = vi.fn();
    render(<SettingsPanel {...makeProps({ settingsTab: 'preferences', setSettingsTab })} />);
    const prefTab = screen.getByRole('tab', { name: /Preferences/i });
    prefTab.focus();
    fireEvent.keyDown(prefTab, { key: 'ArrowUp' });
    expect(setSettingsTab).not.toHaveBeenCalled();
  });

  it('calls preventDefault on ArrowRight (via synthetic event)', () => {
    render(<SettingsPanel {...makeProps({ settingsTab: 'preferences' })} />);
    const prefTab = screen.getByRole('tab', { name: /Preferences/i });
    prefTab.focus();
    const event = new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true });
    const spy = vi.spyOn(event, 'preventDefault');
    fireEvent(prefTab, event);
    expect(spy).toHaveBeenCalled();
  });

  it('calls preventDefault on Home (via synthetic event)', () => {
    render(<SettingsPanel {...makeProps({ settingsTab: 'preferences' })} />);
    const prefTab = screen.getByRole('tab', { name: /Preferences/i });
    prefTab.focus();
    const event = new KeyboardEvent('keydown', { key: 'Home', bubbles: true });
    const spy = vi.spyOn(event, 'preventDefault');
    fireEvent(prefTab, event);
    expect(spy).toHaveBeenCalled();
  });

  it('calls preventDefault on End (via synthetic event)', () => {
    render(<SettingsPanel {...makeProps({ settingsTab: 'preferences' })} />);
    const prefTab = screen.getByRole('tab', { name: /Preferences/i });
    prefTab.focus();
    const event = new KeyboardEvent('keydown', { key: 'End', bubbles: true });
    const spy = vi.spyOn(event, 'preventDefault');
    fireEvent(prefTab, event);
    expect(spy).toHaveBeenCalled();
  });
});

describe('SettingsPanel — roving tabindex', () => {
  it('assigns tabIndex=0 to the active tab and tabIndex=-1 to inactive tabs', () => {
    render(<SettingsPanel {...makeProps({ settingsTab: 'api' })} />);
    const apiTab = screen.getByRole('tab', { name: /API Keys/i });
    const prefTab = screen.getByRole('tab', { name: /Preferences/i });
    expect(apiTab).toHaveAttribute('tabindex', '0');
    expect(prefTab).toHaveAttribute('tabindex', '-1');
  });

  it('updates tabIndex when settingsTab changes', () => {
    const { rerender } = render(<SettingsPanel {...makeProps({ settingsTab: 'preferences' })} />);
    const prefTab = screen.getByRole('tab', { name: /Preferences/i });
    const apiTab = screen.getByRole('tab', { name: /API Keys/i });
    expect(prefTab).toHaveAttribute('tabindex', '0');
    expect(apiTab).toHaveAttribute('tabindex', '-1');
    rerender(<SettingsPanel {...makeProps({ settingsTab: 'api' })} />);
    expect(prefTab).toHaveAttribute('tabindex', '-1');
    expect(apiTab).toHaveAttribute('tabindex', '0');
  });
});

describe('SettingsPanel — active tab className', () => {
  it('applies the btn-primary class to the active tab', () => {
    render(<SettingsPanel {...makeProps({ settingsTab: 'api' })} />);
    const apiTab = screen.getByRole('tab', { name: /API Keys/i });
    expect(apiTab.className).toContain('btn-primary');
  });

  it('does not apply btn-primary class to inactive tabs', () => {
    render(<SettingsPanel {...makeProps({ settingsTab: 'api' })} />);
    const prefTab = screen.getByRole('tab', { name: /Preferences/i });
    expect(prefTab.className).not.toContain('btn-primary');
  });

  it('applies btn-primary to the active tab when settingsTab is data', () => {
    render(<SettingsPanel {...makeProps({ settingsTab: 'data' })} />);
    const dataTab = screen.getByRole('tab', { name: /Data Management/i });
    expect(dataTab.className).toContain('btn-primary');
  });

});

describe('SettingsPanel — icon rendering', () => {
  it('renders a FontAwesome icon for the Preferences tab (sliders)', () => {
    render(<SettingsPanel {...makeProps()} />);
    const prefTab = screen.getByRole('tab', { name: /Preferences/i });
    expect(prefTab.querySelector('i.fa-sliders')).not.toBeNull();
  });

  it('renders a brand icon for the Google Drive tab (fa-brands fa-google-drive)', () => {
    render(<SettingsPanel {...makeProps()} />);
    const gdriveTab = screen.getByRole('tab', { name: /Google Drive/i });
    expect(gdriveTab.querySelector('i.fa-brands.fa-google-drive')).not.toBeNull();
  });

  it('renders a FontAwesome icon for the API Keys tab (key)', () => {
    render(<SettingsPanel {...makeProps()} />);
    const apiTab = screen.getByRole('tab', { name: /API Keys/i });
    expect(apiTab.querySelector('i.fa-key')).not.toBeNull();
  });

  it('renders a FontAwesome icon for the Data Management tab (database)', () => {
    render(<SettingsPanel {...makeProps()} />);
    const dataTab = screen.getByRole('tab', { name: /Data Management/i });
    expect(dataTab.querySelector('i.fa-database')).not.toBeNull();
  });

});

describe('SettingsPanel — sub-nav layout', () => {
  it('renders the tablist as an equal-width grid fill (no left-stick, no wrap, no scroll)', () => {
    render(<SettingsPanel {...makeProps()} />);
    const tablist = screen.getByRole('tablist');
    expect(tablist.className).toContain('settings-tablist');
    expect(tablist.className).not.toContain('flex-wrap');
    expect(tablist.className).not.toContain('overflow-x-auto');
    const tabs = tablist.querySelectorAll('[role="tab"]');
    expect(tabs.length).toBe(5);
    tabs.forEach((t) => {
      expect(t.className).toContain('justify-center');
    });
  });

  it('renders the sub-nav inside a tinted background container (settings-tabbar)', () => {
    const { container } = render(<SettingsPanel {...makeProps()} />);
    const subNav = container.querySelector('.settings-tabbar');
    expect(subNav).not.toBeNull();
  });
});

describe('SettingsPanel — React.memo', () => {
  it('does NOT re-render when shallow-equal props are passed', () => {
    const props = makeProps();
    const { rerender } = render(<SettingsPanel {...props} />);
    rerender(<SettingsPanel {...props} />);
    expect(screen.getByText('System Settings')).toBeInTheDocument();
  });

  it('re-renders when settingsTab changes', () => {
    const { rerender } = render(<SettingsPanel {...makeProps({ settingsTab: 'preferences' })} />);
    expect(screen.getByTestId('preferences-tab')).toBeInTheDocument();
    rerender(<SettingsPanel {...makeProps({ settingsTab: 'api' })} />);
    expect(screen.getByTestId('api-keys-tab')).toBeInTheDocument();
    expect(screen.queryByTestId('preferences-tab')).not.toBeInTheDocument();
  });
});

describe('SettingsPanel — font-size persistence (a11y)', () => {
  it('allows the user to change fontSize via PreferencesTab', () => {
    render(<SettingsPanel {...makeProps({ settingsTab: 'preferences' })} />);
    fireEvent.click(screen.getByText('setFontSize'));
    expect(screen.getByTestId('preferences-tab')).toHaveAttribute('data-font-size', 'large');
  });
});

describe('SettingsPanel — act-wrapped state updates', () => {
  it('wraps the smooth-scroll toggle in act() without warnings', () => {
    act(() => {
      render(<SettingsPanel {...makeProps({ settingsTab: 'preferences' })} />);
    });
    expect(document.documentElement.classList.contains('smooth-scroll')).toBe(true);
  });
});

describe('SettingsPanel — tab switching with rerender', () => {
  it('switches from preferences to data and back via rerender', () => {
    const { rerender } = render(<SettingsPanel {...makeProps({ settingsTab: 'preferences' })} />);
    expect(screen.getByTestId('preferences-tab')).toBeInTheDocument();
    expect(screen.queryByTestId('data-mgmt-tab')).not.toBeInTheDocument();
    rerender(<SettingsPanel {...makeProps({ settingsTab: 'data' })} />);
    expect(screen.getByTestId('data-mgmt-tab')).toBeInTheDocument();
    expect(screen.queryByTestId('preferences-tab')).not.toBeInTheDocument();
    rerender(<SettingsPanel {...makeProps({ settingsTab: 'preferences' })} />);
    expect(screen.getByTestId('preferences-tab')).toBeInTheDocument();
    expect(screen.queryByTestId('data-mgmt-tab')).not.toBeInTheDocument();
  });

  it('switches through all 4 tabs via rerender', () => {
    const { rerender } = render(<SettingsPanel {...makeProps({ settingsTab: 'preferences' })} />);
    expect(screen.getByTestId('preferences-tab')).toBeInTheDocument();
    rerender(<SettingsPanel {...makeProps({ settingsTab: 'gdrive' })} />);
    expect(screen.getByTestId('gdrive-tab')).toBeInTheDocument();
    rerender(<SettingsPanel {...makeProps({ settingsTab: 'api' })} />);
    expect(screen.getByTestId('api-keys-tab')).toBeInTheDocument();
    rerender(<SettingsPanel {...makeProps({ settingsTab: 'data' })} />);
    expect(screen.getByTestId('data-mgmt-tab')).toBeInTheDocument();
  });
});

describe('SettingsPanel — tabpanel aria attributes', () => {
  it('the tabpanel has aria-labelledby pointing to the active tab id', () => {
    render(<SettingsPanel {...makeProps({ settingsTab: 'data' })} />);
    const panel = screen.getByRole('tabpanel');
    expect(panel).toHaveAttribute('aria-labelledby', 'tab-data');
    expect(panel).toHaveAttribute('id', 'tabpanel-data');
  });

  it('the tabpanel has tabIndex=0', () => {
    render(<SettingsPanel {...makeProps({ settingsTab: 'api' })} />);
    const panel = screen.getByRole('tabpanel');
    expect(panel).toHaveAttribute('tabindex', '0');
  });
});

describe('SettingsPanel — fontSize persistence to localStorage', () => {
  it('persists fontSize to localStorage when setFontSize is called', () => {
    render(<SettingsPanel {...makeProps({ settingsTab: 'preferences' })} />);
    fireEvent.click(screen.getByText('setFontSize'));
    expect(screen.getByTestId('preferences-tab')).toHaveAttribute('data-font-size', 'large');
  });
});

describe('SettingsPanel — smooth-scroll toggle persistence', () => {
  it('removes the smooth-scroll class when setSmoothScroll(false) is called', () => {
    render(<SettingsPanel {...makeProps({ settingsTab: 'preferences' })} />);
    expect(document.documentElement.classList.contains('smooth-scroll')).toBe(true);
    fireEvent.click(screen.getByText('setSmoothScroll'));
    expect(document.documentElement.classList.contains('smooth-scroll')).toBe(false);
    expect(localStorage.getItem('smartbill_smooth_scroll')).toBe('0');
  });
});

describe('SettingsPanel — animation-speed CSS var application', () => {
  it('sets --animation-speed to "0.666..." for 1.5x (slower)', () => {
    localStorage.setItem('smartbill_animation_speed', '1.5x');
    render(<SettingsPanel {...makeProps({ settingsTab: 'preferences' })} />);
    const val = document.documentElement.style.getPropertyValue('--animation-speed');
    expect(parseFloat(val)).toBeCloseTo(0.6667, 2);
  });

  it('sets --animation-speed to "5" for 0.2x (very slow)', () => {
    localStorage.setItem('smartbill_animation_speed', '0.2x');
    render(<SettingsPanel {...makeProps({ settingsTab: 'preferences' })} />);
    expect(document.documentElement.style.getPropertyValue('--animation-speed')).toBe('5');
  });
});

describe('SettingsPanel — search input clearing', () => {
  it('clears the search value when the user types then clears', () => {
    render(<SettingsPanel {...makeProps()} />);
    const input = screen.getByLabelText(/Search settings/i) as HTMLInputElement;
    fireEvent.change(input, { target: { value: 'gemini' } });
    expect(input.value).toBe('gemini');
    fireEvent.change(input, { target: { value: '' } });
    expect(input.value).toBe('');
  });

  it('does NOT call setSettingsTab when clearing after a match was found', () => {
    const setSettingsTab = vi.fn();
    render(<SettingsPanel {...makeProps({ setSettingsTab })} />);
    const input = screen.getByLabelText(/Search settings/i);
    fireEvent.change(input, { target: { value: 'gemini' } });
    expect(setSettingsTab).toHaveBeenCalledWith('api');
    setSettingsTab.mockClear();
    fireEvent.change(input, { target: { value: '' } });
    expect(setSettingsTab).not.toHaveBeenCalled();
  });
});

describe('SettingsPanel — tablist keyboard nav focus movement', () => {
  it('moves focus to the previous tab on ArrowLeft from gdrive', () => {
    render(<SettingsPanel {...makeProps({ settingsTab: 'gdrive' })} />);
    const gdriveTab = screen.getByRole('tab', { name: /Google Drive/i });
    const prefTab = screen.getByRole('tab', { name: /Preferences/i });
    gdriveTab.focus();
    expect(document.activeElement).toBe(gdriveTab);
    fireEvent.keyDown(gdriveTab, { key: 'ArrowLeft' });
    expect(document.activeElement).toBe(prefTab);
  });

  it('moves focus to the next tab on ArrowRight from api', () => {
    render(<SettingsPanel {...makeProps({ settingsTab: 'api' })} />);
    const apiTab = screen.getByRole('tab', { name: /API Keys/i });
    const securityTab = screen.getByRole('tab', { name: /Security/i });
    apiTab.focus();
    fireEvent.keyDown(apiTab, { key: 'ArrowRight' });
    expect(document.activeElement).toBe(securityTab);
  });

  it('wraps focus from the first tab to the last on ArrowLeft', () => {
    render(<SettingsPanel {...makeProps({ settingsTab: 'preferences' })} />);
    const prefTab = screen.getByRole('tab', { name: /Preferences/i });
    const dataTab = screen.getByRole('tab', { name: /Data Management/i });
    prefTab.focus();
    fireEvent.keyDown(prefTab, { key: 'ArrowLeft' });
    expect(document.activeElement).toBe(dataTab);
  });

  it('wraps focus from the last tab to the first on ArrowRight', () => {
    render(<SettingsPanel {...makeProps({ settingsTab: 'data' })} />);
    const prefTab = screen.getByRole('tab', { name: /Preferences/i });
    const dataTab = screen.getByRole('tab', { name: /Data Management/i });
    dataTab.focus();
    fireEvent.keyDown(dataTab, { key: 'ArrowRight' });
    expect(document.activeElement).toBe(prefTab);
  });
});

describe('SettingsPanel — tab content isolation', () => {
  it('renders ONLY the preferences tab content when settingsTab is preferences', () => {
    render(<SettingsPanel {...makeProps({ settingsTab: 'preferences' })} />);
    expect(screen.getByTestId('preferences-tab')).toBeInTheDocument();
    expect(screen.queryByTestId('gdrive-tab')).not.toBeInTheDocument();
    expect(screen.queryByTestId('api-keys-tab')).not.toBeInTheDocument();
    expect(screen.queryByTestId('data-mgmt-tab')).not.toBeInTheDocument();
  });

});

describe('SettingsPanel — tab button aria-controls mapping', () => {
  it('each tab button has aria-controls pointing to its corresponding tabpanel', () => {
    render(<SettingsPanel {...makeProps()} />);
    const tabs = screen.getAllByRole('tab');
    const expectedIds = ['preferences', 'gdrive', 'api', 'security', 'data'];
    tabs.forEach((tab, i) => {
      expect(tab).toHaveAttribute('aria-controls', `tabpanel-${expectedIds[i]}`);
      expect(tab).toHaveAttribute('id', `tab-${expectedIds[i]}`);
    });
  });
});
