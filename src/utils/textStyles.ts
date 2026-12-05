
interface TextStyleOption {
  key: string;
  label: string;
  desc: string;
  stack: string;
  category: 'sans' | 'serif' | 'mono' | 'retro';
}

const MONO_FALLBACK = 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';

export const TEXT_STYLES: TextStyleOption[] = [
  {
    key: 'inter',
    label: 'Inter',
    desc: 'Modern UI sans · Default',
    stack: "'Inter', ui-sans-serif, system-ui, sans-serif",
    category: 'sans',
  },
  {
    key: 'roboto',
    label: 'Roboto',
    desc: 'Neutral · Google classic',
    stack: "'Roboto', 'Inter', ui-sans-serif, system-ui, sans-serif",
    category: 'sans',
  },
  {
    key: 'open-sans',
    label: 'Open Sans',
    desc: 'Friendly humanist',
    stack: "'Open Sans', 'Inter', ui-sans-serif, system-ui, sans-serif",
    category: 'sans',
  },
  {
    key: 'poppins',
    label: 'Poppins',
    desc: 'Geometric · rounded',
    stack: "'Poppins', 'Inter', ui-sans-serif, system-ui, sans-serif",
    category: 'sans',
  },
  {
    key: 'montserrat',
    label: 'Montserrat',
    desc: 'Urban · wide headlines',
    stack: "'Montserrat', 'Inter', ui-sans-serif, system-ui, sans-serif",
    category: 'sans',
  },
  {
    key: 'source-sans-3',
    label: 'Source Sans 3',
    desc: 'Compact · dense data',
    stack: "'Source Sans 3', 'Inter', ui-sans-serif, system-ui, sans-serif",
    category: 'sans',
  },
  {
    key: 'nunito-sans',
    label: 'Nunito Sans',
    desc: 'Soft · rounded terminals',
    stack: "'Nunito Sans', 'Inter', ui-sans-serif, system-ui, sans-serif",
    category: 'sans',
  },
  {
    key: 'lato',
    label: 'Lato',
    desc: 'Warm · balanced',
    stack: "'Lato', 'Inter', ui-sans-serif, system-ui, sans-serif",
    category: 'sans',
  },

  {
    key: 'merriweather',
    label: 'Merriweather',
    desc: 'Readable serif',
    stack: "'Merriweather', Georgia, 'Times New Roman', serif",
    category: 'serif',
  },
  {
    key: 'lora',
    label: 'Lora',
    desc: 'Contemporary serif',
    stack: "'Lora', Georgia, 'Times New Roman', serif",
    category: 'serif',
  },
  {
    key: 'playfair-display',
    label: 'Playfair',
    desc: 'Elegant · high contrast',
    stack: "'Playfair Display', Georgia, 'Times New Roman', serif",
    category: 'serif',
  },

  {
    key: 'win95',
    label: 'Windows 95',
    desc: 'Retro · MS Sans Serif',
    stack: "'MS Sans Serif', Tahoma, Geneva, Verdana, sans-serif",
    category: 'retro',
  },
  {
    key: 'win98',
    label: 'Windows 98',
    desc: 'Retro · Verdana',
    stack: "Verdana, Geneva, 'MS Sans Serif', sans-serif",
    category: 'retro',
  },
  {
    key: 'win2000',
    label: 'Windows 2000',
    desc: 'Retro · Tahoma',
    stack: 'Tahoma, Verdana, Geneva, sans-serif',
    category: 'retro',
  },
  {
    key: 'winxp',
    label: 'Windows XP',
    desc: 'Retro · Trebuchet MS',
    stack: "'Trebuchet MS', Tahoma, Verdana, sans-serif",
    category: 'retro',
  },
  {
    key: 'vt323',
    label: 'VT323',
    desc: 'Retro · CRT terminal',
    stack: `'VT323', ${MONO_FALLBACK}`,
    category: 'retro',
  },

  {
    key: 'jetbrains-mono',
    label: 'JetBrains Mono',
    desc: 'Coding · tabular',
    stack: `'JetBrains Mono', ${MONO_FALLBACK}`,
    category: 'mono',
  },
  {
    key: 'fira-code',
    label: 'Fira Code',
    desc: 'Coding · ligatures',
    stack: `'Fira Code', ${MONO_FALLBACK}`,
    category: 'mono',
  },
  {
    key: 'source-code-pro',
    label: 'Source Code Pro',
    desc: 'Coding · Adobe',
    stack: `'Source Code Pro', ${MONO_FALLBACK}`,
    category: 'mono',
  },
  {
    key: 'ibm-plex-mono',
    label: 'IBM Plex Mono',
    desc: 'Coding · IBM heritage',
    stack: `'IBM Plex Mono', ${MONO_FALLBACK}`,
    category: 'mono',
  },
  {
    key: 'cascadia-code',
    label: 'Cascadia Code',
    desc: 'Coding · Windows Terminal',
    stack: `'Cascadia Code', ${MONO_FALLBACK}`,
    category: 'mono',
  },
  {
    key: 'ubuntu-mono',
    label: 'Ubuntu Mono',
    desc: 'Coding · compact',
    stack: `'Ubuntu Mono', ${MONO_FALLBACK}`,
    category: 'mono',
  },
  {
    key: 'space-mono',
    label: 'Space Mono',
    desc: 'Coding · retro-futurist',
    stack: `'Space Mono', ${MONO_FALLBACK}`,
    category: 'mono',
  },
];

export const DEFAULT_TEXT_STYLE = 'inter';

export function getTextStyle(key: string): TextStyleOption | null {
  return TEXT_STYLES.find((s) => s.key === key) ?? null;
}

export function isTextStyleKey(key: string): boolean {
  return TEXT_STYLES.some((s) => s.key === key);
}

export function applyTextStyle(key: string): boolean {
  if (!isTextStyleKey(key)) return false;
  if (typeof document === 'undefined') return true; 
  document.documentElement.setAttribute('data-font', key);
  return true;
}
