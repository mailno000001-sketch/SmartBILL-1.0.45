
export const SETTINGS_TABS = [
  { id: 'preferences', label: 'Preferences', icon: 'sliders' },
  { id: 'gdrive', label: 'Google Drive', icon: 'fa-brands fa-google-drive' },
  { id: 'api', label: 'API Keys', icon: 'key' },
  { id: 'security', label: 'Security', icon: 'shield' },
  { id: 'data', label: 'Data Management', icon: 'database' },
];

export const SETTINGS_SEARCH_INDEX: Array<{ tab: string; keywords: string[] }> = [
  { tab: 'data', keywords: ['export', 'import', 'restore', 'reset', 'factory', 'csv', 'json', 'financial', 'year', 'close', 'archive', 'scheduled', 'migration', 'tally'] },
  { tab: 'preferences', keywords: ['theme', 'dark', 'light', 'animation', 'font', 'size', 'contrast', 'audit', 'cap', 'density', 'text', 'style', 'typeface', 'family', 'serif', 'mono', 'retro', 'windows', 'win95', 'win98', 'win2000', 'winxp', 'coding', 'code', 'terminal', 'crt', 'accent', 'color', 'colour'] },
  { tab: 'gdrive', keywords: ['google', 'drive', 'cloud', 'oauth', 'client', 'sync', 'gdrive', 'backup', 'folder', 'auto-backup', 'passphrase', 'encrypt', 'encrypted'] },
  { tab: 'api', keywords: ['api', 'key', 'gemini', 'mistral', 'openrouter', 'groq', 'ai', 'scan', 'proxy', 'token', 'secret', 'budget'] },
  { tab: 'security', keywords: ['security', 'lock', 'password', 'unlock', 'pin', 'forgot', 'recovery', 'otp', 'code', 'question', 'auto-lock', 'idle', 'applock', 'protect'] },
];
