import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import type { AppApi } from '../state';
import { api } from '../api';
import type { Entry } from '../types';
import { COMMANDS, prettyKey } from '../keys';
import { FileIcon, Icon } from '../icons';
import { snippetApplies, snippetScopeLabel } from '../snippets';
import { basename, dirname, naturalCompare, relativePath } from '../util';

function fuzzyScore(q: string, text: string): number {
  if (!q) return 1;
  const t = text.toLowerCase();
  if (t.includes(q)) return 100 - t.indexOf(q) * 0.01 + (t.startsWith(q) ? 50 : 0);
  let ti = 0; let score = 0; let streak = 0;
  for (let qi = 0; qi < q.length; qi++) {
    const ch = q[qi];
    let found = -1;
    for (let i = ti; i < t.length; i++) if (t[i] === ch) { found = i; break; }
    if (found < 0) return -1;
    if (found === ti) { streak++; score += 8 + streak * 2; }
    else { streak = 0; score += Math.max(1, 4 - (found - ti) * 0.1); }
    ti = found + 1;
  }
  return score;
}

interface FileItem { path: string; name: string; kind: 'file' | 'dir' | 'image'; rel: string; }
interface CmdPaletteItem { kind: 'cmd'; id: string; title: string; category: string; keys: string[]; }
interface SnippetPaletteItem { kind: 'snippet'; id: string; title: string; category: string; keys: string[]; description?: string; prefix: string; scopeLabel: string; }

