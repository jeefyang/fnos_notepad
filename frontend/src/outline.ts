import { detectLineLevel, stripAnsi } from './editor/log';
import { extractSymbols } from './markdown';

export type OutlineMode = 'markdown' | 'json' | 'yaml' | 'log' | 'code' | 'plain';

export interface OutlineItem {
  id: string;
  label: string;
  kind: string;
  line: number;
  column?: number;
  detail?: string;
  count?: number;
  children?: OutlineItem[];
}

export interface OutlineResult {
  mode: OutlineMode;
  ok: boolean;
  error?: string;
  summary: string;
  items: OutlineItem[];
  total: number;
  truncated: boolean;
}

export interface OutlineOpts {
  /** Added to every emitted line number (used for paged giant files). */
  lineOffset?: number;
  giantPage?: boolean;
}

const MAX_TEXT = 2 * 1024 * 1024;
const MAX_ITEMS = 4000;
const MAX_DEPTH = 24;
const MAX_LOG_LINES = 50000;
const MAX_LOG_BYTES = 4 * 1024 * 1024;
const MAX_LOG_ENTRIES = 2500;

export function outlineModeFor(lang: { id: string; format?: string; log?: boolean } | null | undefined, fileName = ''): OutlineMode {
  if (!lang) return 'plain';
  if (lang.id === 'markdown') return 'markdown';
  if (lang.format === 'json') return 'json';
  if (lang.format === 'yaml') return 'yaml';
  if (lang.id === 'log' || lang.log || fileName.toLowerCase().endsWith('.log')) return 'log';
  if (lang.id === 'plaintext' || lang.id === 'csv' || lang.id === 'tsv' || lang.id === 'diff') return 'plain';
  return 'code';
}

export async function buildOutline(text: string, mode: OutlineMode, opts: OutlineOpts = {}): Promise<OutlineResult> {
  const offset = Math.max(0, opts.lineOffset || 0);
  if (mode === 'plain') return { mode, ok: true, summary: '', items: [], total: 0, truncated: false };
  if (mode === 'json' || mode === 'yaml') {
    const cut = text.length > MAX_TEXT ? text.slice(0, MAX_TEXT) : text;
    return parseStructured(cut, mode, offset, text.length > MAX_TEXT);
  }
  if (mode === 'log') {
    const cut = text.length > MAX_LOG_BYTES ? text.slice(0, MAX_LOG_BYTES) : text;
    return parseLog(cut, offset, !!opts.giantPage || text.length > MAX_LOG_BYTES);
  }
  const cut = text.length > MAX_TEXT ? text.slice(0, MAX_TEXT) : text;
  if (mode === 'markdown') return parseMarkdown(cut, offset, text.length > MAX_TEXT);
  return parseCode(cut, mode, offset, text.length > MAX_TEXT);
}

/* ---------------- Markdown ---------------- */

