import { api } from './api';
import { dirname, normalizePath, resolveRelative } from './util';

/* ======================= shared scanning helpers ======================= */

/** Split lines while tracking fenced code blocks and frontmatter. */
function scanDoc(text: string): { lines: string[]; inFence: boolean[]; fence: string[] } {
  const lines = text.split('\n');
  const inFence = new Array<boolean>(lines.length).fill(false);
  const fenceLine = new Array<string>(lines.length).fill('');
  let start = 0;
  if (lines[0]?.trim() === '---') {
    for (let j = 1; j < Math.min(lines.length, 200); j++) {
      if (/^(---|\.\.\.)\s*$/.test(lines[j])) { for (let k = 0; k <= j; k++) inFence[k] = true; start = j + 1; break; }
    }
  }
  let fence: { ch: string; len: number; info: string } | null = null;
  for (let i = start; i < lines.length; i++) {
    const line = lines[i];
    if (fence) {
      inFence[i] = true;
      fenceLine[i] = fence.info;
      const fm = /^ {0,3}(`{3,}|~{3,})/.exec(line);
      if (fm && fm[1][0] === fence.ch && fm[1].length >= fence.len) fence = null;
      continue;
    }
    const open = /^ {0,3}(`{3,}|~{3,})(.*)$/.exec(line);
    if (open) {
      fence = { ch: open[1][0], len: open[1].length, info: (open[2] || '').trim() };
      inFence[i] = true; fenceLine[i] = fence.info;
      continue;
    }
  }
  return { lines, inFence, fence: fenceLine };
}

function maskInlineCode(line: string): string {
  if (!line.includes('`')) return line;
  let out = '';
  let i = 0;
  while (i < line.length) {
    if (line[i] === '`') {
      let n = 0;
      while (line[i + n] === '`') n++;
      const close = findBacktickRun(line, i + n, n);
      if (close >= 0) {
        out += ' '.repeat(close + n - i);
        i = close + n;
        continue;
      }
      out += line.slice(i, i + n);
      i += n;
      continue;
    }
    if (line[i] === '\\' && i + 1 < line.length) { out += line.slice(i, i + 2); i += 2; continue; }
    out += line[i];
    i++;
  }
  return out;
}

function findBacktickRun(line: string, from: number, n: number): number {
  let i = from;
  while (i < line.length) {
    if (line[i] === '`') {
      let k = 0;
      while (line[i + k] === '`') k++;
      if (k === n) return i;
      i += k;
    } else i++;
  }
  return -1;
}

/* ======================= headings & TOC ======================= */

export function cleanHeadingText(s: string): string {
  return s
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/<[^>]+>/g, '')
    .replace(/[*_`~]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function slugifyHeading(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s_-]/gu, '')
    .trim()
    .replace(/\s+/g, '-');
}

export interface HeadingInfo { level: number; text: string; line: number; slug: string }

export function extractHeadings(text: string): HeadingInfo[] {
  const { lines, inFence } = scanDoc(text);
  const out: HeadingInfo[] = [];
  const seen = new Map<string, number>();
  const push = (level: number, raw: string, line: number) => {
    const clean = cleanHeadingText(raw);
    if (!clean) return;
    const base = slugifyHeading(clean);
    const count = seen.get(base) || 0;
    seen.set(base, count + 1);
    const slug = count === 0 ? base : `${base}-${count}`;
    out.push({ level, text: clean, line, slug });
  };
  for (let i = 0; i < lines.length; i++) {
    if (inFence[i]) continue;
    const line = lines[i];
    const atx = /^ {0,3}(#{1,6})(?:[ \t]+(.*?))?[ \t]*$/.exec(line);
    if (atx) {
      push(atx[1].length, (atx[2] || '').replace(/[ \t]+#+[ \t]*$/, ''), i + 1);
      continue;
    }
    if (line.trim() && i + 1 < lines.length && !inFence[i + 1] && /^ {0,3}(=+|-+)\s*$/.test(lines[i + 1]) &&
      !/^ {0,3}(>|[-*+]\s|\d+[.)]\s|#|`{3}|~{3}|\|)/.test(line)) {
      push(lines[i + 1].trim()[0] === '=' ? 1 : 2, line, i + 1);
      i++;
    }
  }
  return out;
}

function escapeLinkLabel(s: string): string {
  return s.replace(/([\\\[\]])/g, '\\$1');
}

