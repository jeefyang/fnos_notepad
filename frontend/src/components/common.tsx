import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import type { ComponentChildren } from 'preact';
import { Icon } from '../icons';
import { cx, copyText, fmtBytes, fmtDateTime, placeFloatingAtPoint, placeFloatingByAnchor } from '../util';

/* ---------- Toast / notification center ---------- */
export type ToastKind = 'info' | 'success' | 'warn' | 'error';
export interface ToastItem {
  id: number;
  kind: ToastKind;
  message: string;
  detail?: string;
  actionLabel?: string;
  onAction?: () => void | Promise<void>;
  sticky?: boolean;
  createdAt: number;
  progress?: number; // 0..1 or undefined
  closed?: boolean;
}

export function Toasts({ items, onClose }: { items: ToastItem[]; onClose: (id: number) => void }) {
  return (
    <div class="toasts" aria-live="polite">
      {items.map((t) => (
        <div key={t.id} class={cx('toast', t.kind)} role="status">
          <span class="toast-ic"><Icon name={t.kind === 'success' ? 'check' : t.kind === 'error' ? 'error' : t.kind === 'warn' ? 'warn' : 'info'} size={15} /></span>
          <div class="toast-body">
            <div class="toast-msg">{t.message}</div>
            {t.detail && <div class="toast-detail">{t.detail}</div>}
            {t.progress !== undefined && <div class="toast-progress"><div style={{ width: `${Math.round(t.progress * 100)}%` }} /></div>}
            {t.actionLabel && t.onAction && (
              <button class="toast-action" onClick={() => { void t.onAction!(); }}>{t.actionLabel}</button>
            )}
          </div>
          <button class="toast-x" title="关闭" onClick={() => onClose(t.id)}><Icon name="close" size={12} /></button>
        </div>
      ))}
    </div>
  );
}

/* ---------- Context menu (fixed positioned) ---------- */
export interface CtxMenuItem {
  label?: string;
  shortcut?: string;
  onClick?: () => void;
  disabled?: boolean;
  danger?: boolean;
  separator?: boolean;
  checked?: boolean;
  icon?: string;
  submenu?: CtxMenuItem[];
}