function cleanInlineHeading(s: string): string {
  return s
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/<[^>]+>/g, '')
    .replace(/[*_`~]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function parseMarkdown(text: string, offset: number, cutBySize: boolean): OutlineResult {
  const lines = text.split('\n');
  const items: OutlineItem[] = [];
  const stack: { level: number; item: OutlineItem }[] = [];
  let total = 0;
  let truncated = cutBySize;
  let fence: { ch: string; len: number } | null = null;

  let start = 0;
  if (lines[0]?.trim() === '---') {
    for (let j = 1; j < Math.min(lines.length, 200); j++) {
      if (/^(---|\.\.\.)\s*$/.test(lines[j])) { start = j + 1; break; }
    }
  }

  for (let i = start; i < lines.length; i++) {
    const line = lines[i];
    if (fence) {
      const fm = /^ {0,3}(`{3,}|~{3,})/.exec(line);
      if (fm && fm[1][0] === fence.ch && fm[1].length >= fence.len) fence = null;
      continue;
    }
    const open = /^ {0,3}(`{3,}|~{3,})/.exec(line);
    if (open) { fence = { ch: open[1][0], len: open[1].length }; continue; }

    let level = 0;
    let raw = '';
    let column = 1;
    const atx = /^( {0,3})(#{1,6})(?:[ \t]+(.*?))?[ \t]*$/.exec(line);
    if (atx) {
      level = atx[2].length;
      raw = (atx[3] || '').replace(/[ \t]+#+[ \t]*$/, '');
      column = atx[1].length + 1;
    } else if (
      line.trim() && i + 1 < lines.length && /^ {0,3}(=+|-+)\s*$/.test(lines[i + 1]) &&
      !/^ {0,3}(>|[-*+]\s|\d+[.)]\s|#|`{3}|~{3}|\|)/.test(line)
    ) {
      level = lines[i + 1].trim()[0] === '=' ? 1 : 2;
      raw = line;
      column = 1;
      i++;
    }
    if (!level) continue;
    const label = cleanInlineHeading(raw) || '（空标题）';
    const item: OutlineItem = { id: `md:${offset + i + 1}`, label, kind: 'h' + level, line: offset + i + 1, column };
    while (stack.length && stack[stack.length - 1].level >= level) stack.pop();
    if (stack.length) {
      const parent = stack[stack.length - 1].item;
      (parent.children || (parent.children = [])).push(item);
    } else {
      items.push(item);
    }
    stack.push({ level, item });
    total++;
    if (total >= MAX_ITEMS) { truncated = true; break; }
  }
  return {
    mode: 'markdown',
    ok: true,
    summary: total ? `${total} 个标题` : '没有标题',
    items,
    total,
    truncated,
  };
}

/* ---------------- JSON / YAML ---------------- */

function failOutline(mode: OutlineMode, error: string): OutlineResult {
  return { mode, ok: false, error, summary: '', items: [], total: 0, truncated: false };
}

