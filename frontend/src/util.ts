export function cx(...parts: (string | false | null | undefined | Record<string, boolean>)[]): string {
  const out: string[] = [];
  for (const p of parts) {
    if (!p) continue;
    if (typeof p === 'string') out.push(p);
    else for (const [k, v] of Object.entries(p)) if (v) out.push(k);
  }
  return out.join(' ');
}

export function basename(p: string): string {
  const s = p.replace(/\/+$/, '');
  const i = s.lastIndexOf('/');
  return i >= 0 ? s.slice(i + 1) || '/' : s;
}

export function dirname(p: string): string {
  const s = p.replace(/\/+$/, '');
  const i = s.lastIndexOf('/');
  if (i <= 0) return '/';
  return s.slice(0, i);
}

export function extname(name: string): string {
  const b = basename(name);
  const i = b.lastIndexOf('.');
  if (i <= 0) return '';
  return b.slice(i + 1).toLowerCase();
}

export function joinPath(dir: string, name: string): string {
  return dir.replace(/\/+$/, '') + '/' + name.replace(/^\/+/, '');
}

export function isInside(parent: string, child: string): boolean {
  if (parent === '/') return child.startsWith('/');
  const p = parent.replace(/\/+$/, '');
  return child === p || child.startsWith(p + '/');
}

export function segments(p: string): { name: string; path: string }[] {
  const out: { name: string; path: string }[] = [];
  const parts = p.split('/').filter(Boolean);
  let cur = '';
  for (const part of parts) {
    cur += '/' + part;
    out.push({ name: part, path: cur });
  }
  return out;
}