export function ContextMenu({ x, y, items, onClose }: { x: number; y: number; items: CtxMenuItem[]; onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState({ x, y });
  const [openSub, setOpenSub] = useState<number | null>(null);
  const [subPos, setSubPos] = useState<{ x: number; y: number; flipX: boolean; flipY: boolean } | null>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const p = placeFloatingAtPoint(x, y, r.width, r.height, 6);
    setPos({ x: p.x, y: p.y });
    setOpenSub(null);
    setSubPos(null);
  }, [x, y, items]);
  useLayoutEffect(() => {
    if (openSub === null) { setSubPos(null); return; }
    const menuEl = ref.current;
    if (!menuEl) return;
    const wrapEl = menuEl.querySelector<HTMLElement>(`.vm-wrap[data-ctx-i="${openSub}"]`);
    const subEl = wrapEl?.querySelector<HTMLElement>('.ctxmenu.submenu');
    if (!wrapEl || !subEl) return;
    const mr = menuEl.getBoundingClientRect();
    const ir = wrapEl.getBoundingClientRect();
    const sr = subEl.getBoundingClientRect();
    const margin = 6;
    const rightLimit = window.innerWidth - margin;
    const bottomLimit = window.innerHeight - margin;
    let nx = mr.right - 2;
    let flipX = false;
    if (nx + sr.width > rightLimit) { nx = mr.left - sr.width + 2; flipX = true; }
    let ny = ir.top - 4;
    let flipY = false;
    if (ny + sr.height > bottomLimit) { ny = ir.bottom + 4 - sr.height; flipY = true; }
    nx = Math.min(Math.max(margin, nx), Math.max(margin, rightLimit - sr.width));
    ny = Math.min(Math.max(margin, ny), Math.max(margin, bottomLimit - sr.height));
    setSubPos({ x: nx, y: ny, flipX, flipY });
  }, [openSub, pos, items]);
  useEffect(() => {
    const onDown = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) onClose(); };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); onClose(); } };
    const onResize = () => onClose();
    window.addEventListener('mousedown', onDown, true);
    window.addEventListener('keydown', onKey, true);
    window.addEventListener('resize', onResize);
    return () => {
      window.removeEventListener('mousedown', onDown, true);
      window.removeEventListener('keydown', onKey, true);
      window.removeEventListener('resize', onResize);
    };
  }, [x, y]);
  return (
    <div ref={ref} class="ctxmenu" style={{ left: `${pos.x}px`, top: `${pos.y}px` }} role="menu" onContextMenu={(e) => e.preventDefault()}>
      {items.map((it, i) => it.separator ? <div key={i} class="vm-sep" /> : (
        <div key={i} class="vm-wrap" data-ctx-i={i}>
          <button
            class={cx('vm-item', it.disabled && 'disabled', it.danger && 'danger')}
            disabled={it.disabled}
            role="menuitem"
            onClick={() => {
              if (it.disabled) return;
              if (it.submenu) { setOpenSub(openSub === i ? null : i); return; }
              onClose();
              it.onClick?.();
            }}
            onMouseEnter={() => { if (!it.submenu) setOpenSub(null); }}
          >
            <span class="vm-label">{it.checked ? '✓ ' : ''}{it.label}</span>
            {it.shortcut && <span class="vm-key">{it.shortcut}</span>}
            {it.submenu && <span class="vm-key">{openSub === i && subPos?.flipX ? '◂' : '▸'}</span>}
          </button>
          {it.submenu && openSub === i && (
            <div class="ctxmenu submenu" style={{ left: `${subPos?.x ?? 0}px`, top: `${subPos?.y ?? 0}px`, visibility: subPos ? 'visible' : 'hidden' }}>
              {it.submenu.map((s, j) => s.separator ? <div key={j} class="vm-sep" /> : (
                <button key={j} class={cx('vm-item', s.disabled && 'disabled')} disabled={s.disabled} onClick={() => { onClose(); s.onClick?.(); }}>
                  <span class="vm-label">{s.checked ? '✓ ' : ''}{s.label}</span>
                  {s.shortcut && <span class="vm-key">{s.shortcut}</span>}
                </button>
              ))}
            </div>
          )}
        </div>
      ))}
    </div>
  );
}

/* ---------- Modal ---------- */
export function Modal({ title, children, onClose, width, footer, className }: {
  title?: string; children: ComponentChildren; onClose: () => void; width?: number; footer?: ComponentChildren; className?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); onClose(); } };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [onClose]);
  return (
    <div class={cx('modal-backdrop', className)} onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div class="modal" ref={ref} style={width ? { width: `min(${width}px, calc(100vw - 24px))` } : undefined} role="dialog" aria-modal="true">
        {title && (
          <div class="modal-head">
            <span class="modal-title">{title}</span>
            <button class="ibtn" onClick={onClose} title="关闭 (Esc)"><Icon name="close" size={14} /></button>
          </div>
        )}
        <div class="modal-body">{children}</div>
        {footer && <div class="modal-foot">{footer}</div>}
      </div>
    </div>
  );
}

export function ConfirmDialog({ title, message, detail, confirmLabel = '确定', cancelLabel = '取消', danger, onConfirm, onCancel, extra }: {
  title: string; message: ComponentChildren; detail?: ComponentChildren; confirmLabel?: string; cancelLabel?: string; danger?: boolean;
  onConfirm: () => void; onCancel: () => void; extra?: { label: string; onClick: () => void; danger?: boolean }[];
}) {
  return (
    <Modal title={title} onClose={onCancel} width={420}>
      <div class="confirm-msg">{message}</div>
      {detail && <div class="confirm-detail">{detail}</div>}
      <div class="modal-actions">
        {extra?.map((x) => <button key={x.label} class={cx('vf-btn', x.danger && 'danger')} onClick={x.onClick}>{x.label}</button>)}
        <div class="flex1" />
        <button class="vf-btn" onClick={onCancel}>{cancelLabel}</button>
        <button class={cx('vf-btn', danger ? 'danger primary' : 'primary')} onClick={onConfirm} autoFocus>{confirmLabel}</button>
      </div>
    </Modal>
  );
}