async function parseStructured(text: string, mode: 'json' | 'yaml', offset: number, cutBySize: boolean): Promise<OutlineResult> {
  let Y: any;
  try { Y = await import('yaml'); } catch (e) { return failOutline(mode, '无法加载 YAML 解析器：' + String(e)); }
  const lc = new Y.LineCounter();
  let docs: any[] = [];
  let firstError: string | undefined;
  try {
    if (mode === 'json') {
      docs = [Y.parseDocument(text, { lineCounter: lc, prettyErrors: true, uniqueKeys: false })];
    } else {
      docs = Y.parseAllDocuments(text, { lineCounter: lc, prettyErrors: true, uniqueKeys: false });
    }
  } catch (e) {
    return failOutline(mode, (e as Error)?.message || String(e));
  }
  if (!Array.isArray(docs)) docs = [];
  for (const d of docs) {
    if (d?.errors?.length && !firstError) firstError = d.errors[0]?.message || String(d.errors[0]);
  }
  if (docs.length === 0) {
    if (firstError) return failOutline(mode, firstError);
    return { mode, ok: true, summary: '空文档', items: [], total: 0, truncated: cutBySize };
  }

  const lineOf = (node: any): number => {
    const off = node?.range?.[0];
    if (typeof off !== 'number') return offset + 1;
    try { return offset + (lc.linePos(Math.max(0, Math.min(off, text.length))).line || 1); } catch { return offset + 1; }
  };

  let total = 0;
  let truncated = cutBySize;
  const resolveNode = (node: any, doc: any): any => {
    if (node && Y.isAlias?.(node)) {
      try { return node.resolve(doc) ?? node; } catch { return node; }
    }
    return node;
  };
  const scalarInfo = (node: any): { kind: string; detail: string } => {
    const raw = node && typeof node === 'object' && 'value' in node ? node.value : node;
    if (raw === null || raw === undefined) return { kind: 'null', detail: 'null' };
    if (typeof raw === 'string') {
      const j = JSON.stringify(raw);
      return { kind: 'string', detail: j.length > 60 ? j.slice(0, 59) + '…"' : j };
    }
    if (typeof raw === 'number') return { kind: 'number', detail: String(raw) };
    if (typeof raw === 'bigint') return { kind: 'number', detail: raw.toString() };
    if (typeof raw === 'boolean') return { kind: 'boolean', detail: raw ? 'true' : 'false' };
    if (raw instanceof Date) { const iso = raw.toISOString(); return { kind: 'string', detail: JSON.stringify(iso) }; }
    return { kind: 'unknown', detail: String(raw) };
  };
  const scalarText = (node: any): string | null => {
    const raw = node && typeof node === 'object' && 'value' in node ? node.value : node;
    if (raw === null || raw === undefined) return 'null';
    if (typeof raw === 'string') return raw;
    if (typeof raw === 'number' || typeof raw === 'boolean' || typeof raw === 'bigint') return String(raw);
    if (raw instanceof Date) return raw.toISOString();
    return null;
  };
  const mapPair = (items: any[], keyName: string): any | undefined => {
    for (const pair of items) {
      const k = pair?.key;
      if (k && Y.isScalar?.(k) && String(k.value) === keyName) return pair;
    }
    return undefined;
  };
  const arrayLabel = (node: any, doc: any, index: number): string => {
    const n = resolveNode(node, doc);
    if (!n || !Y.isMap?.(n) || !Array.isArray(n.items)) return `[${index}]`;
    for (const key of ['name', 'title', 'id', 'label', 'key']) {
      const pair = mapPair(n.items, key);
      if (!pair?.value || Y.isMap?.(pair.value) || Y.isSeq?.(pair.value) || Y.isAlias?.(pair.value)) continue;
      const text = scalarText(pair.value);
      if (text === null || !text.trim()) continue;
      const short = text.replace(/\s+/g, ' ').trim();
      return `[${index}] ${short.length > 30 ? short.slice(0, 30) + '…' : short}`;
    }
    return `[${index}]`;
  };

  const build = (node: any, doc: any, label: string, id: string, depth: number, lineOverride?: number): OutlineItem => {
    total++;
    const keyLine = lineOverride ?? lineOf(node);
    if (depth > MAX_DEPTH) {
      truncated = true;
      return { id, label, kind: 'unknown', line: keyLine, detail: '…' };
    }
    if (node && Y.isAlias?.(node)) {
      let aliasName = '*alias';
      try { aliasName = '*' + String(node.source ?? 'alias'); } catch { /* ignore */ }
      return { id, label, kind: 'alias', line: keyLine, detail: aliasName };
    }
    const n = node;
    if (n && Y.isMap?.(n)) {
      const pairs: any[] = Array.isArray(n.items) ? n.items : [];
      const children: OutlineItem[] = [];
      for (let i = 0; i < pairs.length; i++) {
        if (total >= MAX_ITEMS) { truncated = true; break; }
        const pair = pairs[i];
        const kNode = pair?.key;
        let keyText = '';
        if (kNode && Y.isScalar?.(kNode)) keyText = kNode.value === null || kNode.value === undefined ? '' : String(kNode.value);
        else if (kNode) { try { keyText = String(kNode); } catch { keyText = '?'; } }
        if (!keyText) keyText = '（空键）';
        const kLine = (kNode ? lineOf(kNode) : 0) || keyLine;
        const childId = `${id}/${i}`;
        const val = pair?.value;
        if (val === null || val === undefined) {
          total++;
          children.push({ id: childId, label: keyText, kind: 'null', line: kLine, detail: 'null' });
        } else if (Y.isAlias?.(val)) {
          total++;
          let aliasName = '*alias';
          try { aliasName = '*' + String(val.source ?? 'alias'); } catch { /* ignore */ }
          children.push({ id: childId, label: keyText, kind: 'alias', line: kLine, detail: aliasName });
        } else if (Y.isMap?.(val) || Y.isSeq?.(val)) {
          const child = build(val, doc, keyText, childId, depth + 1, kLine);
          child.line = kLine;
          children.push(child);
        } else {
          total++;
          const info = scalarInfo(val);
          children.push({ id: childId, label: keyText, kind: info.kind, line: kLine, detail: info.detail });
        }
      }
      const kind = 'object';
      return { id, label, kind, line: keyLine, count: pairs.length, children };
    }
    if (n && Y.isSeq?.(n)) {
      const seqItems: any[] = Array.isArray(n.items) ? n.items : [];
      const children: OutlineItem[] = [];
      for (let i = 0; i < seqItems.length; i++) {
        if (total >= MAX_ITEMS) { truncated = true; break; }
        const el = seqItems[i];
        const childId = `${id}/${i}`;
        if (el === null || el === undefined) {
          total++;
          children.push({ id: childId, label: `[${i}]`, kind: 'null', line: lineOf(n), detail: 'null' });
        } else if (Y.isAlias?.(el)) {
          total++;
          let aliasName = '*alias';
          try { aliasName = '*' + String(el.source ?? 'alias'); } catch { /* ignore */ }
          children.push({ id: childId, label: `[${i}]`, kind: 'alias', line: lineOf(el), detail: aliasName });
        } else if (Y.isMap?.(el) || Y.isSeq?.(el)) {
          children.push(build(el, doc, arrayLabel(el, doc, i), childId, depth + 1));
        } else {
          total++;
          const info = scalarInfo(el);
          children.push({ id: childId, label: `[${i}]`, kind: info.kind, line: lineOf(el), detail: info.detail });
        }
      }
      return { id, label, kind: 'array', line: keyLine, count: seqItems.length, children };
    }
    const info = scalarInfo(n);
    return { id, label, kind: info.kind, line: keyLine, detail: info.detail };
  };

  let items: OutlineItem[] = [];
  if (docs.length === 1) {
    const doc = docs[0];
    const contents = doc?.contents;
    if (contents === null || contents === undefined) {
      if (firstError) return failOutline(mode, firstError);
      return { mode, ok: true, summary: '空文档', items: [], total: 0, truncated };
    }
    if (Y.isMap?.(contents) || Y.isSeq?.(contents)) {
      const root = build(contents, doc, '', 'r', 0);
      if (root.children) { items = root.children; total--; } else items = [root];
    } else {
      items = [build(contents, doc, '值', 'r', 0)];
    }
  } else {
    docs.forEach((doc, di) => {
      const contents = doc?.contents;
      if (contents === null || contents === undefined) {
        total++;
        items.push({ id: `d${di}`, label: `文档 ${di + 1}`, kind: 'null', line: offset + 1, detail: '空文档' });
        return;
      }
      if (Y.isMap?.(contents) || Y.isSeq?.(contents)) {
        const root = build(contents, doc, `文档 ${di + 1}`, `d${di}`, 0, lineOf(contents));
        items.push(root);
      } else {
        items.push({ ...build(contents, doc, `文档 ${di + 1}`, `d${di}`, 0), line: lineOf(contents) });
      }
    });
  }

  return {
    mode,
    ok: true,
    error: firstError,
    summary: total ? `${total} 个节点` : '空文档',
    items,
    total,
    truncated,
  };
}

