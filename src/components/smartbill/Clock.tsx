'use client';

import { useState, useEffect } from 'react';

const clockFormatter = typeof Intl !== 'undefined' ? new Intl.DateTimeFormat('en-IN', {
  hour: '2-digit',
  minute: '2-digit',
  hour12: true,
}) : null;
const dateFormatter = typeof Intl !== 'undefined' ? new Intl.DateTimeFormat('en-IN', {
  weekday: 'short',
  day: 'numeric',
  month: 'short',
}) : null;

export default function Clock() {
  const [time, setTime] = useState<string>('');
  const [date, setDate] = useState<string>('');
  useEffect(() => {
    const tick = () => {
      const d = new Date();
      setTime(clockFormatter ? clockFormatter.format(d) : d.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: true }));
      setDate(dateFormatter ? dateFormatter.format(d) : d.toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' }));
    };
    tick();
    const id = setInterval(tick, 30000);
    const onVisibility = () => {
      if (document.visibilityState === 'visible') tick();
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      clearInterval(id);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, []);
  return (
    <span className="inline-flex items-center gap-2 text-foreground/80" role="timer" aria-label={`Clock: ${date}, ${time}`}>

      <span className="inline-flex items-center gap-1.5 font-medium">
        <i className="fa-regular fa-calendar text-xs" aria-hidden="true" />
        <span className="tabular-nums">{date}</span>
      </span>
      <span className="text-foreground/30" aria-hidden="true">·</span>
      <span className="inline-flex items-center gap-1.5 font-mono">
        <i className="fa-regular fa-clock text-xs" aria-hidden="true" />
        {time}
      </span>
    </span>
  );
}