export function PromptDialog({ title, label, value, placeholder, confirmLabel = '确定', onConfirm, onCancel, selectStem }: {
  title: string; label?: string; value: string; placeholder?: string; confirmLabel?: string; onConfirm: (v: string) => void; onCancel: () => void; selectStem?: boolean;
}) {
  const [v, setV] = useState(value);
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (el) {
      el.focus();
      if (selectStem) {
        const i = value.lastIndexOf('.');
        el.setSelectionRange(0, i > 0 ? i : value.length);
      } else el.select();
    }
  }, []);
  const submit = () => { if (v.trim()) onConfirm(v.trim()); };
  return (
    <Modal title={title} onClose={onCancel} width={420}>
      {label && <div class="field-label">{label}</div>}
      <input ref={ref} class="text-input" value={v} placeholder={placeholder} spellcheck={false}
        onInput={(e) => setV((e.target as HTMLInputElement).value)}
        onKeyDown={(e) => { if (e.key === 'Enter') submit(); }} />
      <div class="modal-actions">
        <div class="flex1" />
        <button class="vf-btn" onClick={onCancel}>取消</button>
        <button class="vf-btn primary" onClick={submit} disabled={!v.trim()}>{confirmLabel}</button>
      </div>
    </Modal>
  );
}

/* ---------- Sash (drag-resize separator) ---------- */
export function Sash({ dir, onDrag, onDragEnd, onReset, className, style }: {
  dir: 'h' | 'v'; // h = horizontal separator (resizes horizontally, col-resize), v = vertical (row-resize)
  onDrag: (delta: number, startClient: number, e: PointerEvent) => void;
  onDragEnd?: () => void;
  onReset?: () => void;
  className?: string;
  style?: Record<string, string | number>;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const state = useRef<{ start: number; last: number } | null>(null);
  const onPointerDown = (e: PointerEvent) => {
    if (e.button !== 0) return;
    e.preventDefault();
    const el = ref.current!;
    el.setPointerCapture(e.pointerId);
    state.current = { start: dir === 'h' ? e.clientX : e.clientY, last: dir === 'h' ? e.clientX : e.clientY };
    document.body.classList.add(dir === 'h' ? 'resizing-col' : 'resizing-row');
  };
  const onPointerMove = (e: PointerEvent) => {
    if (!state.current || !ref.current?.hasPointerCapture(e.pointerId)) return;
    const cur = dir === 'h' ? e.clientX : e.clientY;
    const delta = cur - state.current.last;
    state.current.last = cur;
    if (delta !== 0) onDrag(delta, state.current.start, e);
  };
  const finish = (e: PointerEvent) => {
    if (!state.current) return;
    state.current = null;
    document.body.classList.remove('resizing-col', 'resizing-row');
    try { ref.current?.releasePointerCapture(e.pointerId); } catch { /* ignore */ }
    onDragEnd?.();
  };
  const onKeyDown = (e: KeyboardEvent) => {
    const step = e.shiftKey ? 10 : 2;
    const dec = dir === 'h' ? 'ArrowLeft' : 'ArrowUp';
    const inc = dir === 'h' ? 'ArrowRight' : 'ArrowDown';
    if (e.key === dec) { e.preventDefault(); onDrag(-step, 0, e as unknown as PointerEvent); onDragEnd?.(); }
    else if (e.key === inc) { e.preventDefault(); onDrag(step, 0, e as unknown as PointerEvent); onDragEnd?.(); }
  };
  return (
    <div
      ref={ref}
      class={cx('sash', dir === 'h' ? 'sash-h' : 'sash-v', className)}
      style={style}
      role="separator"
      aria-orientation={dir === 'h' ? 'vertical' : 'horizontal'}
      tabIndex={0}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={finish}
      onPointerCancel={finish}
      onDblClick={() => onReset?.()}
      onKeyDown={onKeyDown}
    />
  );
}

/* ---------- small controls ---------- */
export function Toggle({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label?: string }) {
  return (
    <label class="toggle-row" onClick={(e) => { e.preventDefault(); onChange(!checked); }}>
      <span class={cx('toggle', checked && 'on')}><span class="toggle-knob" /></span>
      {label && <span>{label}</span>}
    </label>
  );
}

export function Segmented<T extends string>({ value, options, onChange }: { value: T; options: { value: T; label: string }[]; onChange: (v: T) => void }) {
  return (
    <div class="segmented" role="radiogroup">
      {options.map((o) => (
        <button key={o.value} class={cx(o.value === value && 'on')} role="radio" aria-checked={o.value === value} onClick={() => onChange(o.value)}>{o.label}</button>
      ))}
    </div>
  );
}

export function IconButton({ name, title, onClick, active, disabled, size = 15, className }: {
  name: string; title?: string; onClick?: (e: MouseEvent) => void; active?: boolean; disabled?: boolean; size?: number; className?: string;
}) {
  return (
    <button class={cx('ibtn', active && 'on', className)} title={title} aria-label={title} disabled={disabled} onClick={(e) => onClick?.(e as MouseEvent)}>
      <Icon name={name} size={size} />
    </button>
  );
}

export interface HeaderAction {
  key?: string;
  title: string;
  icon: string;
  onClick: () => void;
  disabled?: boolean;
  active?: boolean;
  className?: string;
  size?: number;
}

const HEAD_ACT_W = 24;
const HEAD_ACT_GAP = 2;

function headActionsWidth(count: number, withMore: boolean): number {
  return count * HEAD_ACT_W + Math.max(0, count - 1) * HEAD_ACT_GAP + (withMore ? HEAD_ACT_W + (count > 0 ? HEAD_ACT_GAP : 0) : 0);
}

/** Panel header action icons that collapse into a "…" dropdown when the sidebar is too narrow. */
export function HeaderActions({ actions }: { actions: HeaderAction[] }) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const moreRef = useRef<HTMLButtonElement>(null);
  const popRef = useRef<HTMLDivElement>(null);
  const [visibleCount, setVisibleCount] = useState(actions.length);
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<{ x: number; y: number } | null>(null);
  const n = actions.length;

  useLayoutEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const compute = () => {
      const w = el.clientWidth;
      let next = n;
      if (n > 0 && headActionsWidth(n, false) > w) {
        next = n - 1;
        while (next > 0 && headActionsWidth(next, true) > w) next--;
      }
      setVisibleCount((cur) => (cur === next ? cur : next));
    };
    compute();
    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(compute);
      ro.observe(el);
      return () => ro.disconnect();
    }
    window.addEventListener('resize', compute);
    return () => window.removeEventListener('resize', compute);
  }, [n]);

  const hidden = actions.slice(visibleCount);
  const showMore = hidden.length > 0;
  useEffect(() => { if (!showMore && open) setOpen(false); }, [showMore, open]);

  useLayoutEffect(() => {
    if (!open) { setPos(null); return; }
    const update = () => {
      const btn = moreRef.current; const pop = popRef.current;
      if (!btn || !pop) return;
      const br = btn.getBoundingClientRect();
      const pr = pop.getBoundingClientRect();
      const p = placeFloatingByAnchor(br, pr.width, pr.height, 'below', { align: 'end', gap: 4, margin: 8 });
      setPos({ x: p.x, y: p.y });
    };
    update();
    window.addEventListener('resize', update);
    return () => window.removeEventListener('resize', update);
  }, [open, visibleCount, actions.length]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (popRef.current?.contains(e.target as Node) || moreRef.current?.contains(e.target as Node)) return;
      setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); setOpen(false); } };
    window.addEventListener('mousedown', onDown, true);
    window.addEventListener('keydown', onKey, true);
    return () => { window.removeEventListener('mousedown', onDown, true); window.removeEventListener('keydown', onKey, true); };
  }, [open]);

  return (
    <div ref={wrapRef} class="vf-head-acts">
      {actions.slice(0, visibleCount).map((a, i) => (
        <IconButton key={a.key || i} name={a.icon} title={a.title} active={a.active} disabled={a.disabled} size={a.size} className={a.className} onClick={a.onClick} />
      ))}
      {showMore && (
        <button ref={moreRef} class={cx('ibtn head-acts-more', open && 'on')} title="更多操作" aria-label="更多操作" aria-haspopup="menu" aria-expanded={open}
          onClick={() => setOpen((v) => !v)}>
          <Icon name="more" size={15} />
        </button>
      )}
      {open && showMore && (
        <div ref={popRef} class="head-acts-pop" role="menu" style={{ left: `${pos?.x ?? 0}px`, top: `${pos?.y ?? 0}px`, visibility: pos ? 'visible' : 'hidden' }}>
          {hidden.map((a, i) => (
            <button key={a.key || i} class={cx('head-acts-pop-item', a.active && 'on')} role="menuitem" disabled={a.disabled} title={a.title}
              onClick={() => { setOpen(false); a.onClick(); }}>
              <Icon name={a.icon} size={a.size ?? 15} /><span>{a.title}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/* ---------- Searchable picker menu (encoding / language etc.) ---------- */
export interface PickerItem { id: string; name: string; desc?: string; section?: string; }
export interface PickerSection { label: string; items: PickerItem[]; }
export function PickerPopover({ title, subtitle, searchable, placeholder, sections, value, onPick, onClose, footer, anchor, width = 300, onHover }: {
  title: string; subtitle?: string; searchable?: boolean; placeholder?: string; sections: PickerSection[]; value?: string;
  onPick: (id: string) => void; onClose: () => void; footer?: ComponentChildren; anchor?: 'left' | 'right' | 'top'; width?: number;
  onHover?: (id: string | null) => void;
}) {
  const [q, setQ] = useState('');
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const onDown = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) onClose(); };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); onClose(); } };
    window.addEventListener('mousedown', onDown, true);
    window.addEventListener('keydown', onKey, true);
    return () => { window.removeEventListener('mousedown', onDown, true); window.removeEventListener('keydown', onKey, true); };
  }, [onClose]);
  const ql = q.trim().toLowerCase();
  const filtered = sections.map((sec) => ({
    label: sec.label,
    items: ql ? sec.items.filter((it) => it.name.toLowerCase().includes(ql) || (it.desc || '').toLowerCase().includes(ql) || it.id.toLowerCase().includes(ql)) : sec.items,
  })).filter((sec) => sec.items.length);
  return (
    <div ref={ref} class={cx('picker-pop', `anchor-${anchor || 'top'}`)} style={{ width: `${width}px` }} role="dialog">
      <div class="sm-head">
        <span class="sm-title">{title}</span>
        {subtitle && <span class="sm-sub">{subtitle}</span>}
      </div>
      {searchable && (
        <div class="sm-search">
          <Icon name="search" size={13} cls="sr-ic" />
          <input class="sm-input" placeholder={placeholder || '搜索…'} value={q} spellcheck={false} autofocus
            onInput={(e) => setQ((e.target as HTMLInputElement).value)} />
        </div>
      )}
      <div class="sm-list">
        {filtered.length === 0 && <div class="sm-empty">没有匹配项</div>}
        {filtered.map((sec) => (
          <div key={sec.label} class="sm-sec">
            <div class="sm-label">{sec.label}</div>
            {sec.items.map((it) => (
              <button key={it.id} class={cx('sm-item', it.id === value && 'on')} onClick={() => onPick(it.id)} onMouseEnter={() => onHover?.(it.id)} onMouseLeave={() => onHover?.(null)}>
                <span class="sm-ck">{it.id === value && <Icon name="check" size={12} />}</span>
                <span class="sm-name">{it.name}</span>
                {it.desc && <span class="sm-desc">{it.desc}</span>}
              </button>
            ))}
          </div>
        ))}
      </div>
      {footer && <div class="sm-foot">{footer}</div>}
    </div>
  );
}

/* ---------- misc ---------- */
export function FileMetaLine({ size, mtimeMs }: { size?: number; mtimeMs?: number }) {
  return <span class="meta-line">{fmtBytes(size)} · {mtimeMs ? fmtDateTime(mtimeMs) : '—'}</span>;
}

export async function copyWithToast(text: string, toast: (m: string, k?: ToastKind) => void, label = '已复制'): Promise<void> {
  const ok = await copyText(text);
  toast(ok ? label : '复制失败，请手动复制', ok ? 'success' : 'error');
}
