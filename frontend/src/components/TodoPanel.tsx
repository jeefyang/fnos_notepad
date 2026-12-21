import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import type { AppApi } from '../state';
import type { TodoItem, TodoScanResult } from '../types';
import { api, errorMessage } from '../api';
import { FileIcon, Icon } from '../icons';
import { basename, relativePath } from '../util';

const DEFAULT_KW = 'TODO,FIXME,HACK,XXX,BUG';
const MAX_ROWS = 1200;

function escapeRe(s: string) { return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }

function localScan(path: string, name: string, text: string, keywords: string): TodoScanResult {
  const t0 = performance.now();
  const parts: string[] = [];
  for (const raw of keywords.split(',').map((s) => s.trim()).filter(Boolean).slice(0, 24)) {
    const esc = escapeRe(raw);
    parts.push(/^[A-Za-z0-9_]+$/.test(raw) ? `\\b${esc}\\b` : esc);
  }
  const items: TodoItem[] = [];
  let truncated = false;
  if (parts.length) {
    const re = new RegExp(parts.join('|'), 'gi');
    const lines = text.split('\n');
    for (let i = 0; i < lines.length; i++) {
      if (items.length >= 5000) { truncated = true; break; }
      re.lastIndex = 0;
      const m = re.exec(lines[i]);
      if (!m) continue;
      const col = [...lines[i].slice(0, m.index)].length + 1;
      items.push({
        path, name, line: i + 1, column: col,
        kind: m[0].toUpperCase(),
        text: lines[i].trim().slice(0, 300),
      });
    }
  }
  return { root: path, items, total: items.length, truncated, scannedFiles: 1, elapsedMs: Math.round(performance.now() - t0) };
}