export function Palette({ app, onOpenFile }: { app: AppApi; onOpenFile: (path: string, opts?: { preview?: boolean; split?: boolean }) => void }) {
  const S = app.S;
  const mode = S.paletteMode;
  const [q, setQ] = useState('');
  const [idx, setIdx] = useState(0);
  const [files, setFiles] = useState<FileItem[]>([]);
  const [scanning, setScanning] = useState(false);
  const [scanned, setScanned] = useState(0);
  const [showAllCommands, setShowAllCommands] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const scanAbort = useRef<{ stop: boolean } | null>(null);
  const [recentTick, setRecentTick] = useState(0);
  const activeSnippetLang = (() => {
    const d = app.activeDoc();
    return d ? app.langForDoc(d, (d.text.split('\n', 1)[0] || '')).id : 'plaintext';
  })();
  const applicableSnippets = useMemo(
    () => (S.settings.snippets || []).filter((s) => snippetApplies(s, activeSnippetLang)),
    [S.settings.snippets, activeSnippetLang],
  );

  useEffect(() => {
    inputRef.current?.focus();
    setQ(''); setIdx(0); setShowAllCommands(false);
    if (mode === 'files') {
      // seed list: open files + recent + immediate children of current explorer dir, then background crawl
      const stop = { stop: false }; scanAbort.current = stop;
      const seed: FileItem[] = [];
      const seen = new Set<string>();
      const add = (path: string, kind: FileItem['kind'], name?: string) => {
        if (seen.has(path)) return; seen.add(path);
        let rel = relativePath(path, S.treeRoot) || path;
        if (rel.length > 70) rel = '…/' + rel.slice(-68);
        seed.push({ path, name: name || basename(path), kind, rel });
      };
      for (const d of S.docs.values()) if (d.path && !d.binary) add(d.path, 'file', d.name);
      for (const p of S.settings.recent || []) add(p, 'file');
      // cached tree entries
      for (const [, list] of S.tree) for (const e of list) if (e.kind !== 'dir') add(e.path, e.kind, e.name);
      setFiles(seed); setScanning(true); setScanned(seed.length);
      // background crawl of the tree root (depth-limited, yields to keep UI responsive)
      const crawl = async () => {
        const skipDirs = new Set(['node_modules', '.git', '@eaDir', '#recycle', '.Trash', 'dist', 'target', '__pycache__', '.cache', 'venv', '.venv']);
        const queue: { dir: string; depth: number }[] = [{ dir: S.treeRoot, depth: 0 }];
        let count = 0; const batch: FileItem[] = [];
        const started = Date.now();
        while (queue.length && !stop.stop && Date.now() - started < 4000) {
          const { dir, depth } = queue.shift()!; void depth;
          let list: Entry[];
          const cached = S.tree.get(dir);
          if (cached) list = cached;
          else {
            try { const r = await api.list(dir, false); list = r.entries; } catch { continue; }
          }
          if (stop.stop) break;
          for (const e of list) {
            if (e.name.startsWith('.')) continue;
            if (e.kind === 'dir') { if (depth < 7 && !skipDirs.has(e.name)) queue.push({ dir: e.path, depth: depth + 1 }); }
            else if (e.kind === 'file' && !seen.has(e.path)) {
              seen.add(e.path);
              let rel = relativePath(e.path, S.treeRoot) || e.path;
              if (rel.length > 70) rel = '…/' + rel.slice(-68);
              batch.push({ path: e.path, name: e.name, kind: 'file', rel });
              count++;
            }
          }
          if (batch.length >= 150) {
            const chunk = batch.splice(0, batch.length);
            if (!stop.stop) { setFiles((prev) => [...prev, ...chunk]); setScanned((n) => n + chunk.length); }
            await new Promise((r) => window.setTimeout(r, 0));
          }
        }
        if (!stop.stop && batch.length) { const chunk = batch.splice(0, batch.length); setFiles((prev) => [...prev, ...chunk]); setScanned((n) => n + chunk.length); }
        if (!stop.stop) { setScanning(false); setRecentTick((t) => t + 1); }
      };
      void crawl();
      return () => { stop.stop = true; };
    }
    return undefined;
  }, [mode]);

  useEffect(() => { if (mode !== 'files') setFiles([]); }, [mode]);

  const results = useMemo(() => {
    const ql = q.trim().toLowerCase();
    if (mode === 'commands') {
      const keyHints = new Map<string, string[]>();
      // use current effective bindings from state's rebuilt keymap is private; use defaults + overrides
      const overrides = S.settings.keymap?.overrides || {};
      for (const c of COMMANDS) {
        const keys = overrides[c.id] !== undefined ? overrides[c.id] : (c.keys || []);
        keyHints.set(c.id, keys.map(prettyKey));
      }
      const prefMode = ql.startsWith('>');
      const query = prefMode ? ql.slice(1).trim() : ql;
      const scored = COMMANDS.map((c) => {
        const text = `${c.category}: ${c.title} ${(c.aliases || []).join(' ')} ${c.id}`;
        const sc = fuzzyScore(query, c.title) * 1.5 + fuzzyScore(query, `${c.category} ${c.title}`) + Math.max(0, fuzzyScore(query, c.id)) * 0.5;
        const sc2 = query ? fuzzyScore(query, text) : 1;
        return { c, score: query ? Math.max(sc, sc2) : 1 };
      }).filter((x) => x.score > 0);
      const cmdScored: { item: CmdPaletteItem; score: number }[] = scored.map(({ c, score }) => ({
        item: { kind: 'cmd', id: c.id, title: c.title, category: c.category, keys: keyHints.get(c.id) || [] }, score,
      }));
      const snipScored: { item: SnippetPaletteItem; score: number }[] = applicableSnippets.map((s): { item: SnippetPaletteItem; score: number } => {
        const scopeLabel = snippetScopeLabel(s.scope);
        const text = `代码片段: ${s.name} ${s.prefix} ${s.description || ''} ${scopeLabel}`;
        const sc = fuzzyScore(query, s.name) * 1.5 + fuzzyScore(query, `代码片段 ${s.name}`) + Math.max(0, fuzzyScore(query, s.prefix)) * 0.8;
        const sc2 = query ? fuzzyScore(query, text) : 1;
        return {
          item: {
            kind: 'snippet', id: s.id, title: `插入片段：${s.name}`, category: '代码片段',
            keys: s.prefix ? [s.prefix, 'Tab'] : [], description: s.description, prefix: s.prefix, scopeLabel,
          },
          score: query ? Math.max(sc, sc2) : 1,
        };
      }).filter((x) => x.score > 0);
      const combined = query ? [...cmdScored, ...snipScored].sort((a, b) => b.score - a.score) : [...cmdScored, ...snipScored];
      const items = (showAllCommands ? combined : combined.slice(0, 80)).map((x) => x.item);
      // dedupe recent commands first when empty query
      if (!query) {
        const recent = (S.settings as any).commandHistory as string[] | undefined;
        if (recent?.length) {
          const rec = recent.map((id) => items.find((it) => it.id === id)).filter(Boolean) as typeof items;
          const rest = items.filter((it) => !rec.includes(it));
          return [...rec, ...rest];
        }
      }
      return items;
    }
    if (mode === 'snippets') {
      const base: SnippetPaletteItem[] = applicableSnippets.map((s) => ({
        kind: 'snippet', id: s.id, title: s.name, category: '', keys: s.prefix ? [s.prefix, 'Tab'] : [],
        description: s.description, prefix: s.prefix, scopeLabel: snippetScopeLabel(s.scope),
      }));
      if (!ql) return base;
      return base.map((it) => {
        const text = `${it.title} ${it.prefix} ${it.description || ''} ${it.scopeLabel}`;
        const sc = Math.max(
          fuzzyScore(ql, it.title) * 1.5,
          fuzzyScore(ql, it.prefix) * 1.1,
          fuzzyScore(ql, it.description || '') * 0.8,
          fuzzyScore(ql, text) * 0.7,
        );
        return { it, sc };
      }).filter((x) => x.sc > 0).sort((a, b) => b.sc - a.sc).map((x) => x.it);
    }
    // files
    const lst = [...files];
    if (S.settings.recent?.length && !ql) {
      // keep seed order which already places open/recent first
    }
    if (!ql) return lst.slice(0, 200);
    const scored = lst.map((f) => {
      const scName = fuzzyScore(ql, f.name);
      const scPath = fuzzyScore(ql, f.rel);
      const sc = Math.max(scName * 1.3, scPath);
      return { f, sc };
    }).filter((x) => x.sc > 0).sort((a, b) => b.sc - a.sc || naturalCompare(a.f.name, b.f.name)).slice(0, 200).map((x) => x.f);
    return scored;
  }, [q, mode, files, showAllCommands, recentTick, S.settings.keymap, S.settings.recent, applicableSnippets]);

  useEffect(() => { setIdx(0); }, [q, mode]);
  useEffect(() => {
    const el = listRef.current?.querySelector<HTMLElement>('.pal-item.on');
    el?.scrollIntoView({ block: 'nearest' });
  }, [idx, results.length]);

  const close = () => { if (scanAbort.current) scanAbort.current.stop = true; app.closePalette(); };

  const runItem = (item: any, e?: KeyboardEvent | MouseEvent) => {
    const split = !!(e && (e as MouseEvent).ctrlKey);
    if (mode === 'commands') {
      app.closePalette();
      if (item.kind === 'snippet') { app.applySnippet(item.id); return; }
      // record command history
      const hist = [item.id, ...(((S.settings as any).commandHistory as string[]) || []).filter((x) => x !== item.id)].slice(0, 12);
      app.applySettings({ commandHistory: hist } as any, { persist: true });
      app.runCommand(item.id);
    } else if (mode === 'snippets') {
      app.closePalette();
      app.applySnippet(item.id);
    } else {
      app.closePalette();
      if (e && (e as MouseEvent).altKey) onOpenFile(item.path, { preview: false, split: true });
      else onOpenFile(item.path, { preview: false, split });
    }
  };

  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); setIdx((i) => Math.min(results.length - 1, i + 1)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setIdx((i) => Math.max(0, i - 1)); }
    else if (e.key === 'Enter') {
      e.preventDefault();
      const it = results[idx];
      if (it) runItem(it, e);
      else if (mode === 'files' && trimmedQ.startsWith('/')) {
        close();
        onOpenFile(trimmedQ.replace(/\/+$/, '') || '/', { preview: false, split: e.ctrlKey });
      }
    }
    else if (e.key === 'Escape') { e.preventDefault(); close(); }
    else if (e.key === 'Tab' && mode === 'commands') { e.preventDefault(); setQ((v) => (v.startsWith('>') ? v.slice(1) : '>' + v)); }
    else if (e.key === 'PageDown') { e.preventDefault(); setIdx((i) => Math.min(results.length - 1, i + 10)); }
    else if (e.key === 'PageUp') { e.preventDefault(); setIdx((i) => Math.max(0, i - 10)); }
  };

  const trimmedQ = q.trim();
  const fileHint = /[\\/]/.test(trimmedQ) && trimmedQ.startsWith('/') ? '输入的是绝对路径，按 Enter 直接打开' : '';

  return (
    <div class="palette-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) close(); }}>
      <div class="palette" role="dialog" aria-label={mode === 'commands' ? '命令面板' : mode === 'snippets' ? '插入代码片段' : '快速打开'}>
        <div class="palette-head">
          {mode === 'commands' ? <span class="palette-icon">{q.startsWith('>') ? '>' : ''}</span>
            : mode === 'snippets' ? <span class="palette-icon">{'{}'}</span>
              : <Icon name="search" size={15} cls="palette-ic" />}
          <input ref={inputRef} class="palette-input" spellcheck={false} autocomplete="off"
            placeholder={mode === 'commands' ? '输入命令名称（> 前缀可搜索全部）' : mode === 'snippets' ? '搜索代码片段（名称 / 触发词 / 描述）…' : '按文件名搜索（支持路径片段，如 notes/read）…'}
            value={q} onInput={(e) => setQ((e.target as HTMLInputElement).value)} onKeyDown={(e) => onKey(e as KeyboardEvent)} />
          {scanning && mode === 'files' && <span class="palette-scan" title="正在后台索引目录"><span class="spinner sm" /> {scanned}</span>}
          <kbd>Esc</kbd>
        </div>
        {fileHint && trimmedQ.startsWith('/') && (
          <button class="palette-direct" onClick={() => { app.closePalette(); onOpenFile(trimmedQ, { preview: false }); }}><Icon name="fileplus" size={14} /> 打开绝对路径：<code>{trimmedQ}</code></button>
        )}
        <div class="palette-list" ref={listRef} role="listbox">
          {results.length === 0 && (
            <div class="palette-empty">{mode === 'files' && scanning ? '正在搜索文件…' : trimmedQ.startsWith('/') && mode === 'files' ? '按 Enter 打开上面的绝对路径' : mode === 'snippets' && applicableSnippets.length === 0 ? '当前语言没有可用片段；可在「设置 → 代码片段」中添加' : '没有匹配项'}</div>
          )}
          {mode === 'snippets'
            ? (results as SnippetPaletteItem[]).map((it, i) => (
              <button key={it.id} class={`pal-item${i === idx ? ' on' : ''}`} role="option" aria-selected={i === idx} title={it.description || ''} onMouseEnter={() => setIdx(i)} onClick={(e) => runItem(it, e as MouseEvent)}>
                <span class="pal-cat">{it.scopeLabel}</span>
                <span class="pal-title">{highlightMatch(it.title, trimmedQ)}</span>
                {it.description && <span class="pal-desc">{it.description}</span>}
                <span class="pal-keys">{it.prefix ? <><kbd>{it.prefix}</kbd><kbd>Tab</kbd></> : <span class="pal-menu-only">仅菜单</span>}</span>
              </button>
            ))
            : mode === 'commands'
              ? (results as (CmdPaletteItem | SnippetPaletteItem)[]).map((it, i) => (
                <button key={it.id} class={`pal-item${i === idx ? ' on' : ''}`} role="option" aria-selected={i === idx} onMouseEnter={() => setIdx(i)} onClick={(e) => runItem(it, e as MouseEvent)}>
                  <span class="pal-cat">{it.category}</span>
                  <span class="pal-title">{highlightMatch(it.title, trimmedQ)}</span>
                  <span class="pal-keys">{it.keys.map((k: string) => <kbd key={k}>{k}</kbd>)}</span>
                </button>
              ))
              : (results as FileItem[]).map((f, i) => (
                <button key={f.path} class={`pal-item file${i === idx ? ' on' : ''}`} role="option" aria-selected={i === idx} onMouseEnter={() => setIdx(i)} onClick={(e) => runItem(f, e as MouseEvent)}>
                  <FileIcon name={f.name} path={f.path} size={15} kind={f.kind === 'dir' ? 'dir' : 'file'} />
                  <span class="pal-title">{highlightMatch(f.name, trimmedQ)}</span>
                  <span class="pal-path">{highlightPath(f.rel, trimmedQ)}</span>
                </button>
              ))}
          {mode === 'commands' && !showAllCommands && (results as any[]).length >= 80 && (
            <button class="pal-more" onClick={() => setShowAllCommands(true)}>显示剩余命令…</button>
          )}
        </div>
        <div class="palette-foot">
          {mode === 'commands'
            ? <><span><kbd>↑</kbd><kbd>↓</kbd> 选择</span><span><kbd>Enter</kbd> 执行</span><span><kbd>Esc</kbd> 关闭</span></>
            : mode === 'snippets'
              ? <><span><kbd>↑</kbd><kbd>↓</kbd> 选择</span><span><kbd>Enter</kbd> 插入</span><span><kbd>Esc</kbd> 关闭</span></>
              : <><span><kbd>↑</kbd><kbd>↓</kbd> 选择</span><span><kbd>Enter</kbd> 打开</span><span><kbd>Ctrl</kbd>+<kbd>Enter</kbd> 侧边打开</span><span><kbd>Alt</kbd>+<kbd>Enter</kbd> 拆分打开</span><span><kbd>Esc</kbd> 关闭</span></>}
          <span class="flex1" />
          <span>{results.length} 项{scanning && mode === 'files' ? '（索引中…）' : ''}</span>
        </div>
      </div>
    </div>
  );
}

function highlightMatch(text: string, q: string) {
  if (!q) return text;
  const lower = text.toLowerCase(); const ql = q.toLowerCase();
  const parts: any[] = [];
  let i = 0; let k = 0; let key = 0;
  while (k < text.length) {
    const at = lower.indexOf(ql, k);
    if (at < 0) { parts.push(text.slice(k)); break; }
    if (at > k) parts.push(text.slice(k, at));
    parts.push(<mark key={key++}>{text.slice(at, at + q.length)}</mark>);
    k = at + q.length;
    i++;
  }
  return parts.length ? parts : text;
}

function highlightPath(rel: string, q: string) {
  if (!q) return rel;
  const qi = rel.toLowerCase().indexOf(q.toLowerCase());
  if (qi < 0) return rel;
  return <>{rel.slice(0, qi)}<mark>{rel.slice(qi, qi + q.length)}</mark>{rel.slice(qi + q.length)}</>;
}

/** Resolve an absolute path directly in the explorer. */
export async function seedFromDir(app: AppApi, dir: string): Promise<void> { await app.refreshDir(dirname(dir)); void app; }
