'use client';
import { useEffect, useId, useMemo, useRef, useState } from 'react';

export type SelectOption = { value: string; label: string };

type Props = {
  label: string;
  options: SelectOption[];
  /** Controlled value. Omit it (and use defaultValue) for an uncontrolled field inside a plain <form>. */
  value?: string;
  defaultValue?: string;
  onChange?: (value: string) => void;
  /** Submitted with the surrounding form through a hidden input. */
  name?: string;
  placeholder?: string;
  disabled?: boolean;
  error?: string;
};

/**
 * Styled select following the ARIA combobox + listbox pattern. Focus stays on the button; the highlighted
 * option is exposed through aria-activedescendant. Keyboard: Enter/Space/arrows open, arrows/Home/End move,
 * Enter/Space choose, Esc closes, Tab leaves, typing a letter jumps to the next matching option.
 */
export function Select({ label, options, value, defaultValue = '', onChange, name, placeholder = 'Selecione…', disabled, error }: Props) {
  const uid = useId();
  const btnId = `${uid}-btn`, lblId = `${uid}-lbl`, listId = `${uid}-list`, errId = `${uid}-err`;
  const [inner, setInner] = useState(defaultValue);
  const current = value ?? inner;
  const selectedIdx = useMemo(() => options.findIndex((o) => o.value === current), [options, current]);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const [up, setUp] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const typed = useRef({ text: '', at: 0 });

  const openList = () => {
    if (disabled) return;
    const r = root.current?.getBoundingClientRect();
    // not enough room below for ~260px of list: open upwards when there is more space above
    setUp(!!r && window.innerHeight - r.bottom < 260 && r.top > window.innerHeight - r.bottom);
    setActive(selectedIdx >= 0 ? selectedIdx : 0);
    setOpen(true);
  };
  const choose = (i: number) => {
    const o = options[i];
    if (!o) return;
    if (value === undefined) setInner(o.value);
    onChange?.(o.value);
    setOpen(false);
  };

  useEffect(() => {
    if (!open) return;
    const away = (e: MouseEvent) => { if (!root.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener('mousedown', away);
    return () => document.removeEventListener('mousedown', away);
  }, [open]);

  useEffect(() => {
    if (open) list.current?.querySelector<HTMLElement>(`[data-i="${active}"]`)?.scrollIntoView({ block: 'nearest' });
  }, [open, active]);

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (disabled) return;
    const last = options.length - 1;
    if (!open) {
      if (['Enter', ' ', 'ArrowDown', 'ArrowUp'].includes(e.key)) { e.preventDefault(); openList(); }
      return;
    }
    switch (e.key) {
      case 'ArrowDown': e.preventDefault(); setActive((i) => Math.min(i + 1, last)); break;
      case 'ArrowUp': e.preventDefault(); setActive((i) => Math.max(i - 1, 0)); break;
      case 'Home': e.preventDefault(); setActive(0); break;
      case 'End': e.preventDefault(); setActive(last); break;
      case 'Enter': case ' ': e.preventDefault(); choose(active); break;
      case 'Escape': e.preventDefault(); e.stopPropagation(); setOpen(false); break;
      case 'Tab': setOpen(false); break;
      default:
        if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
          const now = Date.now();
          typed.current = { text: (now - typed.current.at < 700 ? typed.current.text : '') + e.key.toLowerCase(), at: now };
          const t = typed.current.text;
          // a repeated single letter cycles through the options starting with it
          const from = t.length === 1 ? active + 1 : active;
          const hit = [...options.keys()].sort((a, b) => ((a - from + options.length) % options.length) - ((b - from + options.length) % options.length)).find((i) => options[i].label.toLowerCase().startsWith(t));
          if (hit !== undefined) setActive(hit);
        }
    }
  };

  const shown = selectedIdx >= 0 ? options[selectedIdx].label : null;
  return (
    <div className="field sel" ref={root}>
      <label id={lblId} htmlFor={btnId} className="sel-label">{label}</label>
      {name && <input type="hidden" name={name} value={current} />}
      <button
        type="button"
        id={btnId}
        role="combobox"
        className={`sel-btn${error ? ' is-invalid' : ''}`}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listId}
        aria-labelledby={`${lblId} ${btnId}`}
        aria-activedescendant={open ? `${uid}-o${active}` : undefined}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? errId : undefined}
        disabled={disabled}
        onClick={() => (open ? setOpen(false) : openList())}
        onKeyDown={onKeyDown}
      >
        <span className={`sel-value${shown === null ? ' placeholder' : ''}`}>{shown ?? placeholder}</span>
        <svg className="sel-arrow" width="12" height="8" viewBox="0 0 12 8" aria-hidden="true"><path d="M1 1.5l5 5 5-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /></svg>
      </button>
      {open && (
        <ul id={listId} ref={list} role="listbox" aria-labelledby={lblId} className={`sel-list${up ? ' up' : ''}`}>
          {options.map((o, i) => (
            <li
              key={o.value}
              id={`${uid}-o${i}`}
              data-i={i}
              role="option"
              aria-selected={i === selectedIdx}
              className={`sel-opt${i === active ? ' active' : ''}${i === selectedIdx ? ' selected' : ''}`}
              onMouseDown={(e) => e.preventDefault()} // keep focus on the button
              onMouseMove={() => setActive(i)}
              onClick={() => choose(i)}
              title={o.label}
            >
              <span className="sel-opt-text">{o.label}</span>
              {i === selectedIdx && <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true"><path d="M2.5 7.5l3 3 6-7" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg>}
            </li>
          ))}
        </ul>
      )}
      {error && <span id={errId} className="sel-error">{error}</span>}
    </div>
  );
}