export function generateToc(text: string, opts: { minLevel?: number; maxLevel?: number } = {}): { toc: string; count: number } {
  const min = opts.minLevel ?? 1;
  const max = opts.maxLevel ?? 6;
  const hs = extractHeadings(text).filter((h) => h.level >= min && h.level <= max);
  if (!hs.length) return { toc: '', count: 0 };
  const baseLevel = Math.min(...hs.map((h) => h.level));
  const toc = hs.map((h) => {
    const indent = '  '.repeat(Math.max(0, h.level - baseLevel));
    return `${indent}- [${escapeLinkLabel(h.text || '(空标题)')}](#${h.slug})`;
  }).join('\n');
  return { toc, count: hs.length };
}

/* ======================= table formatter ======================= */

type Align = 'left' | 'right' | 'center' | null;

function isDelimiterRow(cells: string[]): boolean {
  if (!cells.length) return false;
  return cells.every((c) => /^:?-{1,}:?$/.test(c.trim()));
}

function parseAlign(cell: string): Align {
  const t = cell.trim();
  const l = t.startsWith(':');
  const r = t.endsWith(':');
  if (l && r) return 'center';
  if (l) return 'left';
  if (r) return 'right';
  return null;
}

function splitTableRow(line: string): string[] {
  let s = line.trim();
  if (s.startsWith('|')) s = s.slice(1);
  if (s.endsWith('|') && !isEscapedAt(s, s.length - 1)) s = s.slice(0, -1);
  const cells: string[] = [];
  let cur = '';
  let code = 0;
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (ch === '\\' && i + 1 < s.length) { cur += s.slice(i, i + 2); i++; continue; }
    if (ch === '`') {
      let n = 0;
      while (s[i + n] === '`') n++;
      if (code === 0) code = n; else if (code === n) code = 0;
      cur += s.slice(i, i + n);
      i += n - 1;
      continue;
    }
    if (ch === '|' && code === 0) { cells.push(cur.trim()); cur = ''; continue; }
    cur += ch;
  }
  cells.push(cur.trim());
  return cells;
}

function isEscapedAt(s: string, idx: number): boolean {
  let n = 0;
  for (let i = idx - 1; i >= 0 && s[i] === '\\'; i--) n++;
  return n % 2 === 1;
}

function dispWidth(s: string): number {
  let w = 0;
  for (const ch of s) {
    const cp = ch.codePointAt(0) || 0;
    if (cp === 0x200b || cp === 0x200c || cp === 0x200d || cp === 0xfeff) continue;
    if ((cp >= 0x0300 && cp <= 0x036f) || (cp >= 0x1ab0 && cp <= 0x1aff) || (cp >= 0x20d0 && cp <= 0x20ff)) continue;
    if (
      (cp >= 0x1100 && cp <= 0x115f) || (cp >= 0x2e80 && cp <= 0xa4cf) || (cp >= 0xac00 && cp <= 0xd7a3) ||
      (cp >= 0xf900 && cp <= 0xfaff) || (cp >= 0xfe30 && cp <= 0xfe4f) || (cp >= 0xff00 && cp <= 0xff60) ||
      (cp >= 0xffe0 && cp <= 0xffe6) || (cp >= 0x1f300 && cp <= 0x1faff) || (cp >= 0x20000 && cp <= 0x3fffd) ||
      cp === 0x2705 || cp === 0x274c || cp === 0x26a0
    ) w += 2; else w += 1;
  }
  return w;
}

function padCell(text: string, width: number, align: Align): string {
  const w = dispWidth(text);
  const pad = Math.max(0, width - w);
  if (align === 'right') return ' '.repeat(pad) + text;
  if (align === 'center') { const l = Math.floor(pad / 2); return ' '.repeat(l) + text + ' '.repeat(pad - l); }
  return text + ' '.repeat(pad);
}

function delimiterCell(width: number, align: Align): string {
  if (align === 'center') return ':' + '-'.repeat(Math.max(1, width - 2)) + ':';
  if (align === 'left') return ':' + '-'.repeat(Math.max(1, width - 1));
  if (align === 'right') return '-'.repeat(Math.max(1, width - 1)) + ':';
  return '-'.repeat(Math.max(1, width));
}

function renderTable(header: string[], aligns: string[], body: string[][]): string {
  const cols = Math.max(header.length, aligns.length, ...body.map((r) => r.length), 1);
  const alignList: Align[] = [];
  for (let i = 0; i < cols; i++) alignList.push(parseAlign(aligns[i] || ''));
  const norm = (r: string[]) => { const a = r.slice(0, cols); while (a.length < cols) a.push(''); return a; };
  const h = norm(header);
  const rows = body.map(norm);
  const widths = new Array<number>(cols).fill(0);
  const minWidth = (a: Align) => a === 'center' ? 5 : a ? 4 : 3;
  for (let c = 0; c < cols; c++) {
    widths[c] = Math.max(minWidth(alignList[c]), dispWidth(h[c]));
    for (const r of rows) widths[c] = Math.max(widths[c], dispWidth(r[c]));
  }
  const line = (cells: string[]) => '| ' + cells.map((cell, c) => padCell(cell, widths[c], alignList[c])).join(' | ') + ' |';
  const out = [line(h), '| ' + widths.map((w, c) => delimiterCell(w, alignList[c])).join(' | ') + ' |'];
  for (const r of rows) out.push(line(r));
  return out.join('\n');
}

