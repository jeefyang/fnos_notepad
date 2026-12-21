import type {
  ApiErrorShape, DirCompareResult, DraftItem, Entry, IconPackStoredMeta, ReadRangeResult, ReadTextResult, ReplaceResult, Settings,
  StatInfo, StateInfo, Sysinfo, TailResult, TodoScanResult, TrashItem, VersionItem, WriteResult, Eol,
} from './types';

declare global {
  interface Window {
    __BASE__?: string;
  }
}

export function basePath(): string {
  const raw = typeof window.__BASE__ === 'string' ? window.__BASE__ : '';
  return raw.replace(/\/+$/, '');
}

export function apiUrl(path: string): string {
  return `${basePath()}${path}`;
}

export class ApiError extends Error {
  status: number;
  code: string;
  detail?: unknown;
  current?: { mtimeMs: number; size: number };
  body?: ApiErrorShape;
  constructor(status: number, code: string, message: string, detail?: unknown, body?: ApiErrorShape) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.detail = detail;
    this.body = body;
    this.current = body?.current;
  }
}

async function parseError(res: Response): Promise<ApiError> {
  let text = '';
  try { text = await res.text(); } catch { /* ignore */ }
  try {
    const j = JSON.parse(text);
    const e = j?.error;
    if (e) return new ApiError(res.status, e.code || 'error', e.message || res.statusText, e.detail, j);
  } catch { /* not json */ }
  return new ApiError(res.status, 'http_' + res.status, text.slice(0, 300) || `HTTP ${res.status} ${res.statusText}`);
}

export interface RequestOptions {
  method?: string;
  query?: Record<string, string | number | boolean | undefined | null>;
  body?: unknown;
  rawBody?: BodyInit;
  headers?: Record<string, string>;
  signal?: AbortSignal;
  timeoutMs?: number;
  keepalive?: boolean;
}

export function buildQuery(q?: Record<string, string | number | boolean | undefined | null>): string {
  if (!q) return '';
  const parts: string[] = [];
  for (const [k, v] of Object.entries(q)) {
    if (v === undefined || v === null) continue;
    parts.push(`${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`);
  }
  return parts.length ? '?' + parts.join('&') : '';
}

async function rawRequest(path: string, opts: RequestOptions = {}): Promise<Response> {
  const url = apiUrl(path) + buildQuery(opts.query);
  const headers: Record<string, string> = { Accept: 'application/json', ...(opts.headers || {}) };
  let body: BodyInit | undefined;
  if (opts.rawBody !== undefined) body = opts.rawBody;
  else if (opts.body !== undefined) {
    headers['Content-Type'] = 'application/json';
    body = JSON.stringify(opts.body);
  }
  let timer: number | undefined;
  let ctrl: AbortController | undefined;
  let signal = opts.signal;
  if (opts.timeoutMs) {
    ctrl = new AbortController();
    timer = window.setTimeout(() => ctrl!.abort(), opts.timeoutMs);
    if (signal) {
      if (signal.aborted) ctrl.abort();
      else signal.addEventListener('abort', () => ctrl!.abort(), { once: true });
    }
    signal = ctrl.signal;
  }
  try {
    const res = await fetch(url, { method: opts.method || (body !== undefined ? 'POST' : 'GET'), headers, body, signal, cache: 'no-store', keepalive: opts.keepalive });
    if (!res.ok) throw await parseError(res);
    return res;
  } catch (e) {
    if (e instanceof ApiError) throw e;
    if ((e as Error)?.name === 'AbortError') throw new ApiError(0, 'aborted', '请求已取消或被中止');
    throw new ApiError(0, 'network', '无法连接到肥牛文本后端服务');
  } finally {
    if (timer) window.clearTimeout(timer);
  }
}

export async function requestJson<T>(path: string, opts: RequestOptions = {}): Promise<T> {
  const res = await rawRequest(path, opts);
  return (await res.json()) as T;
}

