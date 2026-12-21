import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';
import type { Entry, Settings, Eol } from '../types';
import { DEFAULT_SETTINGS } from '../types';
import { api, errorMessage, ApiError } from '../api';
import { FileIcon, Icon } from '../icons';
import { withCustomThemes, applyThemeVars, type ThemeDefinition } from '../themes';
import { basename, dirname, fmtBytes, fmtDateTime, naturalCompare } from '../util';
import { mobileFitScale } from '../mobileDetect';
import { ENCODINGS, encodingOptionLabel } from '../encodings';
import { MOBILE_LANGS, detectMobileLang, getMobileLang, highlightMobileLines, highlightMobileLinesSync } from '../mobileHighlight';

const VISIBLE_STEP = 600;
const MAX_MATCHES = 1500;
const EDIT_SYNC_HIGHLIGHT_CHARS = 32 * 1024;
const DRAFT_MAX = 5 * 1024 * 1024;
const LANG_PREF_KEY = 'fnpad.mobile.languageOverrides';

function loadLangPref(path: string): string | null {
  if (!path) return null;
  try {
    const all = JSON.parse(localStorage.getItem(LANG_PREF_KEY) || '{}');
    const id = all && typeof all === 'object' ? all[path] : null;
    return typeof id === 'string' && getMobileLang(id) ? id : null;
  } catch { return null; }
}

function saveLangPref(path: string, id: string | null) {
  if (!path) return;
  try {
    const all = JSON.parse(localStorage.getItem(LANG_PREF_KEY) || '{}');
    const next = all && typeof all === 'object' && !Array.isArray(all) ? { ...all } : {};
    if (id) next[path] = id; else delete next[path];
    localStorage.setItem(LANG_PREF_KEY, JSON.stringify(next));
  } catch { /* ignore */ }
}

function fileMetaFromRead(r: any, p: string): FileMeta {
  return {
    path: r.path || p, name: r.name || basename(r.path || p), size: r.size || 0, mtimeMs: r.mtimeMs || 0,
    encoding: r.encoding || 'utf-8', encodingName: r.encodingName || '', bom: !!r.bom, eol: r.eol || 'lf',
    readonly: !!r.readonly, binary: !!r.binary, image: !!r.image, pdf: !!r.pdf,
  };
}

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