/* ---------------- Log ---------------- */

const LOG_LEVELS: { key: 'error' | 'warn' | 'info' | 'debug'; label: string }[] = [
  { key: 'error', label: '错误' },
  { key: 'warn', label: '警告' },
  { key: 'info', label: '信息' },
  { key: 'debug', label: '调试' },
];

function logLabel(plain: string): string {
  const s = plain.trim().replace(/\s+/g, ' ');
  return s.length > 180 ? s.slice(0, 180) + '…' : s;
}

function timestampBucket(plain: string): string | null {
  let m = /(?:^|[\s[(])(\d{4})[-/](\d{2})[-/](\d{2})[ T](\d{2}):\d{2}/.exec(plain);
  if (m) return `${m[1]}-${m[2]}-${m[3]} ${m[4]}:00`;
  m = /^\s*\[?([A-Z][a-z]{2})\s+(\d{1,2})\s+(\d{2}):\d{2}/.exec(plain);
  if (m) return `${m[1]} ${m[2].padStart(2, '0')} ${m[3]}:00`;
  return null;
}

function parseLog(text: string, offset: number, giantPage: boolean): OutlineResult {
  const lines = text.split('\n');
  const byLevel: Record<string, OutlineItem[]> = { error: [], warn: [], info: [], debug: [] };
  const tsGroups = new Map<string, OutlineItem[]>();
  let entryCount = 0;
  let timedCount = 0;
  let scannedBytes = 0;
  let scannedLines = 0;
  let truncated = giantPage;
  let firstLine: Record<string, number> = {};

  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i];
    scannedBytes += raw.length + 1;
    scannedLines++;
    if (scannedLines > MAX_LOG_LINES || scannedBytes > MAX_LOG_BYTES) { truncated = true; break; }
    if (!raw.trim()) continue;
    const plain = stripAnsi(raw);
    const lv = detectLineLevel(plain);
    const lineNo = offset + i + 1;
    if (lv === 'error' || lv === 'warn' || lv === 'info' || lv === 'debug') {
      if (entryCount >= MAX_LOG_ENTRIES) { truncated = true; break; }
      const bucket = byLevel[lv];
      if (!bucket.length) firstLine[lv] = lineNo;
      bucket.push({ id: `log:${lv}:${i + 1}`, label: logLabel(plain), kind: lv, line: lineNo, column: 1 });
      entryCount++;
    } else if (timedCount < MAX_LOG_ENTRIES) {
      const tb = timestampBucket(plain);
      if (tb) {
        let list = tsGroups.get(tb);
        if (!list) { list = []; tsGroups.set(tb, list); }
        list.push({ id: `log:ts:${i + 1}`, label: logLabel(plain), kind: 'other', line: lineNo, column: 1 });
        timedCount++;
      }
    }
  }

  const items: OutlineItem[] = [];
  let total = 0;
  if (entryCount > 0) {
    for (const lv of LOG_LEVELS) {
      const list = byLevel[lv.key];
      if (!list.length) continue;
      total += list.length;
      const line = list[0].line || firstLine[lv.key] || offset + 1;
      items.push({ id: `log-group:${lv.key}`, label: lv.label, kind: lv.key, line, count: list.length, children: list });
    }
  } else if (tsGroups.size > 0) {
    for (const [bucket, list] of tsGroups) {
      if (!list.length) continue;
      total += list.length;
      items.push({ id: `log-ts:${bucket}`, label: bucket, kind: 'other', line: list[0].line, count: list.length, children: list });
    }
  }

  const counts = LOG_LEVELS
    .filter((lv) => byLevel[lv.key].length)
    .map((lv) => `${lv.label} ${byLevel[lv.key].length}`)
    .join(' · ');
  const summary = total
    ? (entryCount > 0 ? `${total} 条${truncated ? '+' : ''}${counts ? ' · ' + counts : ''}` : `${tsGroups.size} 个时段 · ${total} 条`)
    : '未识别到日志级别或时间戳';
  return { mode: 'log', ok: true, summary, items, total, truncated };
}

/* ---------------- Code symbols ---------------- */

function parseCode(text: string, _langId: string, offset: number, cutBySize: boolean): OutlineResult {
  const syms = extractSymbols(text, '');
  const items: OutlineItem[] = syms.map((s, i) => ({
    id: `sym:${s.line}:${i}`,
    label: s.name,
    kind: s.kind,
    line: offset + s.line,
    column: s.column,
  }));
  return {
    mode: 'code',
    ok: true,
    summary: items.length ? `${items.length} 个符号` : '未识别到符号',
    items,
    total: items.length,
    truncated: cutBySize,
  };
}
