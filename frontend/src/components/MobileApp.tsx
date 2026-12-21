import { useCallback, useEffect, useMemo, useRef, useState } from 'preact/hooks';
import type { Entry, Settings, Eol } from '../types';
import { DEFAULT_SETTINGS } from '../types';
import { api, errorMessage, ApiError } from '../api';
import { FileIcon, Icon } from '../icons';
import { withCustomThemes, applyThemeVars, type ThemeDefinition } from '../themes';
import { basename, dirname, fmtBytes, fmtDateTime, naturalCompare } from '../util';

const VISIBLE_STEP = 600;
const MAX_MATCHES = 1500;
const DRAFT_MAX = 5 * 1024 * 1024;

function deepMerge(base: any, over: any): any {
  if (over === undefined || over === null) return base;
  if (Array.isArray(base)) return Array.isArray(over) ? over : base;
  if (typeof base !== 'object' || typeof over !== 'object') return over;
  const out: any = { ...base };
  for (const k of Object.keys(over)) out[k] = k in base ? deepMerge(base[k], over[k]) : over[k];
  return out;
}

function normalizeSettings(raw: any): Settings {
  const st: any = deepMerge(JSON.parse(JSON.stringify(DEFAULT_SETTINGS)), raw && typeof raw === 'object' ? raw : {});
  if (!Array.isArray(st.recent)) st.recent = [];
  if (!Array.isArray(st.customThemes)) st.customThemes = [];
  if (!Array.isArray(st.favorites)) st.favorites = [];
  return st as Settings;
}

function pickTheme(st: Settings): ThemeDefinition {
  const all = withCustomThemes(st.customThemes || []);
  const prefersDark = !!(window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches);
  const dark = st.appearance === 'dark' || (st.appearance === 'system' && prefersDark);
  const want = dark ? st.darkTheme : st.lightTheme;
  return all.find((t) => t.id === want) || all[0];
}

function applyRootLook(st: Settings) {
  const theme = pickTheme(st);
  applyThemeVars(theme);
  const r = document.documentElement;
  r.dataset.density = st.uiDensity || 'comfortable';
  r.dataset.reduceMotion = st.reduceMotion ? '1' : '0';
  r.style.setProperty('--editor-fs', `${st.fontSize || 14}px`);
  r.style.setProperty('--editor-ff', st.fontFamily || 'ui-monospace, monospace');
}

interface PcSessionShape {
  activeGroup?: string;
  groups?: { id?: string; activeTab?: number; tabs?: { path?: string; untitled?: boolean; diff?: boolean }[] }[];
  sidebar?: { root?: string };
}

function pcSelectedPath(sess: any): string {
  const s = sess as PcSessionShape | null;
  if (!s || !Array.isArray(s.groups)) return '';
  const g = s.groups.find((x) => x.id === s.activeGroup) || s.groups[0];
  if (!g) return '';
  const tabs = Array.isArray(g.tabs) ? g.tabs : [];
  const ti = typeof g.activeTab === 'number' ? g.activeTab : 0;
  const ordered = [...(tabs[ti] ? [tabs[ti]] : []), ...tabs];
  for (const t of ordered) {
    if (t && !t.untitled && !t.diff && typeof t.path === 'string' && t.path) return t.path;
  }
  return '';
}

interface FileMeta {
  path: string;
  name: string;
  size: number;
  mtimeMs: number;
  encoding: string;
  encodingName: string;
  bom: boolean;
  eol: Eol;
  readonly: boolean;
  binary: boolean;
  image: boolean;
  pdf: boolean;
}

interface PendingDraft { text: string; savedAt: number }

