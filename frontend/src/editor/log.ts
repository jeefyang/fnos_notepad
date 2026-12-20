/* Log viewer enhancements: ANSI SGR rendering, level highlighting and line filtering. */
import { StateEffect, StateField, type Extension, type Range, type Text } from '@codemirror/state';
import { EditorView, Decoration, ViewPlugin, type DecorationSet, type ViewUpdate } from '@codemirror/view';
import type { LogLevelFilter } from '../model/doc';

/* ---------- ANSI sequence helpers ---------- */

/** Length of an ANSI escape sequence starting at `i` (0 when not an escape). */
export function ansiSeqLength(text: string, i: number): number {
  if (text.charCodeAt(i) !== 0x1b) return 0;
  const next = text[i + 1];
  if (next === '[') {
    let j = i + 2;
    while (j < text.length) {
      const code = text.charCodeAt(j);
      if (code >= 0x40 && code <= 0x7e) return j + 1 - i;
      j++;
      if (j - i > 64) break;
    }
    return text.length - i;
  }
  if (next === ']') {
    let j = i + 2;
    while (j < text.length) {
      if (text[j] === '\x07') return j + 1 - i;
      if (text[j] === '\x1b' && text[j + 1] === '\\') return j + 2 - i;
      j++;
      if (j - i > 4096) break;
    }
    return text.length - i;
  }
  if (next === undefined) return 1;
  return 2;
}

export function stripAnsi(text: string): string {
  if (text.indexOf('\x1b') < 0) return text;
  let out = '';
  let i = 0;
  while (i < text.length) {
    if (text.charCodeAt(i) === 0x1b) {
      i += Math.max(1, ansiSeqLength(text, i));
      continue;
    }
    out += text[i++];
  }
  return out;
}

function stripAnsiWithMap(text: string): { plain: string; map: number[] } {
  if (text.indexOf('\x1b') < 0) {
    const map: number[] = [];
    for (let i = 0; i <= text.length; i++) map.push(i);
    return { plain: text, map };
  }
  const chunks: string[] = [];
  const map: number[] = [];
  let i = 0;
  while (i < text.length) {
    if (text.charCodeAt(i) === 0x1b) {
      i += Math.max(1, ansiSeqLength(text, i));
      continue;
    }
    chunks.push(text[i]);
    map.push(i);
    i++;
  }
  map.push(text.length);
  return { plain: chunks.join(''), map };
}

const ANSI_NAMES = ['black', 'red', 'green', 'yellow', 'blue', 'magenta', 'cyan', 'white'];
function ansiPaletteColor(n: number): string {
  if (n < 8) return `var(--ansi-${ANSI_NAMES[n]})`;
  if (n < 16) return `var(--ansi-bright-${ANSI_NAMES[n - 8]})`;
  if (n < 232) {
    const i = n - 16;
    const step = (v: number) => (v === 0 ? 0 : 55 + v * 40);
    return `rgb(${step(Math.floor(i / 36))},${step(Math.floor((i % 36) / 6))},${step(i % 6)})`;
  }
  const v = 8 + (n - 232) * 10;
  return `rgb(${v},${v},${v})`;
}

interface AnsiStyle {
  fg: string | null;
  bg: string | null;
  bold: boolean;
  dim: boolean;
  italic: boolean;
  underline: boolean;
  strike: boolean;
  inverse: boolean;
}
const emptyAnsi = (): AnsiStyle => ({ fg: null, bg: null, bold: false, dim: false, italic: false, underline: false, strike: false, inverse: false });

function applySgr(prev: AnsiStyle, params: string): AnsiStyle {
  const s = { ...prev };
  const parts = params === '' ? [0] : params.split(';').map((p) => {
    const n = parseInt(p, 10);
    return Number.isFinite(n) ? n : 0;
  });
  for (let i = 0; i < parts.length; i++) {
    const p = parts[i];
    if (p === 0) Object.assign(s, emptyAnsi());
    else if (p === 1) s.bold = true;
    else if (p === 2) s.dim = true;
    else if (p === 3) s.italic = true;
    else if (p === 4) s.underline = true;
    else if (p === 7) s.inverse = true;
    else if (p === 9) s.strike = true;
    else if (p === 22) { s.bold = false; s.dim = false; }
    else if (p === 23) s.italic = false;
    else if (p === 24) s.underline = false;
    else if (p === 27) s.inverse = false;
    else if (p === 29) s.strike = false;
    else if (p >= 30 && p <= 37) s.fg = ansiPaletteColor(p - 30);
    else if (p === 39) s.fg = null;
    else if (p >= 40 && p <= 47) s.bg = ansiPaletteColor(p - 40);
    else if (p === 49) s.bg = null;
    else if (p >= 90 && p <= 97) s.fg = ansiPaletteColor(p - 90 + 8);
    else if (p >= 100 && p <= 107) s.bg = ansiPaletteColor(p - 100 + 8);
    else if (p === 38 || p === 48) {
      const key = p === 38 ? 'fg' : 'bg';
      if (parts[i + 1] === 5 && i + 2 < parts.length) {
        s[key] = ansiPaletteColor(Math.max(0, Math.min(255, parts[i + 2])));
        i += 2;
      } else if (parts[i + 1] === 2 && i + 4 < parts.length) {
        const r = Math.max(0, Math.min(255, parts[i + 2]));
        const g = Math.max(0, Math.min(255, parts[i + 3]));
        const b = Math.max(0, Math.min(255, parts[i + 4]));
        s[key] = `rgb(${r},${g},${b})`;
        i += 4;
      }
    }
  }
  return s;
}