export function formatMarkdownTables(text: string): { text: string; tables: number; changed: boolean } {
  const { lines, inFence } = scanDoc(text);
  const out: string[] = [];
  let tables = 0;
  let changed = false;
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (!inFence[i] && line.includes('|') && i + 1 < lines.length && !inFence[i + 1] && lines[i + 1].includes('|')) {
      const header = splitTableRow(line);
      const delim = splitTableRow(lines[i + 1]);
      if (isDelimiterRow(delim) && (header.length >= 2 || /^\s*\|/.test(line))) {
        const body: string[][] = [];
        let j = i + 2;
        while (j < lines.length) {
          const l = lines[j];
          if (!l.trim() || inFence[j]) break;
          if (!l.includes('|')) break;
          if (/^\s{0,3}(#{1,6}\s|```|~~~|>)/.test(l)) break;
          body.push(splitTableRow(l));
          j++;
        }
        const rendered = renderTable(header, delim, body);
        const original = lines.slice(i, j).join('\n');
        if (rendered !== original) changed = true;
        out.push(rendered);
        tables++;
        i = j;
        continue;
      }
    }
    out.push(line);
    i++;
  }
  return { text: out.join('\n'), tables, changed };
}

/* ======================= link checker ======================= */

export interface MdIssue { line: number; column: number; message: string; severity: 'error' | 'warn' | 'info'; text?: string }

interface RefCandidate { target: string; line: number; column: number; kind: 'link' | 'image' | 'def' | 'ref' }

const SKIP_SCHEMES = /^(?:https?:|mailto:|tel:|data:|javascript:|ftp:|ftps:|\/\/)/i;

function parseLinkDest(s: string, openIdx: number): { dest: string; end: number } | null {
  let i = openIdx + 1;
  while (i < s.length && (s[i] === ' ' || s[i] === '\t')) i++;
  if (i >= s.length) return null;
  let dest = '';
  if (s[i] === '<') {
    const close = s.indexOf('>', i + 1);
    if (close < 0) return null;
    dest = s.slice(i + 1, close);
    i = close + 1;
  } else {
    let depth = 0;
    const start = i;
    while (i < s.length) {
      const ch = s[i];
      if (ch === '\\' && i + 1 < s.length) { i += 2; continue; }
      if (ch === '(') depth++;
      else if (ch === ')') { if (depth === 0) break; depth--; }
      else if ((ch === ' ' || ch === '\t') && depth === 0) break;
      i++;
    }
    dest = s.slice(start, i);
  }
  while (i < s.length && (s[i] === ' ' || s[i] === '\t')) i++;
  if (i < s.length && s[i] !== ')') {
    const q = s[i];
    if (q === '"' || q === "'" || q === '(') {
      const closeCh = q === '(' ? ')' : q;
      i++;
      while (i < s.length && s[i] !== closeCh) { if (s[i] === '\\') i++; i++; }
      if (s[i] === closeCh) i++;
      while (i < s.length && (s[i] === ' ' || s[i] === '\t')) i++;
    }
  }
  if (i >= s.length || s[i] !== ')') return null;
  return { dest: dest.trim(), end: i };
}

function extractLinkRefs(text: string): { refs: RefCandidate[]; defined: Set<string>; undefinedRefs: { label: string; line: number; column: number; text: string }[] } {
  const { lines, inFence } = scanDoc(text);
  const refs: RefCandidate[] = [];
  const defined = new Set<string>();
  const defs: { label: string; line: number; column: number; target: string; raw: string }[] = [];
  const usedRefs: { label: string; line: number; column: number; text: string }[] = [];

  const normLabel = (s: string) => s.trim().replace(/\s+/g, ' ').toLowerCase();

  for (let i = 0; i < lines.length; i++) {
    if (inFence[i]) continue;
    const raw = lines[i];
    if (!raw.trim()) continue;
    // reference definition: [label]: target
    const def = /^ {0,3}\[([^\]]+)\]:\s*(<[^>]+>|\S+)/.exec(raw);
    if (def) {
      const target = def[2].startsWith('<') ? def[2].slice(1, -1) : def[2];
      defined.add(normLabel(def[1]));
      defs.push({ label: def[1], line: i + 1, column: (def.index || 0) + 1, target, raw });
      refs.push({ target, line: i + 1, column: raw.indexOf('[') + 1, kind: 'def' });
      continue;
    }
    const masked = maskInlineCode(raw);
    // inline links/images
    let p = 0;
    while (p < masked.length) {
      const bang = masked[p] === '!' && masked[p + 1] === '[';
      const open = masked[p] === '[';
      if (!open && !bang) { p++; continue; }
      if (masked[p - 1] === '\\' && !bang) { p++; continue; }
      const labelStart = bang ? p + 1 : p;
      let depth = 0;
      let q = labelStart;
      let close = -1;
      while (q < masked.length) {
        const ch = masked[q];
        if (ch === '\\') { q += 2; continue; }
        if (ch === '[') depth++;
        else if (ch === ']') { depth--; if (depth === 0) { close = q; break; } }
        q++;
      }
      if (close < 0) { p++; continue; }
      const after = close + 1;
      if (masked[after] === '(') {
        const parsed = parseLinkDest(masked, after);
        if (parsed) {
          if (parsed.dest) {
            refs.push({ target: parsed.dest, line: i + 1, column: p + 1, kind: bang ? 'image' : 'link' });
          }
          p = parsed.end + 1;
          continue;
        }
      } else if (masked[after] === '[') {
        const rClose = masked.indexOf(']', after + 1);
        if (rClose > after) {
          let refLabel = raw.slice(after + 1, rClose);
          if (!refLabel.trim()) refLabel = raw.slice(labelStart + 1, close);
          usedRefs.push({ label: refLabel, line: i + 1, column: p + 1, text: raw.slice(p, rClose + 1) });
          p = rClose + 1;
          continue;
        }
      }
      p = close + 1;
    }
  }
  const undefinedRefs = usedRefs.filter((u) => !defined.has(normLabel(u.label)));
  return { refs, defined, undefinedRefs };
}

