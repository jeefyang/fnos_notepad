import { DEFAULT_SNIPPETS, type SnippetDef } from './types';
import { getLang } from './editor/languages';
import { makeUuid } from './textTools';

export interface SnippetRenderInput {
  filename?: string;
  filepath?: string;
  selection?: string;
  now?: Date;
  uuid?: string;
}

export interface SnippetStop {
  from: number;
  to: number;
}

export interface RenderedSnippet {
  text: string;
  stops: SnippetStop[];
  final: number;
}

export function makeSnippetId(): string {
  return `snip-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

export function sanitizeSnippets(raw: unknown): SnippetDef[] {
  if (!Array.isArray(raw)) return DEFAULT_SNIPPETS.map((s) => ({ ...s }));
  const out: SnippetDef[] = [];
  const ids = new Set<string>();
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const o = item as Record<string, unknown>;
    const body = typeof o.body === 'string' ? o.body : '';
    if (!body.trim()) continue;
    const name = typeof o.name === 'string' && o.name.trim() ? o.name.trim() : '未命名片段';
    const prefix = typeof o.prefix === 'string' ? o.prefix.trim() : '';
    const scope = typeof o.scope === 'string' ? o.scope.trim() : '';
    let id = typeof o.id === 'string' && o.id ? o.id : makeSnippetId();
    if (ids.has(id)) id = makeSnippetId();
    ids.add(id);
    const description = typeof o.description === 'string' && o.description.trim() ? o.description.trim() : undefined;
    out.push({ id, name, prefix, scope, body, ...(description ? { description } : {}) });
  }
  return out;
}

function scopeIds(scope: string): string[] {
  const s = scope.trim();
  if (!s || s === '*' || s === 'all') return [];
  return s.split(',').map((x) => x.trim()).filter(Boolean);
}

export function snippetApplies(snippet: SnippetDef, langId: string): boolean {
  const ids = scopeIds(snippet.scope);
  return ids.length === 0 || ids.includes(langId);
}

export function snippetScopeLabel(scope: string): string {
  const ids = scopeIds(scope);
  if (!ids.length) return '全部语言';
  return ids.map((id) => getLang(id)?.name || id).join(' / ');
}

function pad2(n: number, width = 2): string {
  return String(n).padStart(width, '0');
}

function makeVars(input: SnippetRenderInput): Record<string, string> {
  const now = input.now || new Date();
  const year = String(now.getFullYear());
  const month = pad2(now.getMonth() + 1);
  const day = pad2(now.getDate());
  const hour = pad2(now.getHours());
  const minute = pad2(now.getMinutes());
  const second = pad2(now.getSeconds());
  const date = `${year}-${month}-${day}`;
  const time = `${hour}:${minute}:${second}`;
  const filename = input.filename || '';
  const dot = filename.lastIndexOf('.');
  const filenameStem = dot > 0 ? filename.slice(0, dot) : filename;
  return {
    date, time, datetime: `${date} ${time}`,
    year, month, day, hour, minute, second,
    timestamp: String(Math.floor(now.getTime() / 1000)),
    filename, filenameStem, filepath: input.filepath || filename,
    selection: input.selection || '',
    uuid: input.uuid || makeUuid(),
  };
}

/** Find the next `${...}` token at start and return its balanced content (supports nested braces). */
function readBraced(s: string, start: number): { content: string; end: number } | null {
  let depth = 1;
  let j = start + 2;
  while (j < s.length) {
    const ch = s[j];
    if (ch === '\\') { j += 2; continue; }
    if (ch === '{') { depth++; j++; continue; }
    if (ch === '}') {
      depth--;
      if (depth === 0) return { content: s.slice(start + 2, j), end: j + 1 };
    }
    j++;
  }
  return null;
}

function expandNamedVars(text: string, vars: Record<string, string>): string {
  if (!text.includes('${')) return text;
  let out = '';
  let i = 0;
  while (i < text.length) {
    if (text[i] === '\\' && text[i + 1] === '$') { out += '$'; i += 2; continue; }
    if (text[i] === '$' && text[i + 1] === '{') {
      const tok = readBraced(text, i);
      if (tok) {
        const name = tok.content.trim();
        if (/^\d+$/.test(name.split(':', 1)[0].trim())) {
          out += text.slice(i, tok.end);
        } else if (name === 'cursor') {
          // final cursor marker inside a default value is ignored
        } else if (Object.prototype.hasOwnProperty.call(vars, name)) {
          out += vars[name];
        } else {
          out += text.slice(i, tok.end);
        }
        i = tok.end;
        continue;
      }
    }
    out += text[i++];
  }
  return out;
}

function applyIndent(raw: string, stops: SnippetStop[], finalRaw: number | null, indent: string): RenderedSnippet {
  if (!indent) {
    const final = finalRaw === null ? raw.length : Math.max(0, Math.min(raw.length, finalRaw));
    return { text: raw, stops, final };
  }
  const map: number[] = new Array(raw.length + 1);
  let out = '';
  for (let i = 0; i <= raw.length; i++) {
    if (i > 0 && raw[i - 1] === '\n' && i < raw.length && raw[i] !== '\n' && raw[i] !== '\r') out += indent;
    map[i] = out.length;
    if (i < raw.length) out += raw[i];
  }
  const mappedStops = stops.map((st) => ({
    from: map[st.from] ?? out.length,
    to: map[st.to] ?? out.length,
  }));
  const final = finalRaw === null ? out.length : map[Math.max(0, Math.min(raw.length, finalRaw))] ?? out.length;
  return { text: out, stops: mappedStops, final };
}

export function renderSnippet(body: string, input: SnippetRenderInput = {}, indent = ''): RenderedSnippet {
  const vars = makeVars(input);
  const normalized = body.replace(/\r\n?/g, '\n');
  const stopsByNum = new Map<number, SnippetStop>();
  let raw = '';
  let finalRaw: number | null = null;
  let i = 0;
  while (i < normalized.length) {
    const ch = normalized[i];
    if (ch === '\\' && normalized[i + 1] === '$') { raw += '$'; i += 2; continue; }
    if (ch === '$' && normalized[i + 1] === '{') {
      const tok = readBraced(normalized, i);
      if (tok) {
        const colon = tok.content.indexOf(':');
        const head = (colon >= 0 ? tok.content.slice(0, colon) : tok.content).trim();
        const def = colon >= 0 ? tok.content.slice(colon + 1) : '';
        if (/^\d+$/.test(head)) {
          const num = Number(head);
          if (num === 0) {
            if (finalRaw === null) finalRaw = raw.length;
            if (def) raw += expandNamedVars(def, vars);
          } else {
            const from = raw.length;
            if (def) raw += expandNamedVars(def, vars);
            const to = raw.length;
            if (!stopsByNum.has(num)) stopsByNum.set(num, { from, to });
          }
          i = tok.end;
          continue;
        }
        if (head === 'cursor') {
          if (finalRaw === null) finalRaw = raw.length;
          i = tok.end;
          continue;
        }
        if (Object.prototype.hasOwnProperty.call(vars, head)) {
          raw += vars[head];
          i = tok.end;
          continue;
        }
        raw += normalized.slice(i, tok.end);
        i = tok.end;
        continue;
      }
    }
    raw += ch;
    i++;
  }
  const stops = [...stopsByNum.entries()].sort((a, b) => a[0] - b[0]).map(([, st]) => st);
  return applyIndent(raw, stops, finalRaw, indent);
}

export function findSnippetTrigger(snippets: SnippetDef[], langId: string, before: string): { snippet: SnippetDef; prefix: string } | null {
  let best: SnippetDef | null = null;
  for (const s of snippets) {
    const prefix = s.prefix;
    if (!prefix || !snippetApplies(s, langId) || !before.endsWith(prefix)) continue;
    const start = before.length - prefix.length;
    if (start > 0) {
      const prev = before[start - 1];
      const first = prefix[0];
      if (/[A-Za-z0-9_]/.test(first) && /[A-Za-z0-9_]/.test(prev)) continue;
    }
    if (!best || prefix.length > best.prefix.length) best = s;
  }
  return best ? { snippet: best, prefix: best.prefix } : null;
}