function styleToCss(s: AnsiStyle): string {
  const decls: string[] = [];
  let fg = s.fg;
  let bg = s.bg;
  if (s.inverse) {
    const nfg = bg ?? 'var(--bg)';
    const nbg = fg ?? 'var(--text)';
    fg = nfg; bg = nbg;
  }
  if (fg) decls.push(`color:${fg}`);
  if (bg) decls.push(`background-color:${bg}`);
  if (s.bold) decls.push('font-weight:600');
  if (s.dim) decls.push('opacity:.72');
  if (s.italic) decls.push('font-style:italic');
  const deco: string[] = [];
  if (s.underline) deco.push('underline');
  if (s.strike) deco.push('line-through');
  if (deco.length) decls.push(`text-decoration:${deco.join(' ')}`);
  return decls.join(';');
}

const ansiPlugin = ViewPlugin.fromClass(class {
  decorations: DecorationSet;
  constructor(view: EditorView) { this.decorations = this.build(view); }
  update(u: ViewUpdate) {
    if (u.docChanged || u.viewportChanged) this.decorations = this.build(u.view);
  }
  build(view: EditorView): DecorationSet {
    const ranges: Range<Decoration>[] = [];
    const doc = view.state.doc;
    for (const { from, to } of view.visibleRanges) {
      if (to <= from) continue;
      const first = doc.lineAt(from).number;
      const last = doc.lineAt(to - 1).number;
      let st = emptyAnsi();
      for (let n = first; n <= last; n++) {
        const line = doc.line(n);
        const text = line.text;
        if (text.indexOf('\x1b') < 0) continue;
        let i = 0;
        let segStart = 0;
        const flush = (end: number) => {
          if (end <= segStart) return;
          const css = styleToCss(st);
          if (css) ranges.push(Decoration.mark({ attributes: { style: css } }).range(line.from + segStart, line.from + end));
        };
        while (i < text.length) {
          const esc = text.indexOf('\x1b', i);
          if (esc < 0) break;
          flush(esc);
          const len = Math.max(1, ansiSeqLength(text, esc));
          ranges.push(Decoration.replace({}).range(line.from + esc, line.from + Math.min(text.length, esc + len)));
          if (text[esc + 1] === '[' && text[esc + len - 1] === 'm') {
            st = applySgr(st, text.slice(esc + 2, esc + len - 1));
          }
          i = esc + len;
          segStart = i;
        }
        flush(text.length);
      }
    }
    return Decoration.set(ranges, true);
  }
}, { decorations: (v) => v.decorations });

/* ---------- log level detection & highlighting ---------- */

const LEVEL_SRC = '(^|[^A-Za-z0-9_])(ERROR|FATAL|CRITICAL|SEVERE|EXCEPTION|TRACEBACK|WARN|WARNING|INFO|NOTICE|DEBUG|TRACE|VERBOSE|ERR)(?=[^A-Za-z0-9_]|$)';
const LEVEL_RANK: Record<LogLevelFilter, number> = { all: 0, other: 0, debug: 1, info: 2, warn: 3, error: 4 };

function tokenLevel(tok: string): LogLevelFilter {
  const u = tok.toUpperCase();
  if (u === 'ERROR' || u === 'FATAL' || u === 'CRITICAL' || u === 'SEVERE' || u === 'EXCEPTION' || u === 'TRACEBACK' || u === 'ERR') return 'error';
  if (u === 'WARN' || u === 'WARNING') return 'warn';
  if (u === 'INFO' || u === 'NOTICE') return 'info';
  return 'debug';
}