function tryDecode(s: string): string {
  try { return decodeURIComponent(s); } catch { return s; }
}

export async function findBrokenLinks(text: string, docPath: string): Promise<MdIssue[]> {
  const { refs, undefinedRefs } = extractLinkRefs(text);
  const issues: MdIssue[] = [];
  const headings = extractHeadings(text);
  const slugs = new Set(headings.map((h) => h.slug));
  const baseDir = docPath ? dirname(docPath) : '';
  const localRefs: { ref: RefCandidate; path: string; anchor: string; onlyAnchor: boolean }[] = [];
  const localPathSet = new Set<string>();

  for (const ref of refs) {
    const target = ref.target.trim();
    if (!target) continue;
    if (SKIP_SCHEMES.test(target)) continue;
    let clean = target;
    let anchor = '';
    const hash = clean.indexOf('#');
    if (hash >= 0) { anchor = clean.slice(hash + 1); clean = clean.slice(0, hash); }
    const q = clean.indexOf('?');
    if (q >= 0) clean = clean.slice(0, q);
    clean = tryDecode(clean);
    if (!clean) {
      // same-file anchor
      if (anchor) {
        const a = tryDecode(anchor).toLowerCase();
        if (!slugs.has(a) && a !== 'top') {
          issues.push({ line: ref.line, column: ref.column, message: `同一文件中的锚点不存在：#${anchor}`, severity: 'warn', text: target });
        }
      }
      continue;
    }
    if (!docPath && !clean.startsWith('/')) {
      issues.push({ line: ref.line, column: ref.column, message: `未保存的文件无法检查相对路径：${target}`, severity: 'info', text: target });
      continue;
    }
    const full = clean.startsWith('/') ? normalizePath(clean) : resolveRelative(baseDir || '/', clean);
    localPathSet.add(full);
    localRefs.push({ ref, path: full, anchor, onlyAnchor: false });
  }

  for (const u of undefinedRefs) {
    issues.push({ line: u.line, column: u.column, message: `引用链接的标签未定义：[${u.label}]`, severity: 'warn', text: u.text });
  }

  if (localRefs.length) {
    const paths = [...localPathSet];
    try {
      const { items } = await api.statBatch(paths);
      const exists = new Map<string, boolean>();
      for (const it of items) exists.set(it.path, it.exists);
      for (const lr of localRefs) {
        if (!exists.get(lr.path)) {
          const label = lr.ref.kind === 'image' ? '图片' : lr.ref.kind === 'def' ? '引用定义指向的文件' : '链接指向的文件';
          issues.push({ line: lr.ref.line, column: lr.ref.column, message: `${label}不存在：${lr.ref.target}`, severity: 'error', text: lr.ref.target });
        }
      }
    } catch {
      issues.push({ line: 1, column: 1, message: '无法检查本地路径（stat-batch 请求失败）', severity: 'info' });
    }
  }

  issues.sort((a, b) => a.line - b.line || a.column - b.column);
  return issues;
}