export function MobileApp() {
  const [ready, setReady] = useState(false);
  const [bootErr, setBootErr] = useState<string | null>(null);
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);
  const settingsRef = useRef<Settings>(DEFAULT_SETTINGS);
  const [roots, setRoots] = useState<{ name: string; path: string }[]>([]);
  const [defaultRoot, setDefaultRoot] = useState('/');
  const [recent, setRecent] = useState<string[]>([]);

  const [path, setPath] = useState('');
  const pathRef = useRef('');
  const [meta, setMeta] = useState<FileMeta | null>(null);
  const [text, setText] = useState('');
  const [loadErr, setLoadErr] = useState<string | null>(null);
  const [loadingDoc, setLoadingDoc] = useState(false);
  const [pendingDraft, setPendingDraft] = useState<PendingDraft | null>(null);

  const [editing, setEditing] = useState(false);
  const [draftText, setDraftText] = useState('');
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveErr, setSaveErr] = useState<string | null>(null);
  const [conflict, setConflict] = useState(false);
  const editorRef = useRef<HTMLTextAreaElement>(null);

  const [toast, setToast] = useState<string | null>(null);
  const toastTimer = useRef<number | undefined>(undefined);
  const flash = useCallback((msg: string, ms = 2200) => {
    setToast(msg);
    if (toastTimer.current) window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(null), ms);
  }, []);

  const [queryOpen, setQueryOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [matchIdx, setMatchIdx] = useState(0);
  const [visibleCount, setVisibleCount] = useState(VISIBLE_STEP);

  const [pickerOpen, setPickerOpen] = useState(false);
  const [browseDir, setBrowseDir] = useState('/');
  const [browseEntries, setBrowseEntries] = useState<Entry[]>([]);
  const [browseLoading, setBrowseLoading] = useState(false);
  const [browseErr, setBrowseErr] = useState<string | null>(null);
  const [browseFilter, setBrowseFilter] = useState('');
  const browseSeq = useRef(0);
  const openSeq = useRef(0);

  /* ---------- boot ---------- */

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const [sr, sess, sys] = await Promise.all([
          api.getSettings().catch(() => ({})),
          api.getSession().catch(() => ({})),
          api.sysinfo().catch(() => null),
        ]);
        if (!alive) return;
        const st = normalizeSettings(sr);
        settingsRef.current = st;
        setSettings(st);
        setRecent(st.recent || []);
        applyRootLook(st);
        let rootList: { name: string; path: string }[] = [{ name: 'root', path: '/' }];
        let defRoot = sys?.defaultRoot || (sess as any)?.sidebar?.root || '/';
        try {
          const r = await api.roots();
          if (r.roots && r.roots.length) rootList = r.roots;
          if (r.defaultRoot) defRoot = r.defaultRoot;
        } catch { /* ignore */ }
        if (!alive) return;
        setRoots(rootList);
        setDefaultRoot(defRoot);
        setBrowseDir(defRoot);
        setReady(true);
        const params = new URLSearchParams(location.search);
        const extPath = params.get('path') || params.get('open') || '';
        let initial = '';
        if (extPath) { try { initial = decodeURIComponent(extPath); } catch { initial = extPath; } }
        if (!initial) initial = pcSelectedPath(sess) || st.recent?.[0] || '';
        if (initial) void openFile(initial, { keepUrl: true });
      } catch (e) {
        if (alive) setBootErr(errorMessage(e));
      }
    })();
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // system appearance changes while "跟随系统"
  useEffect(() => {
    const mq = window.matchMedia?.('(prefers-color-scheme: dark)');
    if (!mq) return;
    const onChange = () => { if (settingsRef.current.appearance === 'system') applyRootLook(settingsRef.current); };
    mq.addEventListener?.('change', onChange);
    return () => mq.removeEventListener?.('change', onChange);
  }, []);

  /* ---------- recent (follows PC logic: newest first, appears in desktop recent list) ---------- */

  const recordRecent = useCallback((p: string) => {
    if (!p) return;
    const prev = settingsRef.current.recent || [];
    const list = [p, ...prev.filter((x) => x !== p)].slice(0, 50);
    const next = { ...settingsRef.current, recent: list };
    settingsRef.current = next;
    setRecent(list);
    setSettings(next);
    // merge with the freshest server copy so we don't clobber desktop-only setting changes
    api.getSettings().then((cur) => {
      const merged = normalizeSettings({ ...next, ...(cur && typeof cur === 'object' ? cur : {}), recent: list });
      settingsRef.current = merged;
      setSettings(merged);
      return api.putSettings(merged);
    }).catch(() => { api.putSettings(next).catch(() => {}); });
  }, []);

  /* ---------- drafts ---------- */

  const deleteDraftForPath = useCallback(async (p: string) => {
    try {
      const list = await api.listDrafts();
      const item = list.drafts.find((x) => x.path === p);
      if (item) await api.deleteDraft(item.id);
    } catch { /* ignore */ }
  }, []);

  const flushDraft = useCallback((p: string, txt: string, m: FileMeta | null) => {
    if (!p || !m || m.binary || m.readonly || txt.length >= DRAFT_MAX) return;
    api.putDraft({ path: p, text: txt, savedAt: Date.now(), baseMtimeMs: m.mtimeMs, encoding: m.encoding, eol: m.eol, bom: m.bom }).catch(() => {});
  }, []);

  /* ---------- open / close file ---------- */

  const openFile = async (p: string, opts: { keepUrl?: boolean } = {}) => {
    if (!p) return;
    const seq = ++openSeq.current;
    setLoadingDoc(true);
    setLoadErr(null);
    setPendingDraft(null);
    setEditing(false);
    setDirty(false);
    setSaveErr(null);
    setConflict(false);
    setQueryOpen(false);
    setQuery('');
    setMatchIdx(0);
    setVisibleCount(VISIBLE_STEP);
    try {
      const r = await api.read(p);
      if (seq !== openSeq.current) return;
      const npath = r.path || p;
      const m: FileMeta = {
        path: npath, name: r.name || basename(npath), size: r.size || 0, mtimeMs: r.mtimeMs || 0,
        encoding: r.encoding || 'utf-8', encodingName: r.encodingName || '', bom: !!r.bom, eol: r.eol || 'lf',
        readonly: !!r.readonly, binary: !!r.binary, image: !!r.image, pdf: !!r.pdf,
      };
      pathRef.current = npath;
      setPath(npath);
      setMeta(m);
      const txt = r.text ?? '';
      setText(txt);
      setDraftText(txt);
      setLoadingDoc(false);
      if (!opts.keepUrl) {
        try {
          const u = new URL(location.href);
          u.searchParams.set('path', npath);
          history.replaceState(null, '', u.toString());
        } catch { /* ignore */ }
      }
      recordRecent(npath);
      if (!m.binary) {
        // check for a newer unsaved draft created by desktop or an earlier mobile edit (follows PC draft logic)
        api.listDrafts().then((list) => {
          const dr = list.drafts.find((x) => x.path === npath);
          if (!dr || seq !== openSeq.current) return;
          if (dr.savedAt > m.mtimeMs) {
            api.getDraft(dr.id).then((full) => {
              if (seq !== openSeq.current) return;
              if (full.text && full.text !== txt) setPendingDraft({ text: full.text, savedAt: full.savedAt || dr.savedAt });
            }).catch(() => {});
          }
        }).catch(() => {});
      }
    } catch (e) {
      if (seq !== openSeq.current) return;
      pathRef.current = p;
      setPath(p);
      setMeta({ path: p, name: basename(p), size: 0, mtimeMs: 0, encoding: 'utf-8', encodingName: '', bom: false, eol: 'lf', readonly: true, binary: true, image: false, pdf: false });
      setText(''); setDraftText(''); setLoadErr(errorMessage(e)); setLoadingDoc(false);
    }
  };

  const leaveCurrent = (): boolean => {
    if (!editing || !dirty) return true;
    if (!window.confirm('当前文件有未保存的修改，放弃修改并继续吗？')) return false;
    if (pathRef.current) void deleteDraftForPath(pathRef.current);
    setDirty(false);
    return true;
  };

  const pickFile = (p: string) => {
    if (!leaveCurrent()) return;
    setPickerOpen(false);
    void openFile(p);
  };

  /* ---------- editing & saving ---------- */

  const startEdit = () => {
    if (!meta || meta.binary || meta.readonly || loadErr) return;
    setDraftText(text);
    setDirty(false);
    setSaveErr(null);
    setConflict(false);
    setQueryOpen(false);
    setEditing(true);
    window.setTimeout(() => { editorRef.current?.focus(); }, 60);
  };

  const cancelEdit = () => {
    if (dirty && !window.confirm('放弃未保存的修改？')) return;
    if (pathRef.current) void deleteDraftForPath(pathRef.current);
    setDraftText(text);
    setDirty(false);
    setSaveErr(null);
    setConflict(false);
    setEditing(false);
  };

  const saveFile = async (force = false) => {
    if (!meta || saving || meta.binary) return;
    setSaving(true);
    setSaveErr(null);
    setConflict(false);
    try {
      const st = settingsRef.current;
      const r = await api.write({
        path: meta.path, text: draftText, encoding: meta.encoding, bom: meta.bom, eol: meta.eol,
        expectedMtimeMs: force ? undefined : meta.mtimeMs,
        force,
        historyKeep: st.historyKeep, historyMaxBytes: st.historyMaxBytes,
      });
      setMeta((m) => m ? { ...m, mtimeMs: r.mtimeMs, size: r.size, encoding: r.encoding || m.encoding, eol: r.eol || m.eol } : m);
      setText(draftText);
      setDirty(false);
      setEditing(false);
      setSaving(false);
      flash('已保存');
    } catch (e) {
      setSaving(false);
      if (e instanceof ApiError && (e.code === 'conflict' || e.status === 409)) {
        setConflict(true);
      } else {
        setSaveErr(errorMessage(e));
      }
    }
  };

  // debounce draft autosave while editing
  useEffect(() => {
    if (!editing || !dirty || !meta || meta.binary || meta.readonly) return;
    const id = window.setTimeout(() => flushDraft(meta.path, draftText, meta), 900);
    return () => window.clearTimeout(id);
  }, [editing, dirty, draftText, meta, flushDraft]);

  // keep latest draft on pagehide / hidden
  useEffect(() => {
    const onHide = () => { if (editing && dirty && meta) flushDraft(meta.path, draftText, meta); };
    window.addEventListener('pagehide', onHide);
    const onVis = () => { if (document.hidden) onHide(); };
    document.addEventListener('visibilitychange', onVis);
    return () => { window.removeEventListener('pagehide', onHide); document.removeEventListener('visibilitychange', onVis); };
  }, [editing, dirty, draftText, meta, flushDraft]);

  /* ---------- picker / browsing ---------- */

  const loadBrowseDir = useCallback((dir: string) => {
    const seq = ++browseSeq.current;
    setBrowseLoading(true);
    setBrowseErr(null);
    api.list(dir, !!settingsRef.current.showHidden).then((r) => {
      if (seq !== browseSeq.current) return;
      const entries = [...(r.entries || [])].sort((a, b) => {
        const da = a.kind === 'dir' ? 0 : 1; const db = b.kind === 'dir' ? 0 : 1;
        return da - db || naturalCompare(a.name, b.name);
      });
      setBrowseEntries(entries);
      setBrowseLoading(false);
    }).catch((e) => {
      if (seq !== browseSeq.current) return;
      setBrowseEntries([]);
      setBrowseErr(errorMessage(e));
      setBrowseLoading(false);
    });
  }, []);

  useEffect(() => {
    if (pickerOpen && browseDir) loadBrowseDir(browseDir);
  }, [pickerOpen, browseDir, loadBrowseDir]);

  const openPicker = () => {
    if (!leaveCurrent()) return;
    const curDir = pathRef.current ? dirname(pathRef.current) : '';
    const valid = curDir && roots.some((r) => curDir === r.path || curDir.startsWith(r.path.replace(/\/+$/, '') + '/'));
    setBrowseFilter('');
    const dir = curDir && valid ? curDir : (defaultRoot || '/');
    if (dir === browseDir) loadBrowseDir(dir); else setBrowseDir(dir);
    setPickerOpen(true);
  };

  const filteredEntries = useMemo(() => {
    const q = browseFilter.trim().toLowerCase();
    if (!q) return browseEntries;
    return browseEntries.filter((e) => e.name.toLowerCase().includes(q));
  }, [browseEntries, browseFilter]);

  /* ---------- reading view / search ---------- */

  const lines = useMemo(() => (text ? text.split('\n') : []), [text]);
  const searchData = useMemo(() => {
    const byLine = new Map<number, { start: number; end: number; idx: number }[]>();
    const flat: { line: number; start: number; end: number; idx: number }[] = [];
    if (!query) return { byLine, flat, total: 0, capped: false, queryLen: 0 };
    const ql = query.toLowerCase();
    let capped = false;
    for (let li = 0; li < lines.length; li++) {
      const low = lines[li].toLowerCase();
      let from = 0;
      while (from <= low.length - ql.length) {
        const at = low.indexOf(ql, from);
        if (at < 0) break;
        if (flat.length >= MAX_MATCHES) { capped = true; break; }
        const entry = { line: li, start: at, end: at + ql.length, idx: flat.length };
        flat.push(entry);
        const arr = byLine.get(li);
        if (arr) arr.push(entry); else byLine.set(li, [entry]);
        from = at + Math.max(1, ql.length);
      }
      if (capped) break;
    }
    return { byLine, flat, total: flat.length, capped, queryLen: ql.length };
  }, [lines, query]);

  const jumpToMatch = useCallback((next: number) => {
    const flat = searchData.flat;
    if (!flat.length) return;
    const ni = ((next % flat.length) + flat.length) % flat.length;
    setMatchIdx(ni);
    const m = flat[ni];
    if (m) {
      const need = m.line + 1;
      setVisibleCount((vc) => (need > vc ? Math.min(lines.length, Math.ceil((need + 80) / VISIBLE_STEP) * VISIBLE_STEP) : vc));
      window.setTimeout(() => {
        const el = document.querySelector(`[data-mob-match="${ni}"]`);
        if (el && 'scrollIntoView' in el) (el as HTMLElement).scrollIntoView({ block: 'center', behavior: 'auto' });
      }, 30);
    }
  }, [searchData, lines.length]);

  useEffect(() => {
    if (!query || !searchData.total) { setMatchIdx(0); return; }
    jumpToMatch(0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query, text]);

  const renderLine = (line: string, li: number) => {
    const ms = searchData.byLine.get(li);
    if (!ms) return line || ' ';
    const out: any[] = [];
    let pos = 0;
    for (const m of ms) {
      if (m.start > pos) out.push(line.slice(pos, m.start));
      out.push(<mark key={m.idx} data-mob-match={m.idx} class={`mob-mark${m.idx === matchIdx ? ' cur' : ''}`}>{line.slice(m.start, m.end)}</mark>);
      pos = m.end;
    }
    if (pos < line.length) out.push(line.slice(pos));
    return out.length ? out : ' ';
  };

  const canEdit = !!meta && !meta.binary && !meta.readonly && !loadErr && !(settings.editableLimitBytes > 0 && meta.size > settings.editableLimitBytes);

  /* ---------- render ---------- */

  if (!ready) {
    return (
      <div class="mob-boot">
        <img src="./app-icon.svg" alt="" class="mob-boot-logo" onError={(e) => { (e.currentTarget as HTMLImageElement).style.display = 'none'; }} />
        <div class="mob-boot-name">肥牛文本</div>
        <div class="mob-boot-sub">{bootErr ? <span class="err">{bootErr}</span> : <><span class="spinner sm" /> 正在连接后端…</>}</div>
      </div>
    );
  }

  const isText = !!meta && !meta.binary && !loadErr;
  const title = meta?.name || (path ? basename(path) : '肥牛文本');
  const docPath = meta?.path || path;

  return (
    <div class={`mob-app${editing ? ' is-editing' : ''}`}>
      <header class="mob-bar">
        {editing ? (
          <>
            <button class="mob-btn" onClick={cancelEdit} disabled={saving}>取消</button>
            <div class="mob-bar-title">
              <span class="mob-fname">{title}</span>
              {dirty && <span class="mob-chip dirty">未保存</span>}
            </div>
            <button class="mob-btn primary" onClick={() => void saveFile(false)} disabled={saving || !dirty}>{saving ? '保存中…' : '保存'}</button>
          </>
        ) : (
          <>
            <button class="mob-btn" title="选择文件" onClick={openPicker}><Icon name="folder" size={18} /><span>文件</span></button>
            <div class="mob-bar-title">
              {meta && <FileIcon name={title} path={docPath} size={15} />}
              <span class="mob-fname" title={docPath || title}>{title}</span>
            </div>
            {isText ? (
              <>
                <button class={`mob-btn icon${queryOpen ? ' on' : ''}`} title="文件内查找" aria-label="查找" onClick={() => { setQueryOpen((v) => !v); if (editing) setEditing(false); }}><Icon name="search" size={18} /></button>
                <button class="mob-btn" title={canEdit ? '编辑' : '当前文件不可编辑'} disabled={!canEdit} onClick={startEdit}><Icon name="fileplus" size={16} /><span>编辑</span></button>
              </>
            ) : null}
          </>
        )}
      </header>

      {isText && queryOpen && !editing && (
        <div class="mob-find">
          <div class="mob-find-input">
            <Icon name="search" size={15} />
            <input type="search" placeholder="在文件中查找…" value={query} spellcheck={false} autocomplete="off"
              onInput={(e) => setQuery((e.target as HTMLInputElement).value)} />
            {query && <button class="mob-find-clear" title="清空" onClick={() => setQuery('')}><Icon name="close" size={13} /></button>}
          </div>
          <span class="mob-find-count">{query ? (searchData.total ? `${matchIdx + 1}/${searchData.total}${searchData.capped ? '+' : ''}` : '无匹配') : ''}</span>
          <button class="mob-btn icon" title="上一处" disabled={!searchData.total} onClick={() => jumpToMatch(matchIdx - 1)}><Icon name="arrowUp" size={16} /></button>
          <button class="mob-btn icon" title="下一处" disabled={!searchData.total} onClick={() => jumpToMatch(matchIdx + 1)}><Icon name="arrowDown" size={16} /></button>
          <button class="mob-btn icon" title="关闭查找" onClick={() => { setQueryOpen(false); setQuery(''); }}><Icon name="close" size={16} /></button>
        </div>
      )}

      {pendingDraft && isText && !editing && (
        <div class="mob-banner draft">
          <Icon name="history" size={15} />
          <span>发现未保存的草稿（{fmtDateTime(pendingDraft.savedAt)}）</span>
          <button class="mob-btn sm primary" onClick={() => { setDraftText(pendingDraft.text); setDirty(pendingDraft.text !== text); setPendingDraft(null); setEditing(true); window.setTimeout(() => editorRef.current?.focus(), 60); }}>恢复</button>
          <button class="mob-btn sm" onClick={() => setPendingDraft(null)}>忽略</button>
        </div>
      )}

      {toast && <div class="mob-toast" role="status">{toast}</div>}

      <main class="mob-main">
        {editing && meta ? (
          <div class="mob-editor-wrap">
            {conflict && (
              <div class="mob-conflict" role="alert">
                <div class="mob-conflict-title"><Icon name="warn" size={15} /> 文件已被外部修改</div>
                <div class="mob-conflict-msg">磁盘上的文件在你编辑期间发生了变化。可以覆盖磁盘内容，或放弃当前修改并重新加载最新内容。</div>
                <div class="mob-conflict-acts">
                  <button class="mob-btn" onClick={() => { if (window.confirm('放弃移动端未保存的修改并重新加载磁盘内容？')) { void deleteDraftForPath(meta.path); void openFile(meta.path); } }}>重新加载磁盘版本</button>
                  <button class="mob-btn" onClick={() => setConflict(false)}>返回编辑</button>
                  <button class="mob-btn primary" onClick={() => void saveFile(true)}>覆盖保存</button>
                </div>
              </div>
            )}
            {saveErr && <div class="mob-banner err"><Icon name="warn" size={15} /><span>保存失败：{saveErr}</span><button class="mob-btn sm" onClick={() => setSaveErr(null)}>关闭</button></div>}
            <textarea ref={editorRef} class="mob-textarea" value={draftText} spellcheck={false} autocomplete="off" autocapitalize="off" wrap="off"
              onInput={(e) => { const v = (e.target as HTMLTextAreaElement).value; setDraftText(v); setDirty(v !== text); }} />
            <div class="mob-editor-foot">
              <span>{lines.length} 行 · {draftText.length} 字符</span>
              <span>{meta.encodingName || meta.encoding.toUpperCase()} · {(meta.eol || 'lf').toUpperCase()}</span>
              <span class="mob-autosave">{dirty ? '未保存 · 草稿自动暂存' : '已与磁盘一致'}</span>
            </div>
          </div>
        ) : loadingDoc ? (
          <div class="mob-empty"><span class="spinner" /> <span>正在读取文件…</span></div>
        ) : !path ? (
          <div class="mob-home">
            <div class="mob-home-head">
              <img src="./app-icon.svg" alt="" class="mob-home-logo" onError={(e) => { (e.currentTarget as HTMLImageElement).style.display = 'none'; }} />
              <div>
                <div class="mob-home-title">肥牛文本</div>
                <div class="mob-home-sub">轻量移动版 · 只读预览 / 按需编辑 / 文件内查找</div>
              </div>
            </div>
            <button class="mob-btn primary big" onClick={openPicker}><Icon name="folder" size={18} /><span>选择文件</span></button>
            {recent.length > 0 && (
              <>
                <div class="mob-section-label">最近打开</div>
                <div class="mob-recent">
                  {recent.slice(0, 12).map((p) => (
                    <button key={p} class="mob-recent-item" title={p} onClick={() => pickFile(p)}>
                      <FileIcon name={basename(p)} path={p} size={17} />
                      <span class="mob-recent-main"><span class="mob-recent-name">{basename(p)}</span><span class="mob-recent-path">{dirname(p)}</span></span>
                      <Icon name="chevronR" size={14} />
                    </button>
                  ))}
                </div>
              </>
            )}
          </div>
        ) : loadErr ? (
          <div class="mob-card">
            <Icon name="warn" size={26} />
            <div class="mob-card-title">{title}</div>
            <div class="mob-card-msg">{loadErr}</div>
            <div class="mob-card-acts">
              <button class="mob-btn" onClick={() => void openFile(docPath)}><Icon name="refresh" size={15} /><span>重试</span></button>
              {docPath && <a class="mob-btn" href={api.downloadUrl(docPath)}><Icon name="download" size={15} /><span>下载文件</span></a>}
            </div>
          </div>
        ) : meta?.image ? (
          <div class="mob-image-view">
            <div class="mob-meta-row">
              <span class="mob-chip">{fmtBytes(meta.size)}</span>
              <span class="mob-chip">图片</span>
              <button class="mob-btn sm" onClick={() => void openFile(docPath)}><Icon name="refresh" size={13} /> 刷新</button>
              <a class="mob-btn sm" href={api.rawUrl(docPath, false, meta.mtimeMs)} target="_blank" rel="noopener"><Icon name="external" size={13} /> 新标签页</a>
            </div>
            <div class="mob-image-stage"><img src={api.rawUrl(docPath, false, meta.mtimeMs)} alt={meta.name} /></div>
          </div>
        ) : meta?.pdf ? (
          <div class="mob-card">
            <Icon name="fileplus" size={26} />
            <div class="mob-card-title">{title}</div>
            <div class="mob-card-msg">PDF 文档 · {fmtBytes(meta.size)}<br />移动端不内嵌 PDF 阅读器，可在新标签页打开或下载查看。</div>
            <div class="mob-card-acts">
              <a class="mob-btn primary" href={api.rawUrl(docPath, false, meta.mtimeMs)} target="_blank" rel="noopener"><Icon name="external" size={15} /><span>新标签页打开</span></a>
              <a class="mob-btn" href={api.downloadUrl(docPath)}><Icon name="download" size={15} /><span>下载</span></a>
            </div>
          </div>
        ) : meta?.binary ? (
          <div class="mob-card">
            <Icon name="fileplus" size={26} />
            <div class="mob-card-title">{title}</div>
            <div class="mob-card-msg">二进制文件 · {fmtBytes(meta.size)}<br />无法以文本方式预览。</div>
            <div class="mob-card-acts">
              <a class="mob-btn primary" href={api.downloadUrl(docPath)}><Icon name="download" size={15} /><span>下载文件</span></a>
            </div>
          </div>
        ) : (
          <div class="mob-reader">
            <div class="mob-meta-row">
              <span class="mob-chip">{fmtBytes(meta?.size || 0)}</span>
              <span class="mob-chip">{meta?.encodingName || meta?.encoding?.toUpperCase() || 'UTF-8'}</span>
              {(meta?.eol || 'lf') !== 'lf' && <span class="mob-chip">{(meta?.eol || '').toUpperCase()}</span>}
              {meta?.readonly && <span class="mob-chip warn">只读</span>}
              {!canEdit && !meta?.readonly && settings.editableLimitBytes > 0 && (meta?.size || 0) > settings.editableLimitBytes && <span class="mob-chip warn">文件较大 · 仅预览</span>}
              <div class="flex1" />
              {meta?.mtimeMs ? <span class="mob-mtime">{fmtDateTime(meta.mtimeMs)}</span> : null}
              <button class="mob-btn sm" title="重新读取磁盘内容" onClick={() => { if (leaveCurrent()) void openFile(docPath); }}><Icon name="refresh" size={13} /></button>
            </div>
            <div class="mob-code" role="document" aria-label={title}>
              {lines.length === 0 && <div class="mob-empty-line">（空文件）</div>}
              {lines.slice(0, visibleCount).map((line, li) => (
                <div key={li} class="mob-line">
                  <span class="mob-ln" aria-hidden="true">{li + 1}</span>
                  <span class="mob-lc">{renderLine(line, li)}</span>
                </div>
              ))}
              {lines.length > visibleCount && (
                <button class="mob-more" onClick={() => setVisibleCount((v) => Math.min(lines.length, v + VISIBLE_STEP * 3))}>
                  继续显示（已显示 {visibleCount} / {lines.length} 行）
                </button>
              )}
            </div>
          </div>
        )}
      </main>

      {pickerOpen && (
        <div class="mob-drawer-backdrop" onClick={(e) => { if (e.target === e.currentTarget) setPickerOpen(false); }}>
          <div class="mob-drawer" role="dialog" aria-label="选择文件">
            <div class="mob-drawer-head">
              <span class="mob-drawer-title">选择文件</span>
              <button class="mob-btn icon" title="关闭" onClick={() => setPickerOpen(false)}><Icon name="close" size={18} /></button>
            </div>
            <div class="mob-roots">
              {roots.slice(0, 8).map((r) => (
                <button key={r.path} class={`mob-chip-btn${browseDir === r.path ? ' on' : ''}`} title={r.path} onClick={() => setBrowseDir(r.path)}>{r.name}</button>
              ))}
            </div>
            <div class="mob-dirbar">
              <button class="mob-btn sm" disabled={browseDir === '/' || roots.some((r) => r.path === browseDir)} onClick={() => setBrowseDir(dirname(browseDir))}><Icon name="arrowUp" size={13} /> 上级</button>
              <span class="mob-dirpath mono" title={browseDir}>{browseDir}</span>
              <button class="mob-btn sm" onClick={() => loadBrowseDir(browseDir)}><Icon name="refresh" size={13} /></button>
            </div>
            <div class="mob-find-input mob-picker-filter">
              <Icon name="search" size={15} />
              <input type="search" placeholder="筛选当前文件夹…" value={browseFilter} spellcheck={false} autocomplete="off"
                onInput={(e) => setBrowseFilter((e.target as HTMLInputElement).value)} />
              {browseFilter && <button class="mob-find-clear" onClick={() => setBrowseFilter('')}><Icon name="close" size={13} /></button>}
            </div>
            <div class="mob-browse">
              {!browseFilter && recent.length > 0 && (
                <>
                  <div class="mob-section-label">最近打开</div>
                  {recent.slice(0, 8).map((p) => (
                    <button key={`r:${p}`} class="mob-row" title={p} onClick={() => pickFile(p)}>
                      <FileIcon name={basename(p)} path={p} size={17} />
                      <span class="mob-row-name">{basename(p)}</span>
                      <span class="mob-row-sub">{dirname(p)}</span>
                    </button>
                  ))}
                  <div class="mob-section-label">当前文件夹</div>
                </>
              )}
              {browseLoading && <div class="mob-empty"><span class="spinner sm" /> 正在读取文件夹…</div>}
              {browseErr && !browseLoading && <div class="mob-empty err"><Icon name="warn" size={15} /> {browseErr}</div>}
              {!browseLoading && !browseErr && filteredEntries.length === 0 && <div class="mob-empty">没有匹配的文件</div>}
              {!browseLoading && !browseErr && filteredEntries.map((en) => {
                const isDir = en.kind === 'dir';
                return (
                  <button key={en.path} class={`mob-row${isDir ? ' dir' : ''}`} title={en.path}
                    onClick={() => { if (isDir) setBrowseDir(en.path); else pickFile(en.path); }}>
                    {isDir
                      ? <FileIcon name={en.name} path={en.path} kind="dir" size={17} />
                      : <FileIcon name={en.name} path={en.path} size={17} />}
                    <span class="mob-row-name">{en.name}</span>
                    <span class="mob-row-sub">{isDir ? (en.kind === 'dir' ? '文件夹' : '') : fmtBytes(en.size)}</span>
                    {isDir && <Icon name="chevronR" size={14} />}
                  </button>
                );
              })}
            </div>
            <div class="mob-drawer-foot">显示隐藏文件：{settings.showHidden ? '开' : '关'} · 目录来源于 NAS 文件系统</div>
          </div>
        </div>
      )}
    </div>
  );
}