export function TodoPanel({ app }: { app: AppApi }) {
  const S = app.S;
  const g = app.activeGroup();
  const tab = g?.tabs[g.activeTab];
  const doc = tab && !tab.diff ? S.docs.get(app.docKeyOfTab(tab)) : undefined;
  const textDoc = !!doc && !doc.binary && !doc.image && !doc.missing;
  const root = S.treeRoot || S.root || '';
  const [scope, setScope] = useState<'file' | 'root'>(textDoc ? 'file' : 'root');
  const [kw, setKw] = useState(DEFAULT_KW);
  const [debouncedKw, setDebouncedKw] = useState(DEFAULT_KW);
  const [res, setRes] = useState<TodoScanResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const [tick, setTick] = useState(0);
  const abortRef = useRef<AbortController | null>(null);
  const scanId = useRef(0);

  useEffect(() => {
    const t = window.setTimeout(() => setDebouncedKw(kw), 350);
    return () => window.clearTimeout(t);
  }, [kw]);

  // keep scope valid when the active editor is not a text doc
  useEffect(() => {
    if (!textDoc && scope === 'file') setScope('root');
  }, [textDoc]);

  const rootPath = scope === 'root' ? root : '';
  const docKey = doc?.key || '';
  const docText = textDoc ? doc!.text : '';

  useEffect(() => {
    if (scope !== 'file') return;
    const id = ++scanId.current;
    const keywords = debouncedKw.trim();
    if (!keywords) { setRes(null); setErr('请输入至少一个关键词'); setLoading(false); return; }
    if (!doc || !textDoc) { setRes(null); setErr(null); setLoading(false); return; }
    setLoading(true); setErr(null);
    const r = localScan(doc.path || doc.name, doc.name, doc.text, keywords);
    if (id === scanId.current) { setRes(r); setLoading(false); setCollapsed(new Set()); }
  }, [scope, docKey, docText, textDoc, debouncedKw]);

  useEffect(() => {
    if (scope !== 'root') return;
    if (abortRef.current) { abortRef.current.abort(); abortRef.current = null; }
    const id = ++scanId.current;
    const keywords = debouncedKw.trim();
    if (!keywords) { setRes(null); setErr('请输入至少一个关键词'); setLoading(false); return; }
    if (!rootPath) { setRes(null); setErr('请先打开一个文件夹作为工作区'); setLoading(false); return; }
    const ac = new AbortController();
    abortRef.current = ac;
    setLoading(true); setErr(null);
    api.todos(rootPath, keywords, undefined, ac.signal)
      .then((r) => { if (id !== scanId.current) return; setRes(r); setCollapsed(new Set()); setLoading(false); })
      .catch((e) => {
        if (id !== scanId.current) return;
        if ((e as any)?.name === 'AbortError') return;
        setErr(errorMessage(e)); setRes(null); setLoading(false);
      });
    return () => { ac.abort(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scope, rootPath, debouncedKw, tick]);

  const groups = useMemo(() => {
    const map = new Map<string, TodoItem[]>();
    for (const it of res?.items || []) {
      const arr = map.get(it.path);
      if (arr) arr.push(it); else map.set(it.path, [it]);
    }
    return [...map.entries()];
  }, [res]);

  const kindCounts = useMemo(() => {
    const m = new Map<string, number>();
    for (const it of res?.items || []) m.set(it.kind, (m.get(it.kind) || 0) + 1);
    return m;
  }, [res]);

  const jump = (it: TodoItem) => {
    void app.revealLocation(it.path, it.line, it.column, it.kind.length);
    if (S.width < 1024 && S.sidebarOpen) { S.sidebarOpen = false; app.scheduleSessionSave(); app.force(); }
  };

  let empty: string | null = null;
  if (!loading && !err && res && res.items.length === 0) {
    empty = scope === 'file' ? '当前文件中没有找到匹配的标记' : '工作区中没有找到匹配的标记';
  }

  return (
    <>
      <div class="vf-head">
        <span class="vf-title">TODO / FIXME</span>
        <div class="vf-head-acts">
          <button class="ibtn" title="重新扫描" disabled={loading} onClick={() => setTick((v) => v + 1)}><Icon name="refresh" size={14} /></button>
          <button class="ibtn side-collapse" title="收起侧栏 (Ctrl+B)" onClick={() => app.toggleSidebar()}><Icon name="sidebar" size={15} /></button>
        </div>
      </div>
      <div class="todo-controls">
        <div class="todo-seg" role="tablist">
          <button class={scope === 'file' ? 'on' : ''} disabled={!textDoc} title={textDoc ? '扫描当前编辑器中的文本（含未保存修改）' : '当前没有可扫描的文本文件'} onClick={() => setScope('file')}>当前文件</button>
          <button class={scope === 'root' ? 'on' : ''} title={root ? `扫描工作区：${root}` : '尚未打开文件夹'} onClick={() => setScope('root')}>工作区</button>
        </div>
        <div class="vf-tree-filter todo-filter">
          <span class="sr-ic"><Icon name="search" size={13} /></span>
          <input class="vf-tree-filter-input" placeholder="关键词，用逗号分隔" spellcheck={false} value={kw}
            title="匹配的关键词列表，例如 TODO,FIXME,HACK" onInput={(e) => setKw((e.target as HTMLInputElement).value)} />
        </div>
        <div class="todo-meta">
          {loading ? <span class="muted"><span class="spinner sm" /> 正在扫描…</span> : res ? (
            <>
              <span>{res.total} 处{res.truncated ? '（已截断）' : ''}</span>
              {kindCounts.size > 0 && <span class="todo-kind-chips">{[...kindCounts.entries()].slice(0, 6).map(([k, n]) => <b key={k}>{k} {n}</b>)}</span>}
            </>
          ) : <span class="muted">{scope === 'root' ? '扫描工作区文本文件' : '扫描当前文件'}</span>}
          {scope === 'root' && res && !loading && <span class="muted todo-scanned">{res.scannedFiles} 个文件 · {res.elapsedMs} ms</span>}
        </div>
      </div>
      <div class="todo-list">
        {err && <div class="tree-empty err"><Icon name="warn" size={14} /> {err}</div>}
        {!loading && !err && !res && <div class="tree-empty">输入关键词后自动扫描<br /><span class="muted">支持 TODO、FIXME、HACK、XXX、BUG 等任意标记</span></div>}
        {empty && <div class="tree-empty"><Icon name="check" size={14} /> {empty}</div>}
        {!loading && !err && groups.map(([path, items]) => {
          const isCol = collapsed.has(path);
          const showHeader = scope === 'root' || groups.length > 1;
          return (
            <div key={path} class="todo-group">
              {showHeader && (
                <button class="todo-file" title={path} onClick={() => setCollapsed((prev) => { const n = new Set(prev); if (n.has(path)) n.delete(path); else n.add(path); return n; })}>
                  <Icon name={isCol ? 'chevronR' : 'chevronD'} size={11} />
                  {scope === 'root' && <FileIcon name={basename(path)} path={path} size={14} />}
                  <span class="todo-fname">{basename(path)}</span>
                  {scope === 'root' && <span class="todo-fdir">{relativePath(path, root) || path}</span>}
                  <span class="todo-fcount">{items.length}</span>
                </button>
              )}
              {!isCol && items.slice(0, MAX_ROWS).map((it, i) => (
                <button key={`${it.line}:${it.column}:${i}`} class={`todo-row k-${it.kind.toLowerCase()}`} title={`${it.path}:${it.line}:${it.column}\n${it.text}`} onClick={() => jump(it)}>
                  <span class={`todo-badge kb-${it.kind.toLowerCase()}`}>{it.kind}</span>
                  <span class="todo-text">{it.text}</span>
                  <span class="todo-line">:{it.line}</span>
                </button>
              ))}
            </div>
          );
        })}
        {groups.reduce((n, [, a]) => n + a.length, 0) > MAX_ROWS && <div class="ol-more muted">结果较多，仅显示部分条目</div>}
      </div>
      <div class="sr-foot">点击条目跳到对应行 · 工作区扫描跳过 node_modules / .git 与二进制文件 · Ctrl+Shift+Y</div>
    </>
  );
}
