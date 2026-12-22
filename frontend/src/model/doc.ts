// TipTap-like document model (per open file), shared across editor groups.
import type { Eol, TabSession } from '../types';

export interface GiantSearchHit {
  line: number; column: number; endColumn: number; lineText: string; matchText: string;
}
export interface GiantSearchOpts {
  query: string; regex: boolean; caseSensitive: boolean; wholeWord: boolean;
}
export interface GiantSearchState extends GiantSearchOpts {
  running: boolean; done: boolean; stopped?: boolean;
  hits: GiantSearchHit[]; total: number;
  scanned: number; size: number;
  truncated: boolean; error: string | null; elapsedMs?: number;
  abort?: AbortController | null;
}
export type LogLevelFilter = 'all' | 'error' | 'warn' | 'info' | 'debug' | 'other';
export interface GiantPageState {
  offset: number; end: number; firstLine: number; lastLine: number; totalLines: number;
  eof: boolean; truncatedLine: boolean; partialStart: boolean;
  loading: boolean; error: string | null;
  targetLine: number | null; targetColumn: number | null; targetMatchLen: number | null;
  activeHitLine: number | null;
  searchOpen: boolean; searchOpts: GiantSearchOpts; search: GiantSearchState | null;
}

export interface DocModel {
  key: string;               // group-prefixed unique key for this open document
  path: string | null;       // absolute path; null for untitled
  name: string;
  text: string;              // current in-memory text (normalized \n)
  savedText: string;         // text at last save/load
  dirty: boolean;
  mtimeMs: number;           // disk mtime last known
  size: number;              // disk size (for non-texts or as loaded)
  encoding: string;
  encodingName: string;
  encodingManual: boolean;   // user explicitly picked encoding
  bom: boolean;
  bomManual: boolean;
  eol: Eol;
  eolManual: boolean;
  originalEol: Eol;
  readonly: boolean;
  binary: boolean;
  image: boolean;
  pdf: boolean;
  mime: string;
  missing: boolean;          // file deleted on disk
  loading: boolean;
  error: string | null;
  external: boolean;         // opened via ?path= external entry
  pinned: boolean;
  preview: boolean;          // preview tab (italic)
  untitled: boolean;
  languageOverride: string | null;
  tabSize: number;
  insertSpaces: boolean;
  indentManual: boolean;
  wrapOverride: 'on' | 'off' | null;
  largeMode: 'normal' | 'large' | 'huge' | 'giant';
  replacementCount: number;
  truncated: boolean;        // partial load (giant file window)
  loadedBytes: number;       // bytes in the current giant window
  totalBytes: number;
  giant?: GiantPageState | null;
  tailMode: boolean;         // log follow
  tailOffset: number;
  logFilter?: { query: string; level: LogLevelFilter };
  logBarHidden?: boolean;
  loadedOnce?: boolean;
  recoveredDraft?: boolean;
  warnedExternalResolved?: number;
  externalConflict?: { mtimeMs: number; size: number; toastId?: number } | null;
  diff?: { left?: string; right?: string; title?: string };
  // editor state per group is stored in groupViews
  createdAt: number;
}

let keySeq = 0;
export function newDocKey(): string {
  return 'doc' + (++keySeq) + '_' + Date.now().toString(36);
}

/** Whether the document can show the side-by-side preview pane (Markdown, CSV, JSON/YAML tree). */
export function canPreviewDocument(
  doc: Pick<DocModel, 'binary' | 'image' | 'missing' | 'largeMode'> | null | undefined,
  lang: { id?: string; format?: string } | null | undefined,
): boolean {
  if (!doc || doc.binary || doc.image || doc.missing || doc.largeMode !== 'normal') return false;
  return lang?.id === 'markdown' || lang?.id === 'csv' || lang?.id === 'tsv' || lang?.format === 'json' || lang?.format === 'yaml';
}

export function createEmptyDoc(untitledName: string, settings: { filesEncoding: string; filesEol: string; tabSize: number }): DocModel {
  return {
    key: newDocKey(), path: null, name: untitledName, text: '', savedText: '', dirty: false, mtimeMs: 0, size: 0,
    encoding: settings.filesEncoding === 'utf8' ? 'utf-8' : settings.filesEncoding, encodingName: 'UTF-8', encodingManual: false,
    bom: false, bomManual: false, eol: settings.filesEol === 'crlf' ? 'crlf' : 'lf', eolManual: false, originalEol: 'lf',
    readonly: false, binary: false, image: false, pdf: false, mime: 'text/plain', missing: false, loading: false, error: null,
    external: false, pinned: false, preview: false, untitled: true, languageOverride: null,
    tabSize: settings.tabSize, insertSpaces: true, indentManual: false, wrapOverride: null, largeMode: 'normal',
    replacementCount: 0, truncated: false, loadedBytes: 0, totalBytes: 0, tailMode: false, tailOffset: 0, createdAt: Date.now(),
    giant: null,
  };
}

export function detectIndentation(text: string, defaultTabSize: number): { tabSize: number; insertSpaces: boolean } {
  const lines = text.split('\n', 200);
  let tabLines = 0, spaceLines = 0;
  const widths: Record<number, number> = {};
  for (const line of lines) {
    if (/^\t+\S/.test(line)) tabLines++;
    else {
      const m = /^( +)\S/.exec(line);
      if (m) {
        spaceLines++;
        const w = m[1].length;
        widths[w] = (widths[w] || 0) + 1;
      }
    }
  }
  if (tabLines > spaceLines && tabLines > 0) return { tabSize: defaultTabSize, insertSpaces: false };
  let best = 0, bestCount = 0;
  for (const [w, c] of Object.entries(widths)) {
    const n = Number(w);
    if (n >= 2 && n <= 8 && c > bestCount) { best = n; bestCount = c; }
  }
  // also check common 2/4 when only multiples appear
  if (!best && spaceLines > 0) {
    let gcd = 0;
    for (const w of Object.keys(widths).map(Number)) gcd = gcd ? gcdFn(gcd, w) : w;
    if (gcd >= 2 && gcd <= 8) best = gcd;
  }
  return { tabSize: best || defaultTabSize, insertSpaces: true };
}

function gcdFn(a: number, b: number): number { return b === 0 ? a : gcdFn(b, a % b); }

export function docToTabSession(d: DocModel, extra: Partial<TabSession> = {}): TabSession {
  return {
    path: d.path || '',
    encoding: d.encoding, bom: d.bom, eol: d.eol, encodingManual: d.encodingManual, eolManual: d.eolManual,
    languageOverride: d.languageOverride, pinned: d.pinned, external: d.external, preview: false,
    wordWrap: d.wrapOverride, untitled: d.untitled, untitledName: d.untitled ? d.name : undefined,
    ...extra,
  };
}