export function detectLineLevel(plain: string): LogLevelFilter {
  const re = new RegExp(LEVEL_SRC, 'gi');
  let best: LogLevelFilter = 'other';
  let m: RegExpExecArray | null;
  while ((m = re.exec(plain)) !== null) {
    const lv = tokenLevel(m[2]);
    if (LEVEL_RANK[lv] > LEVEL_RANK[best]) best = lv;
    if (best === 'error') break;
  }
  return best;
}

const logLevelPlugin = ViewPlugin.fromClass(class {
  decorations: DecorationSet;
  constructor(view: EditorView) { this.decorations = this.build(view); }
  update(u: ViewUpdate) {
    if (u.docChanged || u.viewportChanged) this.decorations = this.build(u.view);
  }
  build(view: EditorView): DecorationSet {
    const ranges: Range<Decoration>[] = [];
    const doc = view.state.doc;
    for (const { from, to } of view.visibleRanges) {
      if (to <= from) continue;
      const first = doc.lineAt(from).number;
      const last = doc.lineAt(to - 1).number;
      for (let n = first; n <= last; n++) {
        const line = doc.line(n);
        if (!line.text) continue;
        const { plain, map } = stripAnsiWithMap(line.text);
        if (!plain) continue;
        const re = new RegExp(LEVEL_SRC, 'gi');
        let severity: LogLevelFilter = 'other';
        let m: RegExpExecArray | null;
        while ((m = re.exec(plain)) !== null) {
          const tok = m[2];
          const idx = m.index + m[1].length;
          const lv = tokenLevel(tok);
          if (LEVEL_RANK[lv] > LEVEL_RANK[severity]) severity = lv;
          const rawFrom = line.from + map[idx];
          const rawTo = line.from + map[idx + tok.length - 1] + 1;
          const cls = lv === 'error' ? 'cm-log-error' : lv === 'warn' ? 'cm-log-warn' : lv === 'info' ? 'cm-log-info' : 'cm-log-debug';
          ranges.push(Decoration.mark({ class: cls }).range(rawFrom, rawTo));
        }
        if (severity === 'error') ranges.push(Decoration.line({ class: 'cm-log-line-error' }).range(line.from));
        else if (severity === 'warn') ranges.push(Decoration.line({ class: 'cm-log-line-warn' }).range(line.from));
      }
    }
    return Decoration.set(ranges, true);
  }
}, { decorations: (v) => v.decorations });

/* ---------- line filter state ---------- */

export interface LogFilterConfig {
  query: string;
  level: LogLevelFilter;
}
export interface LogFilterState extends LogFilterConfig {
  lines: number[];
  current: number;
  truncated: boolean;
  total: number;
}

const MAX_FILTER_SCAN = 8 * 1024 * 1024;

function computeMatches(doc: Text, query: string, level: LogLevelFilter): { lines: number[]; truncated: boolean } {
  const q = query.trim().toLowerCase();
  if (!q && level === 'all') return { lines: [], truncated: false };
  const lines: number[] = [];
  let truncated = false;
  let scanned = 0;
  for (let n = 1; n <= doc.lines; n++) {
    const line = doc.line(n);
    scanned += line.length + 1;
    if (scanned > MAX_FILTER_SCAN) { truncated = true; break; }
    const plain = stripAnsi(line.text);
    if (level !== 'all' && detectLineLevel(plain) !== level) continue;
    if (q && !plain.toLowerCase().includes(q)) continue;
    lines.push(n);
  }
  return { lines, truncated };
}

export const setLogFilterEffect = StateEffect.define<LogFilterConfig | null>();
export const stepLogFilterEffect = StateEffect.define<number>();
export const setLogFilterCurrentEffect = StateEffect.define<number>();

