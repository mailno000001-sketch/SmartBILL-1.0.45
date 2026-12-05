'use client';

import { useId } from 'react';

export function GeminiLogo({ size = 16, className = '' }: { size?: number; className?: string }) {
  const gradId = `sb-gemini-grad-${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`;
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      className={className}
      role="img"
      aria-label="Google Gemini logo"
      focusable="false"
    >
      <defs>
        <linearGradient id={gradId} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#4285F4" />
          <stop offset="50%" stopColor="#9B72CB" />
          <stop offset="100%" stopColor="#D96570" />
        </linearGradient>
      </defs>

      <path
        fill={`url(#${gradId})`}
        d="M12 1c.62 6.03 4.35 9.76 10.38 10.38C16.35 12 12.62 15.73 12 21.76 11.38 15.73 7.65 12 1.62 11.38 7.65 10.76 11.38 7.03 12 1z"
      />
    </svg>
  );
}

const MISTRAL_BLOCKS: Array<{ x: number; y: number; fill: string }> = [
  { x: 0, y: 0, fill: '#FFE500' }, { x: 1, y: 0, fill: '#FFD800' }, { x: 2, y: 0, fill: '#FFAF00' }, { x: 3, y: 0, fill: '#FFD800' }, { x: 4, y: 0, fill: '#FFE500' },
  { x: 0, y: 1, fill: '#FFAF00' }, { x: 1, y: 1, fill: '#FF8A00' }, { x: 2, y: 1, fill: '#FF8A00' }, { x: 3, y: 1, fill: '#FF8A00' }, { x: 4, y: 1, fill: '#FFAF00' },
  { x: 0, y: 2, fill: '#FF8A00' }, { x: 2, y: 2, fill: '#FF5F00' }, { x: 4, y: 2, fill: '#FF8A00' },
  { x: 0, y: 3, fill: '#FF5F00' }, { x: 4, y: 3, fill: '#FF5F00' },
  { x: 0, y: 4, fill: '#E63312' }, { x: 4, y: 4, fill: '#E63312' },
];

export function MistralLogo({ size = 16, className = '' }: { size?: number; className?: string }) {
  const cell = 4;
  const gap = 0.9;
  const origin = 0.8;
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      className={className}
      role="img"
      aria-label="Mistral AI logo"
      focusable="false"
    >
      {MISTRAL_BLOCKS.map((b, i) => (
        <rect
          key={i}
          x={origin + b.x * (cell + gap)}
          y={origin + b.y * (cell + gap)}
          width={cell}
          height={cell}
          rx={0.6}
          fill={b.fill}
        />
      ))}
    </svg>
  );
}

export function GoogleLogo({ size = 16, className = '' }: { size?: number; className?: string }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      className={className}
      role="img"
      aria-label="Google logo"
      focusable="false"
    >
      <path fill="#4285F4" d="M23.5 12.27c0-.85-.08-1.66-.22-2.45H12v4.64h6.46a5.53 5.53 0 0 1-2.4 3.63v3.01h3.88c2.27-2.09 3.56-5.17 3.56-8.83z" />
      <path fill="#34A853" d="M12 24c3.24 0 5.96-1.08 7.94-2.91l-3.88-3.01c-1.08.72-2.46 1.15-4.06 1.15-3.12 0-5.77-2.11-6.71-4.95H1.28v3.11A12 12 0 0 0 12 24z" />
      <path fill="#FBBC05" d="M5.29 14.28a7.2 7.2 0 0 1 0-4.56V6.61H1.28a12 12 0 0 0 0 10.78l4.01-3.11z" />
      <path fill="#EA4335" d="M12 4.75c1.76 0 3.35.61 4.6 1.8l3.44-3.44A11.98 11.98 0 0 0 12 0 12 12 0 0 0 1.28 6.61l4.01 3.11C6.23 6.86 8.88 4.75 12 4.75z" />
    </svg>
  );
}