export function fmtBytes(n: number | undefined | null): string {
  if (n === undefined || n === null || isNaN(n)) return '—';
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(n < 10240 ? 1 : 0)} KB`;
  if (n < 1024 * 1024 * 1024) return `${(n / 1024 / 1024).toFixed(n < 10 * 1024 * 1024 ? 2 : 1)} MB`;
  return `${(n / 1024 / 1024 / 1024).toFixed(2)} GB`;
}

export function fmtTime(ms: number, withDate = true): string {
  if (!ms) return '—';
  const d = new Date(ms);
  const pad = (v: number) => String(v).padStart(2, '0');
  const t = `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
  if (!withDate) return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${t}`;
}

export function fmtDateTime(ms: number): string {
  return fmtTime(ms, true);
}

export function fmtShortTime(ms: number): string {
  return fmtTime(ms, false);
}

export function relTime(ms: number): string {
  const diff = Date.now() - ms;
  if (diff < 30_000) return '刚刚';
  if (diff < 60 * 60_000) return `${Math.floor(diff / 60_000)} 分钟前`;
  if (diff < 24 * 60 * 60_000) return `${Math.floor(diff / 3600_000)} 小时前`;
  if (diff < 30 * 24 * 60 * 60_000) return `${Math.floor(diff / 86400_000)} 天前`;
  const d = new Date(ms);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function fmtUptime(ms: number): string {
  const s = Math.floor(ms / 1000);
  if (s < 60) return `${s} 秒`;
  if (s < 3600) return `${Math.floor(s / 60)} 分 ${s % 60} 秒`;
  if (s < 86400) return `${Math.floor(s / 3600)} 小时 ${Math.floor((s % 3600) / 60)} 分`;
  return `${Math.floor(s / 86400)} 天 ${Math.floor((s % 86400) / 3600)} 小时`;
}

export function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
}

export function debounce<A extends unknown[]>(fn: (...a: A) => void, ms: number): ((...a: A) => void) & { cancel: () => void; flush: () => void } {
  let timer: number | undefined;
  let lastArgs: A | null = null;
  const wrapped = (...a: A) => {
    lastArgs = a;
    if (timer) window.clearTimeout(timer);
    timer = window.setTimeout(() => { timer = undefined; const args = lastArgs; lastArgs = null; if (args) fn(...args); }, ms);
  };
  wrapped.cancel = () => { if (timer) { window.clearTimeout(timer); timer = undefined; } lastArgs = null; };
  wrapped.flush = () => { if (timer) { window.clearTimeout(timer); timer = undefined; const args = lastArgs; lastArgs = null; if (args) fn(...args); } };
  return wrapped;
}

export async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch { /* fallthrough */ }
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.focus();
    ta.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(ta);
    return ok;
  } catch {
    return false;
  }
}

export function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

export function naturalCompare(a: string, b: string): number {
  return a.localeCompare(b, 'zh-CN', { numeric: true, sensitivity: 'base' });
}

export function matchFilter(name: string, pattern: string): boolean {
  const p = pattern.trim().toLowerCase();
  if (!p) return true;
  const n = name.toLowerCase();
  if (p.includes('*') || p.includes('?')) {
    const re = new RegExp('^' + p.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\?/g, '.') + '$', 'i');
    return re.test(n);
  }
  return n.includes(p);
}

/** Normalize a path in POSIX style, resolving `.` and `..`. */
export function normalizePath(p: string): string {
  const abs = p.startsWith('/');
  const out: string[] = [];
  for (const part of p.split('/')) {
    if (!part || part === '.') continue;
    if (part === '..') { if (out.length) out.pop(); continue; }
    out.push(part);
  }
  return (abs ? '/' : '') + out.join('/');
}

export function resolveRelative(baseDir: string, rel: string): string {
  if (rel.startsWith('/')) return normalizePath(rel);
  return normalizePath(baseDir.replace(/\/+$/, '') + '/' + rel);
}

export function parentRelPath(filePath: string, root: string): string {
  const d = dirname(filePath);
  if (isInside(root, d)) {
    const r = d.slice(root.replace(/\/+$/, '').length).replace(/^\/+/, '');
    return r;
  }
  return d;
}

export function relativePath(filePath: string, root: string): string {
  const r = root.replace(/\/+$/, '');
  if (filePath === r) return '';
  if (filePath.startsWith(r + '/')) return filePath.slice(r.length + 1);
  return filePath;
}

export function uid(prefix = 'g'): string {
  return prefix + Math.random().toString(36).slice(2, 8) + Date.now().toString(36).slice(-3);
}

export function isMacPlatform(): boolean {
  return /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);
}

export function isMod(e: KeyboardEvent | MouseEvent | PointerEvent): boolean {
  return isMacPlatform() ? e.metaKey : e.ctrlKey;
}

export interface ViewportRect {
  left: number;
  top: number;
  right: number;
  bottom: number;
  width: number;
  height: number;
}

export interface FloatingPos {
  x: number;
  y: number;
  flipX: boolean;
  flipY: boolean;
}

export const FLOAT_MARGIN = 6;

/** Keep a floating element fully inside the viewport. */
export function clampFloating(x: number, y: number, w: number, h: number, margin = FLOAT_MARGIN): { x: number; y: number } {
  const maxX = Math.max(margin, window.innerWidth - w - margin);
  const maxY = Math.max(margin, window.innerHeight - h - margin);
  return { x: clamp(x, margin, maxX), y: clamp(y, margin, maxY) };
}

/** Place a menu near a pointer; if it would overflow right/bottom, flip to the left/above the pointer. */
export function placeFloatingAtPoint(px: number, py: number, w: number, h: number, margin = FLOAT_MARGIN): FloatingPos {
  let x = px;
  let y = py;
  let flipX = false;
  let flipY = false;
  if (x + w > window.innerWidth - margin) { x = px - w; flipX = true; }
  if (y + h > window.innerHeight - margin) { y = py - h; flipY = true; }
  return { ...clampFloating(x, y, w, h, margin), flipX, flipY };
}

/** Place a popover relative to an anchor rect, flipping to the opposite side when it would leave the viewport. */
export function placeFloatingByAnchor(anchor: ViewportRect, w: number, h: number, prefer: 'below' | 'above' | 'right' | 'left' = 'below', opts: { align?: 'start' | 'center' | 'end'; gap?: number; margin?: number } = {}): FloatingPos {
  const margin = opts.margin ?? 8;
  const gap = opts.gap ?? 4;
  const align = opts.align ?? 'start';
  const rightLimit = window.innerWidth - margin;
  const bottomLimit = window.innerHeight - margin;
  let x = anchor.left;
  let y = anchor.bottom + gap;
  let flipX = false;
  let flipY = false;
  if (prefer === 'right' || prefer === 'left') {
    const openRight = prefer === 'right';
    x = openRight ? anchor.right + gap : anchor.left - gap - w;
    if (openRight && x + w > rightLimit) { x = anchor.left - gap - w; flipX = true; }
    else if (!openRight && x < margin) { x = anchor.right + gap; flipX = true; }
    y = anchor.top;
    if (y + h > bottomLimit) { y = anchor.bottom - h; flipY = true; }
  } else {
    if (align === 'center') x = anchor.left + anchor.width / 2 - w / 2;
    else if (align === 'end') x = anchor.right - w;
    if (x + w > rightLimit) { x = anchor.right - w; flipX = true; }
    if (x < margin) x = margin;
    const openBelow = prefer !== 'above';
    y = openBelow ? anchor.bottom + gap : anchor.top - gap - h;
    if (openBelow && y + h > bottomLimit) { y = anchor.top - gap - h; flipY = true; }
    else if (!openBelow && y < margin) { y = anchor.bottom + gap; flipY = true; }
  }
  return { ...clampFloating(x, y, w, h, margin), flipX, flipY };
}