export const api = {
  health: (signal?: AbortSignal) => requestJson<import('./types').Health>('/api/health', { timeoutMs: 5000, signal }),
  sysinfo: (signal?: AbortSignal) => requestJson<Sysinfo>('/api/sysinfo', { timeoutMs: 8000, signal }),

  roots: () => requestJson<{ roots: { name: string; path: string }[]; defaultRoot: string; home?: string }>('/api/fs/roots'),

  list: (path: string, showHidden = false, signal?: AbortSignal) =>
    requestJson<{ entries: Entry[] }>('/api/fs/list', { query: { path, showHidden: showHidden ? 1 : undefined }, signal, timeoutMs: 20000 }),

  stat: (path: string) => requestJson<StatInfo>('/api/fs/stat', { query: { path } }),

  statBatch: (paths: string[]) => requestJson<{ items: StatInfo[] }>('/api/fs/stat-batch', { body: { paths } }),

  find: (path: string, q: string, limit = 50, signal?: AbortSignal) =>
    requestJson<{ root: string; items: { name: string; path: string; isDir: boolean; image: boolean; ext: string }[]; truncated: boolean }>('/api/fs/find', { query: { path, q, limit }, signal, timeoutMs: 5000 }),

  mkdir: (path: string, name?: string) => requestJson<{ path: string; kind: string }>('/api/fs/mkdir', { body: { path, name } }),

  createFile: (path: string, name: string, content?: string) =>
    requestJson<{ path: string; kind: string }>('/api/fs/create', { body: { path, name, content } }),

  rename: (path: string, newName: string) => requestJson<{ path: string; oldPath?: string; kind: string }>('/api/fs/rename', { body: { path, new_name: newName } }),

  deletePath: (path: string, permanent = false) =>
    requestJson<{ path: string; permanent: boolean; trash?: TrashItem }>('/api/fs/delete', { body: { path, permanent } }),

  move: (src: string, destDir: string, opts: { destName?: string; overwrite?: boolean; autoRename?: boolean } = {}) =>
    requestJson<{ src: string; path: string; copied: boolean; kind: string }>('/api/fs/move', { body: { src, dest_dir: destDir, dest_name: opts.destName, overwrite: opts.overwrite, auto_rename: opts.autoRename } }),

  copy: (src: string, destDir: string, opts: { destName?: string; overwrite?: boolean; autoRename?: boolean } = {}) =>
    requestJson<{ src: string; path: string; copied: boolean; kind: string }>('/api/fs/copy', { body: { src, dest_dir: destDir, dest_name: opts.destName, overwrite: opts.overwrite, auto_rename: opts.autoRename } }),

  upload: (dir: string, name: string, data: Blob | ArrayBuffer | Uint8Array, opts: { overwrite?: boolean; autoRename?: boolean; signal?: AbortSignal; onProgress?: (loaded: number, total: number) => void } = {}) => {
    // XHR for progress support
    return new Promise<{ path: string; name: string; size: number; mtimeMs: number }>((resolve, reject) => {
      try {
        const xhr = new XMLHttpRequest();
        const q = buildQuery({ path: dir, name, overwrite: opts.overwrite ? 1 : undefined, auto_rename: opts.autoRename === false ? 0 : 1 });
        xhr.open('POST', apiUrl('/api/fs/upload') + q);
        xhr.setRequestHeader('Content-Type', 'application/octet-stream');
        xhr.responseType = 'text';
        if (opts.onProgress) xhr.upload.onprogress = (ev) => { if (ev.lengthComputable) opts.onProgress!(ev.loaded, ev.total); };
        if (opts.signal) {
          if (opts.signal.aborted) { reject(new ApiError(0, 'aborted', '上传已取消')); return; }
          opts.signal.addEventListener('abort', () => xhr.abort(), { once: true });
        }
        xhr.onload = () => {
          let json: any = null;
          try { json = JSON.parse(xhr.responseText); } catch { /* ignore */ }
          if (xhr.status >= 200 && xhr.status < 300 && json) resolve(json);
          else {
            const e = json?.error;
            reject(new ApiError(xhr.status, e?.code || 'upload_failed', e?.message || `上传失败（HTTP ${xhr.status}）`, e?.detail, json));
          }
        };
        xhr.onerror = () => reject(new ApiError(0, 'network', '上传失败：网络错误'));
        xhr.onabort = () => reject(new ApiError(0, 'aborted', '上传已取消'));
        xhr.send(data as XMLHttpRequestBodyInit);
      } catch (e) {
        reject(e);
      }
    });
  },

  watch: (path: string, since = 0) => requestJson<{ path: string; mtimeMs: number; count: number; changed: boolean }>('/api/fs/watch', { query: { path, since }, timeoutMs: 4000 }),
  downloadUrl: (path: string) => apiUrl('/api/fs/download') + buildQuery({ path }),
  compareDirs: (left: string, right: string, max?: number) =>
    requestJson<DirCompareResult>('/api/fs/compare', { query: { left, right, max }, timeoutMs: 120000 }),
  todos: (path: string, keywords?: string, max?: number, signal?: AbortSignal) =>
    requestJson<TodoScanResult>('/api/todos', { query: { path, keywords, max }, signal, timeoutMs: 120000 }),

  // imported file icon theme packs
  iconPacks: () => requestJson<{ packs: IconPackStoredMeta[] }>('/api/iconpacks'),
  iconPackGet: (id: string) => requestJson<{ id: string; name: string; createdAt: number; pack: unknown }>(`/api/iconpacks/${encodeURIComponent(id)}`, { timeoutMs: 30000 }),
  iconPackPut: (id: string, body: unknown) =>
    requestJson<{ ok: boolean; id: string; size: number }>(`/api/iconpacks/${encodeURIComponent(id)}`, { method: 'POST', body, timeoutMs: 60000 }),
  iconPackDelete: (id: string) => requestJson<{ ok: boolean }>(`/api/iconpacks/${encodeURIComponent(id)}`, { method: 'DELETE' }),

  // files
  read: (path: string, encoding?: string, signal?: AbortSignal) =>
    requestJson<ReadTextResult>('/api/file/read', { query: { path, encoding }, signal, timeoutMs: 60000 }),
  readRange: (path: string, offset = 0, length = 1024 * 1024, encoding?: string, signal?: AbortSignal, opts?: { line?: number; before?: number }) =>
    requestJson<ReadRangeResult>('/api/file/read-range', { query: { path, offset, length, encoding, line: opts?.line, before: opts?.before }, signal, timeoutMs: 45000 }),
  giantSearchUrl: (p: { path: string; q: string; regex?: boolean; caseSensitive?: boolean; wholeWord?: boolean; encoding?: string; max?: number }) =>
    apiUrl('/api/file/search-range') + buildQuery({
      path: p.path, q: p.q, regex: p.regex ? 'true' : 'false', case: p.caseSensitive ? 'true' : 'false',
      wholeWord: p.wholeWord ? 'true' : 'false', encoding: p.encoding, max: p.max,
    }),
  tail: (path: string, offset: number, sinceSize?: number, encoding?: string, signal?: AbortSignal) =>
    requestJson<TailResult>('/api/file/tail', { query: { path, offset, since_size: sinceSize, encoding }, signal, timeoutMs: 10000 }),
  rawUrl: (path: string, download = false, v?: number) => apiUrl('/api/file/raw') + buildQuery({ path, download: download ? 1 : undefined, v }),
  write: (body: {
    path: string; text: string; encoding?: string; bom?: boolean; eol?: Eol;
    expectedMtimeMs?: number; createIfMissing?: boolean; force?: boolean;
    historyKeep?: number; historyMaxBytes?: number;
  }) => requestJson<WriteResult>('/api/file/write', { method: 'PUT', body, timeoutMs: 60000 }),

  // versions
  versions: (path: string) => requestJson<{ versions: VersionItem[] }>('/api/versions', { query: { path } }),
  versionGet: (path: string, id: string) =>
    requestJson<{ id: string; path: string; name: string; size: number; encoding: string; eol: Eol; text: string; binary: boolean }>('/api/versions/get', { query: { path, id }, timeoutMs: 30000 }),
  versionRestore: (path: string, id: string) =>
    requestJson<{ path: string; size: number; mtimeMs: number }>('/api/versions/restore', { body: { path, id } }),
  versionSnapshot: (path: string, text: string) => requestJson<{ id: string }>('/api/versions/snapshot', { body: { path, text } }),

  // trash
  trashList: () => requestJson<{ items: TrashItem[] }>('/api/trash'),
  trashRestore: (id: string, overwrite = false, autoRename = false) =>
    requestJson<{ path: string }>('/api/trash/restore', { body: { id, overwrite, auto_rename: autoRename } }),
  trashDelete: (id: string) => requestJson<{ ok: boolean }>('/api/trash/delete', { body: { id } }),
  trashEmpty: () => requestJson<{ ok: boolean; removed?: number }>('/api/trash/empty', { body: {} }),

  // settings / session / drafts
  getSettings: () => requestJson<Partial<Settings>>('/api/settings'),
  putSettings: (s: Settings) => requestJson<{ ok: boolean; size: number }>('/api/settings', { method: 'PUT', body: s, keepalive: true }),
  getSession: () => requestJson<Record<string, unknown>>('/api/session'),
  putSession: (s: unknown) => requestJson<{ ok: boolean; size: number }>('/api/session', { method: 'PUT', body: s, keepalive: true }),
  listDrafts: () => requestJson<{ drafts: DraftItem[] }>('/api/drafts'),
  putDraft: (d: { path: string; text: string; savedAt: number; baseMtimeMs?: number; encoding?: string; eol?: Eol; bom?: boolean }) =>
    requestJson<{ id: string; ok: boolean }>('/api/drafts', { method: 'POST', body: d, keepalive: true }),
  getDraft: (id: string) => requestJson<{ path: string; text: string; savedAt: number; baseMtimeMs?: number; encoding?: string; eol?: Eol; bom?: boolean }>(`/api/drafts/${encodeURIComponent(id)}`),
  deleteDraft: (id: string) => requestJson<{ ok: boolean }>(`/api/drafts/${encodeURIComponent(id)}`, { method: 'DELETE', keepalive: true }),
  clearDrafts: () => requestJson<{ ok: boolean }>('/api/drafts', { method: 'DELETE' }),
  stateInfo: () => requestJson<StateInfo>('/api/state/info'),

  // search
  searchUrl: (params: SearchParams) => apiUrl('/api/search') + buildQuery(searchParamsToQuery(params)),
  replace: (body: ReplaceBody | { files: ReplaceBody[] }) => requestJson<ReplaceResult>('/api/search/replace', { body, timeoutMs: 120000 }),
};