export const logFilterField = StateField.define<LogFilterState>({
  create: () => ({ query: '', level: 'all', lines: [], current: -1, truncated: false, total: 0 }),
  update(value, tr) {
    let query = value.query;
    let level = value.level;
    let configChanged = false;
    let navTo: number | null = null;
    let navDelta = 0;
    for (const e of tr.effects) {
      if (e.is(setLogFilterEffect)) {
        const next = e.value
          ? { query: e.value.query.trim(), level: e.value.level }
          : { query: '', level: 'all' as LogLevelFilter };
        if (next.query !== query || next.level !== level) {
          query = next.query; level = next.level;
          configChanged = true;
        }
      } else if (e.is(setLogFilterCurrentEffect)) {
        navTo = e.value;
      } else if (e.is(stepLogFilterEffect)) {
        navDelta += e.value;
      }
    }
    if (!configChanged && !tr.docChanged && navTo === null && navDelta === 0) return value;
    const active = query.length > 0 || level !== 'all';
    let lines = value.lines;
    let truncated = value.truncated;
    let current = value.current;
    if (configChanged || tr.docChanged) {
      if (active) {
        const res = computeMatches(tr.newDoc, query, level);
        lines = res.lines;
        truncated = res.truncated;
        current = lines.length ? (configChanged ? 0 : Math.min(Math.max(current, 0), lines.length - 1)) : -1;
      } else {
        lines = []; truncated = false; current = -1;
      }
    }
    if (lines.length) {
      if (navTo !== null) current = ((Math.floor(navTo) % lines.length) + lines.length) % lines.length;
      if (navDelta !== 0) current = (((current < 0 ? 0 : current) + navDelta) % lines.length + lines.length) % lines.length;
    } else current = -1;
    return { query, level, lines, current, truncated, total: tr.newDoc.lines };
  },
});

const logFilterPlugin = ViewPlugin.fromClass(class {
  decorations: DecorationSet;
  constructor(view: EditorView) { this.decorations = this.build(view); }
  update(u: ViewUpdate) {
    const oldVal = u.startState.field(logFilterField, false);
    const newVal = u.state.field(logFilterField, false);
    if (oldVal !== newVal || u.docChanged || u.viewportChanged) this.decorations = this.build(u.view);
  }
  build(view: EditorView): DecorationSet {
    const st = view.state.field(logFilterField, false);
    if (!st || (!st.query && st.level === 'all')) return Decoration.none;
    const ranges: Range<Decoration>[] = [];
    const doc = view.state.doc;
    const matchSet = new Set(st.lines);
    const currentLine = st.current >= 0 ? st.lines[st.current] : -1;
    const q = st.query.toLowerCase();
    for (const { from, to } of view.visibleRanges) {
      if (to <= from) continue;
      const first = doc.lineAt(from).number;
      const last = doc.lineAt(to - 1).number;
      for (let n = first; n <= last; n++) {
        if (!matchSet.has(n)) {
          ranges.push(Decoration.line({ class: 'cm-log-dim' }).range(doc.line(n).from));
          continue;
        }
        const line = doc.line(n);
        ranges.push(Decoration.line({ class: n === currentLine ? 'cm-log-match cm-log-current' : 'cm-log-match' }).range(line.from));
        if (!q) continue;
        const { plain, map } = stripAnsiWithMap(line.text);
        const lower = plain.toLowerCase();
        let idx = 0;
        while ((idx = lower.indexOf(q, idx)) >= 0) {
          const rawFrom = line.from + map[idx];
          const rawTo = line.from + map[idx + q.length - 1] + 1;
          ranges.push(Decoration.mark({ class: 'cm-log-hit' }).range(rawFrom, rawTo));
          idx += Math.max(1, q.length);
        }
      }
    }
    return Decoration.set(ranges, true);
  }
}, { decorations: (v) => v.decorations });

const logTheme = EditorView.baseTheme({
  '.cm-log-error': { color: '#f2707a', fontWeight: '600' },
  '.cm-log-warn': { color: '#e5b567', fontWeight: '600' },
  '.cm-log-info': { color: '#6cc4c4' },
  '.cm-log-debug': { color: 'var(--muted)' },
  '.cm-log-line-error': { backgroundColor: 'color-mix(in srgb, #f2707a 9%, transparent)', boxShadow: 'inset 2px 0 0 #f2707a' },
  '.cm-log-line-warn': { backgroundColor: 'color-mix(in srgb, #e5b567 7%, transparent)', boxShadow: 'inset 2px 0 0 #e5b567' },
  '.cm-log-dim': { opacity: '0.28' },
  '.cm-log-match': { backgroundColor: 'color-mix(in srgb, var(--accent) 6%, transparent)' },
  '.cm-log-current': { backgroundColor: 'color-mix(in srgb, var(--accent) 15%, transparent)', boxShadow: 'inset 2px 0 0 var(--accent)' },
  '.cm-log-hit': { backgroundColor: 'color-mix(in srgb, var(--accent) 38%, transparent)', color: 'var(--strong)', borderRadius: '2px' },
});

/** Extensions enabled for log documents (viewport-only, safe for large files). */
export function logEnhancements(): Extension[] {
  return [logLevelPlugin, ansiPlugin, logTheme];
}

/** Always-on filter state + decoration plugin (cheap when no filter is set). */
export function logFilterEnhancements(): Extension[] {
  return [logFilterField, logFilterPlugin];
}