function scrollTextareaToSelection(ta: HTMLTextAreaElement, text: string, start: number, end: number) {
  const cs = window.getComputedStyle(ta);
  const mirror = document.createElement('div');
  mirror.style.cssText = 'position:absolute;left:-99999px;top:0;visibility:hidden;pointer-events:none;';
  mirror.style.width = `${ta.clientWidth}px`;
  mirror.style.fontFamily = cs.fontFamily;
  mirror.style.fontSize = cs.fontSize;
  mirror.style.lineHeight = cs.lineHeight;
  mirror.style.letterSpacing = cs.letterSpacing;
  mirror.style.whiteSpace = 'pre-wrap';
  mirror.style.overflowWrap = 'anywhere';
  mirror.style.wordBreak = cs.wordBreak;
  mirror.style.tabSize = cs.tabSize;
  mirror.style.padding = cs.padding;
  mirror.style.boxSizing = cs.boxSizing;
  mirror.textContent = text.slice(0, start);
  const mark = document.createElement('span');
  mark.textContent = text.slice(start, Math.max(end, start + 1)) || ' ';
  mirror.appendChild(mark);
  document.body.appendChild(mirror);
  const top = mark.offsetTop;
  mirror.remove();
  const lineH = parseFloat(cs.lineHeight) || parseFloat(cs.fontSize) * 1.65;
  const target = top - Math.max(0, (ta.clientHeight - lineH) / 2);
  const max = Math.max(0, ta.scrollHeight - ta.clientHeight);
  ta.scrollTop = Math.min(max, Math.max(0, target));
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
  const [fit, setFit] = useState(() => ({ scale: mobileFitScale(), w: window.innerWidth, h: window.innerHeight }));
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
  const editHlInnerRef = useRef<HTMLDivElement>(null);
  const findInputRef = useRef<HTMLInputElement>(null);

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
  const [langOverride, setLangOverride] = useState<string | null>(null);
  const [encodingOverride, setEncodingOverride] = useState<string | null>(null);
  const [optionSheet, setOptionSheet] = useState<'lang' | 'enc' | null>(null);
  const [optionFilter, setOptionFilter] = useState('');
  const [hlLines, setHlLines] = useState<string[] | null>(null);
  const [editHl, setEditHl] = useState<{ text: string; lang: string; lines: string[] } | null>(null);
  const [pullDist, setPullDist] = useState(0);
  const [refreshing, setRefreshing] = useState(false);
  const pullState = useRef({ baseY: 0, active: false, pulling: false, fromOuter: false, dist: 0 });
  const readerRef = useRef<HTMLDivElement>(null);
  const codeRef = useRef<HTMLDivElement>(null);

  const [pickerOpen, setPickerOpen] = useState(false);
  const [browseDir, setBrowseDir] = useState('/');
  const [browseEntries, setBrowseEntries] = useState<Entry[]>([]);
  const [browseLoading, setBrowseLoading] = useState(false);
  const [browseErr, setBrowseErr] = useState<string | null>(null);
  const [browseFilter, setBrowseFilter] = useState('');
  const [browseTab, setBrowseTab] = useState<'dir' | 'recent'>('dir');
  const [newDialog, setNewDialog] = useState<'file' | 'folder' | null>(null);
  const [newName, setNewName] = useState('');
  const [newErr, setNewErr] = useState<string | null>(null);
  const [newBusy, setNewBusy] = useState(false);
  const newInputRef = useRef<HTMLInputElement>(null);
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

  // fnOS mobile WebView may provide a desktop-width layout viewport and scale the page down;
  // zoom back up so text and touch targets stay at phone size.
  useEffect(() => {
    const update = () => {
      const scale = mobileFitScale();
      setFit({ scale, w: window.innerWidth, h: window.innerHeight });
    };
    update();
    window.addEventListener('resize', update);
    window.addEventListener('orientationchange', update);
    window.visualViewport?.addEventListener('resize', update);
    return () => {
      window.removeEventListener('resize', update);
      window.removeEventListener('orientationchange', update);
      window.visualViewport?.removeEventListener('resize', update);
    };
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

  const openFile = async (p: string, opts: { keepUrl?: boolean; edit?: boolean } = {}) => {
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
    setLangOverride(null);
    setEncodingOverride(null);
    setOptionSheet(null);
    setHlLines(null);
    try {
      const r = await api.read(p);
      if (seq !== openSeq.current) return;
      const npath = r.path || p;
      const m = fileMetaFromRead(r, npath);
      pathRef.current = npath;
      setPath(npath);
      setMeta(m);
      setLangOverride(loadLangPref(npath));
      const txt = r.text ?? '';
      setText(txt);
      setDraftText(txt);
      if (opts.edit && !m.binary && !m.readonly && !(settingsRef.current.editableLimitBytes > 0 && m.size > settingsRef.current.editableLimitBytes)) {
        setDirty(false);
        setEditing(true);
        window.setTimeout(() => { editorRef.current?.focus(); }, 80);
      }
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

  const reloadWithEncoding = async (encId: string) => {
    const p = pathRef.current;
    if (!p) return;
    setOptionSheet(null);
    const seq = ++openSeq.current;
    setLoadingDoc(true);
    setLoadErr(null);
    setPendingDraft(null);
    try {
      const r = await api.read(p, encId === 'auto' ? undefined : encId);
      if (seq !== openSeq.current) return;
      const npath = r.path || p;
      const m = fileMetaFromRead(r, npath);
      pathRef.current = npath;
      setPath(npath);
      setMeta(m);
      const txt = r.text ?? '';
      setText(txt);
      setDraftText(txt);
      setDirty(false);
      setEditing(false);
      setConflict(false);
      setSaveErr(null);
      setVisibleCount(VISIBLE_STEP);
      setEncodingOverride(encId === 'auto' ? null : encId);
      flash(encId === 'auto' ? `已恢复自动探测：${m.encodingName || m.encoding}` : `已按 ${encodingOptionLabel(encId)} 重新读取`, 1800);
    } catch (e) {
      if (seq !== openSeq.current) return;
      flash(`编码切换失败：${errorMessage(e)}`, 2800);
    } finally {
      if (seq === openSeq.current) setLoadingDoc(false);
    }
  };

  const chooseLang = (id: string | null) => {
    setLangOverride(id);
    saveLangPref(pathRef.current, id);
    setOptionSheet(null);
    const name = id ? (getMobileLang(id)?.name || id) : '自动检测';
    flash(`语法高亮：${name}`, 1600);
  };

  const pickEncoding = (id: string) => {
    if (editing && dirty && !window.confirm('切换编码将重新读取磁盘内容并放弃未保存的修改，继续吗？')) return;
    void reloadWithEncoding(id);
  };

  const refreshCurrent = async () => {
    const p = pathRef.current;
    if (!p) return;
    setRefreshing(true);
    const seq = ++openSeq.current;
    try {
      const r = await api.read(p, encodingOverride ?? undefined);
      if (seq !== openSeq.current) return;
      const npath = r.path || p;
      const m = fileMetaFromRead(r, npath);
      pathRef.current = npath;
      setPath(npath);
      setMeta(m);
      const txt = r.text ?? '';
      setText(txt);
      setDraftText(txt);
      setDirty(false);
      setEditing(false);
      setConflict(false);
      setSaveErr(null);
      setPendingDraft(null);
      setVisibleCount(VISIBLE_STEP);
      flash('已刷新', 1300);
    } catch (e) {
      if (seq !== openSeq.current) return;
      flash(`刷新失败：${errorMessage(e)}`, 2600);
    } finally {
      if (seq === openSeq.current) { setRefreshing(false); setPullDist(0); }
    }
  };

  const onPullTouchStart = (e: any) => {
    const code = codeRef.current;
    if (refreshing || !code) return;
    const target = e.target as Element | null;
    if (target?.closest?.('button,a,input,textarea')) return;
    const inCode = code.contains(target);
    const inBar = !!target?.closest?.('.mob-bar');
    const inOuter = !!readerRef.current?.contains(target) && !inCode;
    if (!inCode && !inBar && !inOuter) return;
    const t = e.touches?.[0];
    if (!t) return;
    const fromOuter = !inCode;
    const pulling = fromOuter || code.scrollTop <= 0;
    pullState.current = { baseY: t.clientY, active: true, pulling, fromOuter, dist: 0 };
  };
  const onPullTouchMove = (e: any) => {
    const st = pullState.current;
    if (!st.active) return;
    const code = codeRef.current;
    const t = e.touches?.[0];
    if (!code || !t) return;
    if (!st.fromOuter) {
      if (code.scrollTop > 0) {
        if (st.pulling) {
          st.pulling = false; st.dist = 0; setPullDist(0);
        }
        return;
      }
      if (!st.pulling) {
        st.pulling = true; st.baseY = t.clientY; st.dist = 0; setPullDist(0);
        return;
      }
    }
    const dy = t.clientY - st.baseY;
    if (dy <= 0) {
      if (st.dist) { st.dist = 0; setPullDist(0); }
      return;
    }
    const d = Math.min(92, dy * 0.55);
    st.dist = d;
    setPullDist(d);
    if (d > 4 && e.cancelable) e.preventDefault();
  };
  const onPullTouchEnd = () => {
    const st = pullState.current;
    if (!st.active) return;
    st.active = false;
    const d = st.dist;
    st.pulling = false;
    st.dist = 0;
    setPullDist(0);
    if (d >= 56) void refreshCurrent();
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

  useEffect(() => {
    if (!queryOpen) return;
    const id = window.setTimeout(() => { findInputRef.current?.focus(); }, 60);
    return () => window.clearTimeout(id);
  }, [queryOpen]);

  const closeFind = () => {
    setQueryOpen(false);
    setQuery('');
    setMatchIdx(0);
    if (editing) window.setTimeout(() => { editorRef.current?.focus(); }, 40);
  };

  const openPicker = () => {
    if (!leaveCurrent()) return;
    const curDir = pathRef.current ? dirname(pathRef.current) : '';
    const valid = curDir && roots.some((r) => curDir === r.path || curDir.startsWith(r.path.replace(/\/+$/, '') + '/'));
    setBrowseFilter('');
    setBrowseTab('dir');
    const dir = curDir && valid ? curDir : (defaultRoot || '/');
    if (dir === browseDir) loadBrowseDir(dir); else setBrowseDir(dir);
    setPickerOpen(true);
  };

  const filteredEntries = useMemo(() => {
    const q = browseFilter.trim().toLowerCase();
    if (!q) return browseEntries;
    return browseEntries.filter((e) => e.name.toLowerCase().includes(q));
  }, [browseEntries, browseFilter]);

  const filteredRecent = useMemo(() => {
    const q = browseFilter.trim().toLowerCase();
    if (!q) return recent;
    return recent.filter((p) => basename(p).toLowerCase().includes(q));
  }, [recent, browseFilter]);

  const openNewDialog = (kind: 'file' | 'folder') => {
    setNewName(kind === 'file' ? '未命名.md' : '新建文件夹');
    setNewErr(null);
    setNewBusy(false);
    setNewDialog(kind);
  };

  useEffect(() => {
    if (!newDialog) return;
    const id = window.setTimeout(() => {
      const el = newInputRef.current;
      if (el) { el.focus(); el.select(); }
    }, 80);
    return () => window.clearTimeout(id);
  }, [newDialog]);

  const submitNewEntry = async () => {
    if (!newDialog || newBusy) return;
    const name = newName.trim();
    if (!name) { setNewErr('名称不能为空'); return; }
    if (name === '.' || name === '..') { setNewErr('名称无效'); return; }
    if (/[\/\\:*?"<>|]/.test(name)) { setNewErr('名称不能包含 / \\ : * ? " < > |'); return; }
    if (name.length > 255) { setNewErr('名称过长'); return; }
    if (newDialog === 'file' && !leaveCurrent()) return;
    setNewBusy(true);
    setNewErr(null);
    try {
      if (newDialog === 'file') {
        const r = await api.createFile(browseDir, name, '');
        await loadBrowseDir(browseDir);
        setNewDialog(null);
        setBrowseFilter('');
        setPickerOpen(false);
        await openFile(r.path, { edit: true });
        flash(`已新建文件：${name}`, 1600);
      } else {
        const r = await api.mkdir(browseDir, name);
        await loadBrowseDir(browseDir);
        setNewDialog(null);
        setBrowseFilter('');
        flash(`已新建文件夹：${basename(r.path || name)}`, 1600);
      }
    } catch (e) {
      setNewErr(errorMessage(e));
    } finally {
      setNewBusy(false);
    }
  };

  /* ---------- reading view / search ---------- */

  const lines = useMemo(() => (text ? text.split('\n') : []), [text]);
  const activeText = editing ? draftText : text;
  const activeLines = useMemo(() => (activeText ? activeText.split('\n') : []), [activeText]);
  const langFileName = meta?.name || (path ? basename(path) : '');
  const effectiveLangId = langOverride || detectMobileLang(langFileName, lines[0] || '');
  const effectiveLang = getMobileLang(effectiveLangId) || getMobileLang('plaintext');

  useEffect(() => {
    let alive = true;
    setHlLines(null);
    if (!text || !meta || meta.binary || meta.image || meta.pdf || loadErr || !effectiveLang?.hljs) return;
    const source = lines.slice(0, visibleCount).join('\n');
    void highlightMobileLines(source, effectiveLangId).then((arr) => { if (alive) setHlLines(arr); }).catch(() => {});
    return () => { alive = false; };
  }, [text, meta?.binary, meta?.image, meta?.pdf, loadErr, effectiveLangId, effectiveLang?.hljs, visibleCount, lines]);

  useLayoutEffect(() => {
    let alive = true;
    if (!editing || !meta || meta.binary || meta.image || meta.pdf || loadErr || !effectiveLang?.hljs || !draftText) {
      setEditHl(null);
      return;
    }
    const src = draftText;
    const lang = effectiveLangId;
    const apply = (lines: string[] | null) => {
      if (!alive || !lines) return;
      setEditHl({ text: src, lang, lines });
    };
    if (src.length <= EDIT_SYNC_HIGHLIGHT_CHARS) {
      const sync = highlightMobileLinesSync(src, lang);
      if (sync) {
        setEditHl({ text: src, lang, lines: sync });
        return () => { alive = false; };
      }
      void highlightMobileLines(src, lang).then(apply).catch(() => {});
      return () => { alive = false; };
    }
    const id = window.setTimeout(() => {
      void highlightMobileLines(src, lang).then(apply).catch(() => {});
    }, 140);
    return () => { alive = false; window.clearTimeout(id); };
  }, [editing, draftText, effectiveLangId, effectiveLang?.hljs, meta?.binary, meta?.image, meta?.pdf, loadErr]);

  useLayoutEffect(() => {
    const ta = editorRef.current;
    const inner = editHlInnerRef.current;
    if (ta && inner) inner.style.transform = `translateY(${-ta.scrollTop}px)`;
  }, [editHl, editing]);

  const editHlActive = !!(editing && effectiveLang?.hljs && editHl && editHl.text === draftText && editHl.lang === effectiveLangId);

  const filteredLangOptions = useMemo(() => {
    const q = optionFilter.trim().toLowerCase();
    if (!q) return MOBILE_LANGS;
    return MOBILE_LANGS.filter((l) => l.id.includes(q) || l.name.toLowerCase().includes(q) || l.exts.some((e) => e.includes(q)));
  }, [optionFilter]);

  const searchData = useMemo(() => {
    const byLine = new Map<number, { start: number; end: number; idx: number }[]>();
    const flat: { line: number; start: number; end: number; idx: number }[] = [];
    if (!query) return { byLine, flat, total: 0, capped: false, queryLen: 0 };
    const ql = query.toLowerCase();
    let capped = false;
    for (let li = 0; li < activeLines.length; li++) {
      const low = activeLines[li].toLowerCase();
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
  }, [activeLines, query]);

  const jumpToMatch = useCallback((next: number) => {
    const flat = searchData.flat;
    if (!flat.length) return;
    const ni = ((next % flat.length) + flat.length) % flat.length;
    setMatchIdx(ni);
    const m = flat[ni];
    if (!m) return;
    if (editing) {
      const ta = editorRef.current;
      if (ta) {
        let off = 0;
        for (let i = 0; i < m.line; i++) off += (activeLines[i]?.length || 0) + 1;
        const start = off + m.start;
        const end = off + m.end;
        try { ta.setSelectionRange(start, end); } catch { /* ignore */ }
        scrollTextareaToSelection(ta, activeText, start, end);
        const inner = editHlInnerRef.current;
        if (inner) inner.style.transform = `translateY(${-ta.scrollTop}px)`;
      }
      return;
    }
    const need = m.line + 1;
    setVisibleCount((vc) => (need > vc ? Math.min(activeLines.length, Math.ceil((need + 80) / VISIBLE_STEP) * VISIBLE_STEP) : vc));
    window.setTimeout(() => {
      const el = document.querySelector(`[data-mob-match="${ni}"]`);
      if (el && 'scrollIntoView' in el) (el as HTMLElement).scrollIntoView({ block: 'center', behavior: 'auto' });
    }, 30);
  }, [searchData, activeLines, activeText, editing]);

  useEffect(() => {
    if (!query || !searchData.total) { setMatchIdx(0); return; }
    jumpToMatch(0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query, text, editing]);

  useEffect(() => {
    if (!query || !searchData.total) return;
    if (matchIdx >= searchData.total) setMatchIdx(0);
  }, [query, searchData.total, matchIdx]);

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

  const zoomOk = typeof CSS !== 'undefined' && typeof CSS.supports === 'function' && CSS.supports('zoom', '2');
  const fitStyle = fit.scale > 1 ? ({
    zoom: zoomOk ? String(fit.scale) : undefined,
    transform: zoomOk ? undefined : `scale(${fit.scale})`,
    transformOrigin: zoomOk ? undefined : '0 0',
    width: `${fit.w / fit.scale}px`,
    height: `${fit.h / fit.scale}px`,
  } as any) : undefined;

  /* ---------- render ---------- */

  if (!ready) {
    return (
      <div class="mob-boot" style={fitStyle}>
        <img src="./app-icon.svg" alt="" class="mob-boot-logo" onError={(e) => { (e.currentTarget as HTMLImageElement).style.display = 'none'; }} />
        <div class="mob-boot-name">肥牛文本</div>
        <div class="mob-boot-sub">{bootErr ? <span class="err">{bootErr}</span> : <><span class="spinner sm" /> 正在连接后端…</>}</div>
      </div>
    );
  }

  const isText = !!meta && !meta.binary && !loadErr;
  const title = meta?.name || (path ? basename(path) : '肥牛文本');
  const docPath = meta?.path || path;
  const encodingText = encodingOverride ? encodingOptionLabel(encodingOverride) : (meta?.encodingName || meta?.encoding?.toUpperCase() || 'UTF-8');
  const showToolbar = isText && !!meta && !loadingDoc && !loadErr;
  const sheetOpen = !!(pickerOpen || optionSheet || newDialog);
  const browseName = browseDir === '/' ? '根目录' : (basename(browseDir) || browseDir);
  const parentName = (p: string) => { const d = dirname(p); return d === '/' ? '/' : (basename(d) || d); };

  return (
    <div class={`mob-app${editing ? ' is-editing' : ''}`} style={fitStyle}
      onTouchStart={onPullTouchStart} onTouchMove={onPullTouchMove} onTouchEnd={onPullTouchEnd} onTouchCancel={onPullTouchEnd}>
      {isText && queryOpen ? (
        <header class="mob-bar mob-bar-find">
          <button class="mob-btn icon" title="关闭查找" aria-label="关闭查找" onClick={closeFind}><Icon name="arrowLeft" size={19} /></button>
          <div class="mob-find-input mob-header-search">
            <Icon name="search" size={16} />
            <input ref={findInputRef} type="search" placeholder="查找…" value={query} spellcheck={false} autocomplete="off"
              onInput={(e) => setQuery((e.target as HTMLInputElement).value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') { e.preventDefault(); if (searchData.total) jumpToMatch(matchIdx + ((e as any).shiftKey ? -1 : 1)); }
                else if (e.key === 'Escape') { e.preventDefault(); closeFind(); }
              }} />
            {query && <button class="mob-find-clear" title="清空查找" aria-label="清空查找" onClick={() => setQuery('')}><Icon name="close" size={14} /></button>}
          </div>
          {query && <span class="mob-find-count">{searchData.total ? `${matchIdx + 1}/${searchData.total}${searchData.capped ? '+' : ''}` : '无匹配'}</span>}
          <button class="mob-btn icon" title="上一处" aria-label="上一处" disabled={!searchData.total} onClick={() => jumpToMatch(matchIdx - 1)}><Icon name="arrowUp" size={18} /></button>
          <button class="mob-btn icon" title="下一处" aria-label="下一处" disabled={!searchData.total} onClick={() => jumpToMatch(matchIdx + 1)}><Icon name="arrowDown" size={18} /></button>
        </header>
      ) : (
        <header class="mob-bar">
          <button class="mob-btn" title="选择文件" onClick={openPicker}><Icon name="folder" size={18} /><span>文件</span></button>
          <div class="mob-bar-title">
            {meta && <FileIcon name={title} path={docPath} size={15} />}
            <span class="mob-fname" title={docPath || title}>{title}</span>
            {editing && dirty && <span class="mob-chip dirty">未保存</span>}
            {editing && saving && <span class="mob-chip">保存中</span>}
          </div>
          {isText && (
            <>
              <button class="mob-btn icon" title="文件内查找" aria-label="查找" onClick={() => setQueryOpen(true)}><Icon name="search" size={18} /></button>
              {!editing && <button class="mob-btn primary mob-edit-btn" title={canEdit ? '编辑' : '当前文件不可编辑'} aria-label="编辑" disabled={!canEdit} onClick={startEdit}><Icon name="rename" size={18} /></button>}
            </>
          )}
        </header>
      )}

      {pendingDraft && isText && !editing && (
        <div class="mob-banner draft">
          <Icon name="history" size={15} />
          <span>发现未保存的草稿（{fmtDateTime(pendingDraft.savedAt)}）</span>
          <button class="mob-btn sm primary" onClick={() => { setDraftText(pendingDraft.text); setDirty(pendingDraft.text !== text); setPendingDraft(null); setEditing(true); window.setTimeout(() => editorRef.current?.focus(), 60); }}>恢复</button>
          <button class="mob-btn sm" onClick={() => setPendingDraft(null)}>忽略</button>
        </div>
      )}

      {toast && <div class={`mob-toast${sheetOpen ? ' is-sheet' : (showToolbar ? ' above-toolbar' : '')}`} role="status">{toast}</div>}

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
            <div class={`mob-edit-stage${editHlActive ? ' has-hl' : ''}`}>
              <div class="mob-edit-hl" aria-hidden="true">
                <div class="mob-edit-hl-inner" ref={editHlInnerRef}>
                  {editHl && editHl.lines.map((html, i) => (
                    <div key={i} class="mob-hl-line" dangerouslySetInnerHTML={{ __html: html }} />
                  ))}
                </div>
              </div>
              <textarea ref={editorRef} class="mob-textarea" value={draftText} spellcheck={false} autocomplete="off" autocapitalize="off" wrap="soft"
                onScroll={(e) => {
                  const ta = e.currentTarget as HTMLTextAreaElement;
                  const inner = editHlInnerRef.current;
                  if (inner) inner.style.transform = `translateY(${-ta.scrollTop}px)`;
                }}
                onInput={(e) => { const v = (e.target as HTMLTextAreaElement).value; setDraftText(v); setDirty(v !== text); }} />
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
          <div class="mob-reader" ref={readerRef}>
            <div class={`mob-ptr${refreshing ? ' refreshing' : ''}`} style={{ height: refreshing ? '44px' : `${pullDist}px` }}>
              {refreshing
                ? <><span class="spinner sm" /> <span>正在刷新…</span></>
                : pullDist > 0
                  ? <><Icon name="chevronD" size={15} cls={`mob-ptr-arrow${pullDist >= 56 ? ' flip' : ''}`} /> <span>{pullDist >= 56 ? '松开刷新' : '下拉刷新'}</span></>
                  : null}
            </div>
            <div class="mob-code" role="document" aria-label={title} ref={codeRef}>
              {lines.length === 0 && <div class="mob-empty-line">（空文件）</div>}
              {lines.slice(0, visibleCount).map((line, li) => (
                <div key={li} class="mob-line">
                  <span class="mob-ln" aria-hidden="true">{li + 1}</span>
                  {query && searchData.total
                    ? <span class="mob-lc">{renderLine(line, li)}</span>
                    : hlLines && hlLines[li] !== undefined
                      ? <span class="mob-lc" dangerouslySetInnerHTML={{ __html: hlLines[li] || ' ' }} />
                      : <span class="mob-lc">{renderLine(line, li)}</span>}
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

      {showToolbar && meta && (
        <footer class="mob-toolbar">
          <button class="mob-tool-btn" title="选择语法高亮" onClick={() => { setOptionFilter(''); setOptionSheet('lang'); }}>
            <Icon name="code" size={16} />
            <span class="mob-tool-label"><span class="mob-tool-key">语法</span><span class="mob-tool-val">{effectiveLang?.name || '纯文本'}</span></span>
          </button>
          <button class="mob-tool-btn" title="选择文件编码" onClick={() => { setOptionFilter(''); setOptionSheet('enc'); }}>
            <Icon name="sliders" size={16} />
            <span class="mob-tool-label"><span class="mob-tool-key">编码</span><span class="mob-tool-val">{encodingText}</span></span>
          </button>
          {editing ? (
            <>
              <div class="flex1" />
              <button class="mob-btn" onClick={cancelEdit} disabled={saving}>取消</button>
              <button class="mob-btn primary" onClick={() => void saveFile(false)} disabled={saving || !dirty}>{saving ? '保存中…' : '保存'}</button>
            </>
          ) : (
            <>
              <div class="flex1" />
              <span class="mob-tool-size" title="文件大小">{fmtBytes(meta.size || 0)}{meta.readonly ? ' · 只读' : (!canEdit ? ' · 仅预览' : '')}</span>
            </>
          )}
        </footer>
      )}

      {optionSheet && (
        <div class="mob-drawer-backdrop" onClick={(e) => { if (e.target === e.currentTarget) setOptionSheet(null); }}>
          <div class={`mob-drawer mob-option-sheet${optionSheet === 'enc' ? ' is-enc' : ''}`} role="dialog" aria-label={optionSheet === 'lang' ? '语法高亮' : '文件编码'}>
            <div class="mob-sheet-handle" aria-hidden="true" />
            <div class="mob-drawer-head">
              <span class="mob-drawer-title">{optionSheet === 'lang' ? '语法高亮' : '文件编码'}</span>
              <button class="mob-btn icon" title="关闭" onClick={() => setOptionSheet(null)}><Icon name="close" size={18} /></button>
            </div>
            {optionSheet === 'lang' ? (
              <>
                <div class="mob-find-input mob-picker-filter">
                  <Icon name="search" size={15} />
                  <input type="search" placeholder="筛选语言…" value={optionFilter} spellcheck={false} autocomplete="off"
                    onInput={(e) => setOptionFilter((e.target as HTMLInputElement).value)} />
                  {optionFilter && <button class="mob-find-clear" title="清空" onClick={() => setOptionFilter('')}><Icon name="close" size={13} /></button>}
                </div>
                <div class="mob-browse">
                  <button class={`mob-row mob-option-row${!langOverride ? ' on' : ''}`} onClick={() => chooseLang(null)}>
                    <span class="mob-option-main">
                      <span class="mob-row-name">自动检测</span>
                      <span class="mob-option-sub">按文件名 / 扩展名 / 首行：{getMobileLang(detectMobileLang(langFileName, lines[0] || ''))?.name || '纯文本'}</span>
                    </span>
                    {!langOverride && <Icon name="check" size={18} />}
                  </button>
                  {filteredLangOptions.map((l) => (
                    <button key={l.id} class={`mob-row mob-option-row${langOverride === l.id ? ' on' : ''}`} onClick={() => chooseLang(l.id)}>
                      <span class="mob-option-main">
                        <span class="mob-row-name">{l.name}</span>
                        <span class="mob-option-sub">{l.exts.length ? l.exts.slice(0, 5).map((e) => '.' + e).join(' ') : '无语法高亮'}</span>
                      </span>
                      {langOverride === l.id && <Icon name="check" size={18} />}
                    </button>
                  ))}
                  {filteredLangOptions.length === 0 && <div class="mob-empty">没有匹配的语言</div>}
                </div>
              </>
            ) : (
              <>
                <div class="mob-option-note">选择后会按该编码重新读取文件；保存时也使用该编码。</div>
                <div class="mob-browse">
                  {ENCODINGS.map((e) => {
                    const selected = e.id === 'auto' ? !encodingOverride : encodingOverride === e.id;
                    return (
                      <button key={e.id} class={`mob-row mob-option-row${selected ? ' on' : ''}`} onClick={() => pickEncoding(e.id)}>
                        <span class="mob-option-main">
                          <span class="mob-row-name">{e.name}</span>
                          {e.desc && <span class="mob-option-sub">{e.desc}</span>}
                        </span>
                        {selected && <Icon name="check" size={18} />}
                      </button>
                    );
                  })}
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {pickerOpen && (
        <div class="mob-drawer-backdrop" onClick={(e) => { if (e.target === e.currentTarget) setPickerOpen(false); }}>
          <div class="mob-drawer" role="dialog" aria-label="选择文件">
            <div class="mob-sheet-handle" aria-hidden="true" />
            <div class="mob-drawer-head">
              <span class="mob-drawer-title">选择文件</span>
              <button class="mob-btn icon" title="关闭" aria-label="关闭" onClick={() => setPickerOpen(false)}><Icon name="close" size={18} /></button>
            </div>
            <div class="mob-roots">
              {roots.slice(0, 8).map((r) => (
                <button key={r.path} class={`mob-chip-btn${browseDir === r.path ? ' on' : ''}`} title={r.path} onClick={() => setBrowseDir(r.path)}>{r.name}</button>
              ))}
            </div>
            <div class="mob-pick-tabs" role="tablist" aria-label="文件来源">
              <button class={browseTab === 'dir' ? 'on' : ''} role="tab" aria-selected={browseTab === 'dir'} onClick={() => { setBrowseTab('dir'); setBrowseFilter(''); }}>当前文件夹</button>
              <button class={browseTab === 'recent' ? 'on' : ''} role="tab" aria-selected={browseTab === 'recent'} onClick={() => { setBrowseTab('recent'); setBrowseFilter(''); }}>最近打开</button>
            </div>
            {browseTab === 'dir' ? (
              <>
                <div class="mob-dirbar">
                  <button class="mob-btn sm" title="上级文件夹" disabled={browseDir === '/' || roots.some((r) => r.path === browseDir)} onClick={() => setBrowseDir(dirname(browseDir))}><Icon name="arrowUp" size={14} /><span>上级</span></button>
                  <div class="mob-dirinfo" title={browseDir}>
                    <span class="mob-dirname">{browseName}</span>
                    <span class="mob-dirpath mono">{browseDir}</span>
                  </div>
                  <button class="mob-btn sm" title="刷新当前文件夹" aria-label="刷新当前文件夹" onClick={() => loadBrowseDir(browseDir)}><Icon name="refresh" size={15} /></button>
                </div>
                <div class="mob-find-input mob-picker-filter">
                  <Icon name="search" size={15} />
                  <input type="search" placeholder="筛选当前文件夹…" value={browseFilter} spellcheck={false} autocomplete="off"
                    onInput={(e) => setBrowseFilter((e.target as HTMLInputElement).value)} />
                  {browseFilter && <button class="mob-find-clear" title="清空" aria-label="清空筛选" onClick={() => setBrowseFilter('')}><Icon name="close" size={14} /></button>}
                </div>
              </>
            ) : (
              <div class="mob-find-input mob-picker-filter">
                <Icon name="search" size={15} />
                <input type="search" placeholder="筛选最近打开…" value={browseFilter} spellcheck={false} autocomplete="off"
                  onInput={(e) => setBrowseFilter((e.target as HTMLInputElement).value)} />
                {browseFilter && <button class="mob-find-clear" title="清空" aria-label="清空筛选" onClick={() => setBrowseFilter('')}><Icon name="close" size={14} /></button>}
              </div>
            )}
            <div class="mob-browse">
              {browseTab === 'dir' ? (
                <>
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
                        <span class="mob-row-sub">{isDir ? '' : fmtBytes(en.size)}</span>
                        {isDir && <Icon name="chevronR" size={14} />}
                      </button>
                    );
                  })}
                </>
              ) : (
                <>
                  {filteredRecent.length === 0 && <div class="mob-empty">{browseFilter ? '没有匹配的最近文件' : '暂无最近打开的文件'}</div>}
                  {filteredRecent.map((p) => (
                    <button key={`r:${p}`} class="mob-row" title={p} onClick={() => pickFile(p)}>
                      <FileIcon name={basename(p)} path={p} size={17} />
                      <span class="mob-row-name">{basename(p)}</span>
                      <span class="mob-row-sub">{parentName(p)}</span>
                      <Icon name="chevronR" size={14} />
                    </button>
                  ))}
                </>
              )}
            </div>
            {browseTab === 'dir' && (
              <div class="mob-picker-acts">
                <button class="mob-btn" title="在当前文件夹新建文件" onClick={() => openNewDialog('file')}><Icon name="fileplus" size={16} /><span>新建文件</span></button>
                <button class="mob-btn" title="在当前文件夹新建文件夹" onClick={() => openNewDialog('folder')}><Icon name="folderplus" size={16} /><span>新建文件夹</span></button>
              </div>
            )}
          </div>
        </div>
      )}

      {newDialog && (
        <div class="mob-new-backdrop" onClick={(e) => { if (e.target === e.currentTarget && !newBusy) setNewDialog(null); }}>
          <div class="mob-newcard" role="dialog" aria-modal="true" aria-label={newDialog === 'file' ? '新建文件' : '新建文件夹'}>
            <div class="mob-newcard-head">
              <span class="mob-newcard-ico"><Icon name={newDialog === 'file' ? 'fileplus' : 'folderplus'} size={18} /></span>
              <div class="mob-newcard-titles">
                <div class="mob-newcard-title">{newDialog === 'file' ? '新建文件' : '新建文件夹'}</div>
                <div class="mob-newcard-dir" title={browseDir}><Icon name="folder" size={12} /><span>{browseDir}</span></div>
              </div>
            </div>
            <div class={`mob-find-input mob-newcard-input${newErr ? ' err' : ''}`}>
              <Icon name={newDialog === 'file' ? 'fileplus' : 'folderplus'} size={15} />
              <input ref={newInputRef} type="text" value={newName} spellcheck={false} autocomplete="off" autocapitalize="off"
                placeholder={newDialog === 'file' ? '输入文件名…' : '输入文件夹名…'}
                onInput={(e) => { setNewName((e.target as HTMLInputElement).value); if (newErr) setNewErr(null); }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !(e as any).isComposing) { e.preventDefault(); void submitNewEntry(); }
                  else if (e.key === 'Escape' && !newBusy) { e.preventDefault(); setNewDialog(null); }
                }} />
            </div>
            {newErr && <div class="mob-newcard-err"><Icon name="warn" size={13} /><span>{newErr}</span></div>}
            <div class="mob-newcard-acts">
              <button class="mob-btn" disabled={newBusy} onClick={() => setNewDialog(null)}>取消</button>
              <button class="mob-btn primary" disabled={newBusy || !newName.trim()} onClick={() => void submitNewEntry()}>{newBusy ? '创建中…' : '创建'}</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
