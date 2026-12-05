'use client';

import React, {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { createPortal } from 'react-dom';

export interface ThemedSelectOption {
  value: string;
  label: string;
  disabled: boolean;
  swatch?: string;
  fontFamily?: string;
}

export interface ThemedSelectChangeEvent {
  target: { value: string; name?: string; type: string; checked?: boolean };
  currentTarget: { value: string; name?: string; type: string };
  nativeEvent: Event;
  isTrusted: boolean;
  preventDefault(): void;
  stopPropagation(): void;
  persist(): void;
}

export interface ThemedSelectProps
  extends Omit<
    React.ButtonHTMLAttributes<HTMLButtonElement>,
    'onChange' | 'value' | 'children' | 'type'
  > {
  value?: string | number | null;
  name?: string;
  onChange?: (_e: ThemedSelectChangeEvent) => void;
  children?: React.ReactNode;
  searchable?: boolean;
  'aria-label'?: string;
}

function textOf(node: React.ReactNode): string {
  if (node == null || typeof node === 'boolean') return '';
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (Array.isArray(node)) return node.map(textOf).join('');
  if (React.isValidElement(node)) {
    return textOf((node.props as { children?: React.ReactNode }).children);
  }
  return '';
}

function parseOptions(children: React.ReactNode): ThemedSelectOption[] {
  const out: ThemedSelectOption[] = [];
  const walk = (node: React.ReactNode): void => {
    if (node == null || typeof node === 'boolean') return;
    if (Array.isArray(node)) {
      node.forEach(walk);
      return;
    }
    if (!React.isValidElement(node)) return;
    const props = node.props as {
      value?: string | number;
      disabled?: boolean;
      children?: React.ReactNode;
    };
    if (node.type === 'option') {
      const label = textOf(props.children);
      const value = props.value != null ? String(props.value) : label;
      const optProps = props as {
        'data-swatch'?: string;
        'data-font'?: string;
      };
      out.push({
        value,
        label,
        disabled: !!props.disabled,
        ...(optProps['data-swatch'] ? { swatch: optProps['data-swatch'] } : {}),
        ...(optProps['data-font'] ? { fontFamily: optProps['data-font'] } : {}),
      });
    } else if (node.type === 'optgroup') {
      walk(props.children); 
    } else if (node.type === React.Fragment) {
      walk(props.children);
    }
  };
  walk(children);
  return out;
}

const TSELECT_CLOSE_ALL = 'tselect:close-all';

export default function ThemedSelect({
  value,
  name,
  onChange,
  children,
  className,
  disabled,
  id,
  title,
  searchable,
  'aria-label': ariaLabel,
  'aria-describedby': ariaDescribedby,
  ...rest
}: ThemedSelectProps): React.JSX.Element {
  const reactId = useId();
  const menuId = `${id || 'tselect'}-menu-${reactId.replace(/[^a-zA-Z0-9-]/g, '')}`;

  const options = useMemo(() => parseOptions(children), [children]);
  const selectedValue = value == null ? '' : String(value);
  const selectedOption = options.find((o) => o.value === selectedValue);
  const selectedLabel = selectedOption ? selectedOption.label : selectedValue;

  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const listRef = useRef<HTMLDivElement | null>(null);
  const [open, setOpen] = useState(false);
  const [highlight, setHighlight] = useState(-1);
  const [pos, setPos] = useState<{
    top?: number;
    bottom?: number;
    left: number;
    width: number;
    maxHeight: number;
    flip: boolean;
  } | null>(null);

  const typeBufRef = useRef({ s: '', t: 0 });
  const [query, setQuery] = useState('');
  const searchRef = useRef<HTMLInputElement | null>(null);

  const close = useCallback(() => {
    setOpen(false);
    setPos(null);
    setQuery('');
  }, []);

  const fireChange = useCallback(
    (next: string) => {
      if (!onChange) return;
      const target = {
        value: next,
        name,
        type: 'select-one',
        checked: undefined,
      };
      onChange({
        target,
        currentTarget: target,
        nativeEvent: new Event('change'),
        isTrusted: true,
        preventDefault() {},
        stopPropagation() {},
        persist() {},
      });
    },
    [onChange, name],
  );

  const visibleOptions = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!searchable || !q) return options;
    return options.filter(
      (o) =>
        !o.disabled &&
        (o.label.toLowerCase().includes(q) || o.value.toLowerCase().includes(q)),
    );
  }, [options, query, searchable]);

  const select = useCallback(
    (idx: number) => {
      const opt = visibleOptions[idx];
      if (!opt || opt.disabled) return;
      close();
      if (opt.value !== selectedValue) fireChange(opt.value);
    },
    [visibleOptions, close, selectedValue, fireChange],
  );

  const openMenu = useCallback(() => {
    if (disabled) return;
    const el = triggerRef.current;
    if (!el || typeof document === 'undefined') return;
    const rect = el.getBoundingClientRect();
    const estimate = Math.min(248, options.length * 34 + 12);
    const viewportH = window.innerHeight;
    const below = viewportH - rect.bottom - 8;
    const flip = below < Math.min(estimate, 150) && rect.top - 8 > below;
    const available = flip ? rect.top - 12 : below;
    setPos({
      left: rect.left,
      width: Math.max(rect.width, 132),
      top: flip ? undefined : rect.bottom + 4,
      bottom: flip ? viewportH - rect.top + 4 : undefined,
      maxHeight: Math.max(140, Math.min(248, available)),
      flip,
    });
    setQuery('');
    const selIdx = options.findIndex((o) => o.value === selectedValue);
    const fallback = options.findIndex((o) => !o.disabled);
    setHighlight(selIdx >= 0 ? selIdx : fallback);
    setOpen(true);
    window.dispatchEvent(
      new CustomEvent(TSELECT_CLOSE_ALL, { detail: { source: menuId } }),
    );
    if (searchable) {
      requestAnimationFrame(() => searchRef.current?.focus());
    }
  }, [disabled, options, selectedValue, menuId, searchable]);

  const moveHighlight = useCallback(
    (delta: number) => {
      if (visibleOptions.length === 0) return;
      const n = visibleOptions.length;
      let i = highlight < 0 ? (delta > 0 ? -1 : 0) : highlight;
      for (let step = 0; step < n; step++) {
        i = (i + delta + n) % n;
        if (!visibleOptions[i].disabled) {
          setHighlight(i);
          return;
        }
      }
    },
    [highlight, visibleOptions],
  );

  const handleTypeahead = useCallback(
    (key: string) => {
      const now = Date.now();
      const buf = typeBufRef.current;
      buf.s = now - buf.t < 600 ? buf.s + key : key;
      buf.t = now;
      const prefix = buf.s.toLowerCase();
      const idx = options.findIndex(
        (o) => !o.disabled && o.label.toLowerCase().startsWith(prefix),
      );
      if (idx < 0) return;
      if (open) setHighlight(idx);
      else select(idx);
    },
    [options, open, select],
  );

  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLButtonElement>) => {
      if (disabled) return;
      switch (e.key) {
        case 'ArrowDown':
          e.preventDefault();
          if (open) moveHighlight(1);
          else openMenu();
          break;
        case 'ArrowUp':
          e.preventDefault();
          if (open) moveHighlight(-1);
          else openMenu();
          break;
        case 'Enter':
        case ' ':
          e.preventDefault();
          if (open) select(highlight);
          else openMenu();
          break;
        case 'Escape':
          if (open) {
            e.preventDefault();
            e.stopPropagation();
            close();
          }
          break;
        case 'Home':
          if (open) {
            e.preventDefault();
            const first = options.findIndex((o) => !o.disabled);
            if (first >= 0) setHighlight(first);
          }
          break;
        case 'End':
          if (open) {
            e.preventDefault();
            for (let i = options.length - 1; i >= 0; i--) {
              if (!options[i].disabled) {
                setHighlight(i);
                break;
              }
            }
          }
          break;
        case 'Tab':
          if (open) close(); 
          break;
        default:
          if (
            !searchable &&
            e.key.length === 1 &&
            !e.metaKey &&
            !e.ctrlKey &&
            !e.altKey
          ) {
            handleTypeahead(e.key);
          }
      }
    },
    [
      disabled,
      open,
      moveHighlight,
      openMenu,
      select,
      highlight,
      close,
      options,
      handleTypeahead,
      searchable,
    ],
  );

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (ev: PointerEvent) => {
      const t = ev.target as Node | null;
      if (
        t &&
        triggerRef.current?.contains(t) === false &&
        listRef.current?.contains(t) === false
      ) {
        close();
      }
    };
    const onScroll = (ev: Event) => {
      const t = ev.target;
      if (t instanceof Node && listRef.current?.contains(t)) return;
      close();
    };
    const onCloseAll = (ev: Event) => {
      const detail = (ev as CustomEvent<{ source: string }>).detail;
      if (!detail || detail.source !== menuId) close();
    };
    document.addEventListener('pointerdown', onPointerDown, true);
    window.addEventListener('scroll', onScroll, true); 
    window.addEventListener('resize', close);
    window.addEventListener(TSELECT_CLOSE_ALL, onCloseAll);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown, true);
      window.removeEventListener('scroll', onScroll, true);
      window.removeEventListener('resize', close);
      window.removeEventListener(TSELECT_CLOSE_ALL, onCloseAll);
    };
  }, [open, close, menuId]);

  useEffect(() => {
    if (!open || highlight < 0 || !listRef.current) return;
    const el = listRef.current.querySelector(`[data-idx="${highlight}"]`);
    el?.scrollIntoView({ block: 'nearest' });
  }, [highlight, open]);

  const [prevSearchState, setPrevSearchState] = useState<{ q: string; o: boolean; s: boolean | undefined; v: ThemedSelectOption[] } | null>(null);
  if (!prevSearchState || prevSearchState.q !== query || prevSearchState.o !== open || prevSearchState.s !== searchable || prevSearchState.v !== visibleOptions) {
    setPrevSearchState({ q: query, o: open, s: searchable, v: visibleOptions });
    if (open && searchable) setHighlight(visibleOptions.length > 0 ? 0 : -1);
  }

  useLayoutEffect(() => {
    const menu = listRef.current;
    if (!open || !menu) return;
    const labels = menu.querySelectorAll('.tselect-option-label');
    let widest = 0;
    labels.forEach((l) => {
      const el = l as HTMLElement;
      const prev = el.style.flex;
      el.style.flex = '0 0 auto';
      widest = Math.max(widest, el.scrollWidth);
      el.style.flex = prev;
    });
    if (widest <= 0) return;
    const desired = Math.min(widest + 10 + 10 + 8 + 14 + 12, 380);
    const current = parseFloat(menu.style.width) || 0;
    if (desired > current) menu.style.width = `${desired}px`;
  }, [open]);

  const triggerClasses = `tselect-trigger ${className || ''}`.trim();

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        role="combobox"
        id={id}
        name={name}
        className={triggerClasses}
        data-open={open ? 'true' : undefined}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        aria-activedescendant={
          open && highlight >= 0 ? `${menuId}-opt-${highlight}` : undefined
        }
        aria-label={ariaLabel}
        aria-describedby={ariaDescribedby}
        aria-disabled={disabled || undefined}
        data-value={selectedValue}
        title={title}
        disabled={disabled || undefined}
        onClick={() => (open ? close() : openMenu())}
        onKeyDown={handleKeyDown}
        {...rest}
      >
        <span
          className="tselect-value"
          title={selectedLabel}
          style={
            selectedOption?.fontFamily
              ? { fontFamily: selectedOption.fontFamily }
              : undefined
          }
        >
          {selectedOption?.swatch && (
            <span
              className="tselect-swatch"
              style={{ backgroundColor: selectedOption.swatch }}
              aria-hidden="true"
            />
          )}
          {selectedLabel}
        </span>
        <span className="tselect-arrow" aria-hidden="true">
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.5"
            strokeLinecap="round"
            strokeLinejoin="round"
            focusable="false"
          >
            <polyline points="6 9 12 15 18 9" />
          </svg>
        </span>
      </button>

      {open &&
        pos &&
        createPortal(
          <div
            ref={listRef}
            id={menuId}
            className="tselect-menu scroll-area"
            role="listbox"
            aria-label={ariaLabel || 'Options'}
            aria-hidden={false}
            data-flip={pos.flip ? 'up' : 'down'}
            style={{
              position: 'fixed',
              top: pos.top,
              bottom: pos.bottom,
              left: pos.left,
              width: pos.width,
              maxHeight: pos.maxHeight,
              zIndex: 'var(--z-popover)',
            }}
            onPointerDown={(e) => {
              if (
                searchRef.current &&
                e.target instanceof Node &&
                searchRef.current.contains(e.target)
              )
                return;
              e.preventDefault();
            }}
          >
            {searchable && (
              <div className="tselect-search" aria-hidden={false}>
                <input
                  ref={searchRef}
                  type="text"
                  role="searchbox"
                  aria-label="Filter options"
                  aria-controls={menuId}
                  placeholder="Type to search…"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'ArrowDown') {
                      e.preventDefault();
                      moveHighlight(1);
                    } else if (e.key === 'ArrowUp') {
                      e.preventDefault();
                      moveHighlight(-1);
                    } else if (e.key === 'Enter') {
                      e.preventDefault();
                      select(highlight);
                    } else if (e.key === 'Escape') {
                      e.preventDefault();
                      e.stopPropagation();
                      close();
                    }
                  }}
                />
              </div>
            )}
            {visibleOptions.length === 0 && (
              <div className="tselect-empty">
                {searchable && query ? 'No matches' : 'No options'}
              </div>
            )}
            {visibleOptions.map((opt, idx) => (
              <div
                key={`${opt.value}-${idx}`}
                id={`${menuId}-opt-${idx}`}
                role="option"
                aria-selected={opt.value === selectedValue}
                aria-disabled={opt.disabled || undefined}
                data-idx={idx}
                data-value={opt.value}
                className={[
                  'tselect-option',
                  idx === highlight ? 'is-highlight' : '',
                  opt.value === selectedValue ? 'is-selected' : '',
                  opt.disabled ? 'is-disabled' : '',
                ]
                  .filter(Boolean)
                  .join(' ')}
                style={{ ['--ts-i' as string]: Math.min(idx, 7) } as React.CSSProperties}
                onMouseMove={() => {
                  if (highlight !== idx) setHighlight(idx);
                }}
                onClick={() => select(idx)}
              >
                <span
                  className="tselect-option-label"
                  style={
                    opt.fontFamily
                      ? { fontFamily: opt.fontFamily }
                      : undefined
                  }
                >
                  {opt.swatch && (
                    <span
                      className="tselect-swatch"
                      style={{ backgroundColor: opt.swatch }}
                      aria-hidden="true"
                    />
                  )}
                  {opt.label}
                </span>
                <span className="tselect-check" aria-hidden="true">
                  <svg
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="3"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    focusable="false"
                  >
                    <polyline points="20 6 9 17 4 12" />
                  </svg>
                </span>
              </div>
            ))}
          </div>,
          document.body,
        )}
    </>
  );
}