export interface SearchParams {
  path: string;
  q: string;
  regex?: boolean;
  caseSensitive?: boolean;
  wholeWord?: boolean;
  include?: string;
  exclude?: string;
  max?: number;
  useIgnoreFiles?: boolean;
  maxFileBytes?: number;
}

export function searchParamsToQuery(p: SearchParams): Record<string, string | number | undefined> {
  return {
    path: p.path,
    q: p.q,
    regex: p.regex ? 'true' : 'false',
    case: p.caseSensitive ? 'true' : 'false',
    wholeWord: p.wholeWord ? 'true' : 'false',
    include: p.include || undefined,
    exclude: p.exclude || undefined,
    max: p.max,
    useIgnoreFiles: p.useIgnoreFiles === false ? 'false' : 'true',
    maxFileBytes: p.maxFileBytes,
  };
}

export interface ReplaceBody {
  path?: string;
  q: string;
  replacement: string;
  regex?: boolean;
  case?: boolean;
  wholeWord?: boolean;
  preserveCase?: boolean;
  include?: string;
  exclude?: string;
  useIgnoreFiles?: boolean;
  skipPaths?: string[];
  max?: number;
  dryRun?: boolean;
}

export function errorMessage(e: unknown): string {
  if (e instanceof ApiError) return e.message;
  if (e instanceof Error) return e.message;
  return String(e);
}
