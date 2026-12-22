import { useEffect, useRef, useState, useCallback } from 'preact/hooks';
import { api as apiClient, errorMessage, ApiError, basePath } from './api';
import { encodingLabel } from './components/StatusBar';
import type { Entry, Settings, TabSession, Eol, LayoutNode, Sysinfo } from './types';
import { DEFAULT_SETTINGS } from './types';
import type { DocModel, GiantPageState, GiantSearchState } from './model/doc';
import { createEmptyDoc, detectIndentation, canPreviewDocument } from './model/doc';
import { newGroup, splitLeaf, removeLeaf, pruneLayout, isValidLayout, allGroupIds, type GroupState } from './model/groups';
import { BUILTIN_THEMES, applyThemeVars, withCustomThemes, type ThemeDefinition } from './themes';
import { EditorController } from './editor/controller';
import { detectLanguage, getLang, type LangInfo } from './editor/languages';
import { validateText, formatText, minifyJson } from './format';
import { compileSearch, findMatchesWithRegex } from './editor/search';
import { imageExtForFile, pastedImageName, encodeMarkdownPath } from './editor/pasteImage';
import { setIconTheme, preloadIconTheme } from './icons';
import { emit } from './bus';
import { keyEventToString, normalizeKeyString, COMMANDS } from './keys';
import { canonicalEncodingId } from './encodings';
import { base64Encode, base64Decode, urlEncode, urlDecode, jsonEscape, jsonUnescape, timestampToDate, dateToTimestamp, sha1Hex, sha256Hex, makeUuid, formatLocalDateTime, jsonToYaml, yamlToJson } from './textTools';
import { sanitizeSnippets, snippetApplies } from './snippets';
import { uid, basename, dirname, joinPath, isInside, relativePath, naturalCompare, fmtBytes, matchFilter } from './util';
import type {
  ModalState, PickerKind, SearchState, NavEntry, ToastItem, DiffSpec, OpenDocOptions, SearchFileResult, SearchHitResult,
} from './commands';

export interface AppState {
  ready: boolean;
  sysinfo: Sysinfo | null;
  settings: Settings;
  docs: Map<string, DocModel>;
  groups: GroupState[];
  layout: LayoutNode;
  activeGroup: string;
  closedTabs: TabSession[];
  // tree
  treeRoot: string;
  roots: { name: string; path: string }[];
  tree: Map<string, Entry[]>;
  treeLoaded: Set<string>;
  treeExpanded: Set<string>;
  treeSelected: Set<string>;
  treeAnchor: string | null;
  treeFilter: string;
  treeScrollTop: number;
  treeScrollLeft: number;
  treeLoading: Set<string>;
  treeError: string | null;
  inlineEdit: { mode: 'rename' | 'newFile' | 'newFolder'; path?: string; dir?: string; value?: string } | null;
  // ui
  theme: ThemeDefinition;
  sidebarOpen: boolean;
  sidebarPanel: string;
  sidebarWidth: number;
  previewWidth: number;
  narrow: boolean;
  mobile: boolean;
  width: number;
  modal: ModalState | null;
  ctxMenu: { x: number; y: number; items: import('./commands').CtxMenuItem[] } | null;
  toasts: ToastItem[];
  search: SearchState;
  clipboard: { paths: string[]; cut: boolean } | null;
  // per-doc transient
  saveState: 'saved' | 'saving' | 'unsaved' | 'error';
  saveMessage: string;
  imageInfo: { width: number; height: number } | null;
  // per-tab view states
  findUi: { open: boolean; replace: boolean; query: string; replacement: string; caseSensitive: boolean; wholeWord: boolean; regex: boolean; preserveCase: boolean; total: number; index: number; error: string | null; truncated: boolean; inSelection: boolean; matchWholeWord: boolean };
  historyStack: NavEntry[];
  historyIndex: number;
  treeTick: number;
  focusTick: number;
  settingsRev: number;
  diagnostics: Map<string, { line: number; column: number; message: string; severity: 'error' | 'warning' }[]>;
  draftRecovered: number;
  treeDirMtime: Map<string, number>;
  tailTick: number;
  sidebarVisible: boolean;
  paletteOpen: boolean;
  paletteMode: 'files' | 'commands' | 'snippets' | '';
  settingsTab: string;
  lastOpenDir: string;
  trashCount: number;
  root: string;
}

export interface AppSnapshot {
  sysinfo: Sysinfo | null;
}

interface ControllerEntry {
  ctrl: EditorController;
  unsubs: (() => void)[];
}

export function useApp() {
  // Mutable app state kept in a ref; a version counter triggers re-render.
  const stateRef = useRef<AppState | null>(null);
  const [, setTick] = useState(0);
  const tickRef = useRef(0);
  const force = useCallback(() => { tickRef.current++; setTick(tickRef.current); }, []);
  const controllers = useRef(new Map<string, ControllerEntry>()).current;
  const timers = useRef<Record<string, number>>({}).current;
  const booted = useRef(false);
  const settingsSaveTimer = useRef<number | undefined>(undefined);
  const sessionSaveTimer = useRef<number | undefined>(undefined);
  const draftTimers = useRef(new Map<string, number>()).current;
  const diagTimers = useRef(new Map<string, number>()).current;
  const chordRef = useRef<{ first: string | null; at: number }>({ first: null, at: 0 });
  const keymapRef = useRef<Map<string, string>>(new Map());
  const findingRef = useRef<Map<string, { query: string; replacement: string; caseSensitive: boolean; wholeWord: boolean; regex: boolean; preserveCase: boolean; inSelection: boolean }>>(new Map());
  const diffHosts = useRef(new Map<string, { cleanup: () => void }>()).current;
  const externalCheckBusy = useRef(false);
  const onWarnedExternal = useRef(new Set<string>()).current;
  const tailAppending = useRef(new Set<string>()).current;
  const giantSeq = useRef(new Map<string, number>()).current;

  if (!stateRef.current) {
    const initialSettings: Settings = JSON.parse(JSON.stringify(DEFAULT_SETTINGS));
    stateRef.current = {
      ready: false, sysinfo: null, settings: initialSettings, docs: new Map(), groups: [newGroup('g1')],
      layout: { type: 'leaf', groupId: 'g1' }, activeGroup: 'g1', closedTabs: [],
      treeRoot: '/', roots: [], tree: new Map(), treeLoaded: new Set(), treeExpanded: new Set(), treeSelected: new Set(), treeAnchor: null, treeFilter: '',
      treeScrollTop: 0, treeScrollLeft: 0, treeLoading: new Set(), treeError: null, inlineEdit: null,
      theme: BUILTIN_THEMES[0], sidebarOpen: true, sidebarPanel: 'files', sidebarWidth: 248, previewWidth: 0.4, narrow: false, mobile: false, width: window.innerWidth,
      modal: null, ctxMenu: null, toasts: [], clipboard: null,
      search: {
        mode: 'open', query: '', replacement: '', showReplace: false, caseSensitive: false, wholeWord: false, regex: false, preserveCase: false,
        include: '', exclude: '', useIgnoreFiles: true, showDetails: false, results: [], running: false, done: false, totalMatches: 0,
        filesScanned: 0, filesWithMatches: 0, truncated: false, error: null, selectedHit: null, collapsedFiles: new Set(), abort: null, historyIndex: -1, replaceHistoryIndex: -1, fullAckKey: null,
      },
      saveState: 'saved', saveMessage: '', imageInfo: null,
      findUi: { open: false, replace: false, query: '', replacement: '', caseSensitive: false, wholeWord: false, regex: false, preserveCase: false, total: 0, index: -1, error: null, truncated: false, inSelection: false, matchWholeWord: false },
      historyStack: [], historyIndex: -1, treeTick: 0, focusTick: 0, settingsRev: 0, diagnostics: new Map(), draftRecovered: 0, treeDirMtime: new Map(),
      tailTick: 0, sidebarVisible: true, paletteOpen: false, paletteMode: '', settingsTab: 'appearance', lastOpenDir: '/', trashCount: 0, root: '/',
    };
  }
  const S = stateRef.current;

  /* ======================= helpers ======================= */

  const activeGroup = (): GroupState => S.groups.find((g) => g.id === S.activeGroup) || S.groups[0];
  const groupById = (id: string) => S.groups.find((g) => g.id === id);
  const activeTabOf = (g?: GroupState): TabSession | undefined => { const gr = g || activeGroup(); return gr?.tabs[gr.activeTab]; };
  const docKeyOfTab = (t: TabSession): string => t.untitled ? (t.path && !t.path.startsWith('/') ? t.path : 'untitled:' + (t.untitledName || 'Untitled')) : t.path;
  const activeDoc = (): DocModel | null => { const t = activeTabOf(); return t ? S.docs.get(docKeyOfTab(t)) || null : null; };
  const activeController = (): ControllerEntry | null => { const d = activeDoc(); return d ? controllers.get(d.key) || null : null; };

  const notify = (message: string, kind: ToastItem['kind'] = 'info', opts: { detail?: string; actionLabel?: string; onAction?: () => void | Promise<void>; sticky?: boolean; timeout?: number } = {}): number => {
    const id = ++toastSeq;
    const item: ToastItem = { id, kind, message, detail: opts.detail, actionLabel: opts.actionLabel, onAction: opts.onAction, sticky: opts.sticky || !!opts.actionLabel, createdAt: Date.now() };
    S.toasts = [item, ...S.toasts].slice(0, 50);
    force();
    if (!item.sticky) {
      const t = window.setTimeout(() => closeToast(id), opts.timeout ?? (kind === 'error' ? 8000 : kind === 'warn' ? 5000 : 3500));
      timers['toast' + id] = t;
    }
    return id;
  };
  const updateToast = (id: number, patch: Partial<ToastItem>) => { const t = S.toasts.find((x) => x.id === id); if (t) { Object.assign(t, patch); force(); } };
  const closeToast = (id: number) => {
    const t = timers['toast' + id]; if (t) { window.clearTimeout(t); delete timers['toast' + id]; }
    S.toasts = S.toasts.filter((x) => x.id !== id); force();
  };
  const openModal = (m: ModalState) => { S.modal = m; force(); };
  const closeModal = () => { const m = S.modal; S.modal = null; if (m?.type === 'unsaved') m.resolve('cancel'); else if (m?.type === 'confirm') m.resolve('cancel'); force(); };
  const showContextMenu = (x: number, y: number, items: import('./commands').CtxMenuItem[]) => { S.ctxMenu = { x, y, items }; force(); };
  const closeContextMenu = () => { if (S.ctxMenu) { S.ctxMenu = null; force(); } };

  /* ======================= settings ======================= */

  const flushSettings = () => {
    if (settingsSaveTimer.current) { window.clearTimeout(settingsSaveTimer.current); settingsSaveTimer.current = undefined; }
    apiClient.putSettings({ ...S.settings }).catch(() => { /* ignore */ });
  };
  const persistSettings = (delay = 350) => {
    if (settingsSaveTimer.current) window.clearTimeout(settingsSaveTimer.current);
    settingsSaveTimer.current = window.setTimeout(flushSettings, delay);
  };

  const activeTheme = (id?: string): ThemeDefinition => {
    const all = withCustomThemes(S.settings.customThemes || []);
    const want = id || S.theme.id;
    return all.find((t) => t.id === want) || all[0];
  };

  const applyTheme = (t: ThemeDefinition) => {
    S.theme = t;
    applyThemeVars(t);
    applyEditorCssVars();
    controllers.forEach((e) => e.ctrl.applyTheme(t));
  };
  const applyEditorCssVars = () => {
    const r = document.documentElement.style;
    r.setProperty('--editor-fs', `${S.settings.fontSize}px`);
    r.setProperty('--editor-lh', `${S.settings.lineHeight}px`);
    r.setProperty('--editor-ff', S.settings.fontFamily);
    r.setProperty('--editor-ls', `${S.settings.editorLetterSpacing || 0}px`);
    r.setProperty('--sidebar-w', `${S.sidebarWidth}px`);
    const root = document.documentElement;
    root.dataset.density = S.settings.uiDensity || 'comfortable';
    root.dataset.reduceMotion = S.settings.reduceMotion ? '1' : '0';
  };
  const resolveTheme = () => {
    const st = S.settings;
    const prefersDark = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
    const dark = st.appearance === 'dark' || (st.appearance === 'system' && prefersDark);
    return activeTheme(dark ? st.darkTheme : st.lightTheme);
  };

  const applySettings = (patch: Partial<Settings>, opts: { persist?: boolean; silent?: boolean } = {}) => {
    Object.assign(S.settings, patch);
    if (opts.persist !== false) persistSettings();
    // theme / appearance
    if ('appearance' in patch || 'darkTheme' in patch || 'lightTheme' in patch || 'customThemes' in patch) {
      const t = resolveTheme();
      if (t.id !== S.theme.id) applyTheme(t);
    }
    if ('fileIconTheme' in patch) {
      void setIconTheme(S.settings.fileIconTheme).then(() => force());
    }
    if ('treeSort' in patch || 'foldersFirst' in patch || 'showHidden' in patch) {
      // re-sort cached dirs
      for (const [dir, entries] of S.tree) S.tree.set(dir, sortEntries(entries));
      if ('showHidden' in patch) refreshTree();
      force();
    }
    if ('favorites' in patch) { force(); }
    S.settingsRev++;
    applyEditorCssVars();
    controllers.forEach((e) => { if (!e.ctrl.destroyed) e.ctrl.applySettings(S.settings); });
    force();
  };

  /* ======================= theme ======================= */

  const setTheme = (id: string) => {
    const all = withCustomThemes(S.settings.customThemes || []);
    const t = all.find((x) => x.id === id);
    if (!t) return;
    const patch: Partial<Settings> = t.type === 'dark' ? { darkTheme: id } : { lightTheme: id };
    // if appearance is 'system' and the theme type differs from current mode, switch appearance too
    if (S.settings.appearance === 'system') {
      const prefersDark = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
      if ((t.type === 'dark') !== prefersDark) patch.appearance = t.type;
    }
    applySettings(patch, { persist: true });
    applyTheme(t);
    const prefix = t.type === 'dark' ? '暗色' : '亮色';
    notify(`已切换主题：${t.name}（${prefix}）`, 'info', { timeout: 1800 });
  };

  /* ======================= session ======================= */

  const buildSession = () => {
    const groupsOut = S.groups.map((g) => ({
      id: g.id,
      tabs: g.tabs.filter((t) => {
        if (t.diff) return false;
        const key = docKeyOfTab(t);
        const d = S.docs.get(key);
        if (t.external && !t.pinned && !(d && d.dirty)) return false;
        return true;
      }).map((t) => {
        const key = docKeyOfTab(t);
        const d = S.docs.get(key);
        const ce = controllers.get(key);
        const cur = ce && !ce.ctrl.destroyed ? ce.ctrl.getCursor() : null;
        if (t.untitled) {
          return {
            path: '', untitled: true, untitledName: t.untitledName || d?.name || 'Untitled',
            cursor: cur ? { line: cur.line, ch: cur.ch } : t.cursor,
            scrollTop: ce && !ce.ctrl.destroyed ? ce.ctrl.getScrollTop() : t.scrollTop,
            encoding: d?.encoding || t.encoding, eol: d?.eol || t.eol,
            languageOverride: d?.languageOverride ?? t.languageOverride, pinned: t.pinned,
          };
        }
        return {
          path: t.path, cursor: cur ? { line: cur.line, ch: cur.ch } : t.cursor,
          scrollTop: ce && !ce.ctrl.destroyed ? ce.ctrl.getScrollTop() : t.scrollTop,
          encoding: d?.encoding || t.encoding, bom: d?.bom ?? t.bom, eol: d?.eol || t.eol,
          encodingManual: d?.encodingManual ?? t.encodingManual, eolManual: d?.eolManual ?? t.eolManual,
          languageOverride: d?.languageOverride ?? t.languageOverride, pinned: t.pinned, external: false,
          folded: ce && !ce.ctrl.destroyed ? ce.ctrl.getFolded() : t.folded, wordWrap: d?.wrapOverride ?? t.wordWrap ?? null,
          giantOffset: d?.giant ? d.giant.offset : undefined,
        };
      }),
      activeTab: g.activeTab,
      preview: { enabled: g.preview.enabled, width: g.preview.width },
    }));
    return {
      schema: 2, layout: S.layout, groups: groupsOut, activeGroup: S.activeGroup,
      closedTabs: S.closedTabs.slice(0, 20).map((t) => ({ path: t.path, cursor: t.cursor, scrollTop: t.scrollTop, encoding: t.encoding, eol: t.eol, pinned: t.pinned, languageOverride: t.languageOverride })),
      sidebar: { open: S.sidebarOpen, width: S.sidebarWidth, panel: S.sidebarPanel, root: S.treeRoot, expanded: [...S.treeExpanded], scrollTop: S.treeScrollTop, scrollLeft: S.treeScrollLeft },
      preview: { width: S.previewWidth, narrowMode: 'edit' },
      recent: S.settings.recent || [],
    };
  };

  const saveSessionNow = () => {
    if (!S.ready) return;
    if (sessionSaveTimer.current) { window.clearTimeout(sessionSaveTimer.current); sessionSaveTimer.current = undefined; }
    try { apiClient.putSession(buildSession()).catch(() => {}); } catch { /* ignore */ }
  };
  const scheduleSessionSave = () => {
    if (!S.ready) return;
    if (sessionSaveTimer.current) window.clearTimeout(sessionSaveTimer.current);
    sessionSaveTimer.current = window.setTimeout(() => { sessionSaveTimer.current = undefined; saveSessionNow(); }, 900);
  };

  /* ======================= documents ======================= */

  const langForDoc = (d: DocModel, firstLine = ''): LangInfo => {
    if (d.languageOverride) {
      const l = getLang(d.languageOverride);
      if (l) return l;
    }
    return detectLanguage(d.untitled ? d.name : basename(d.name), firstLine, S.settings.languageOverrides || {});
  };

  const classifySize = (size: number): DocModel['largeMode'] => {
    const st = S.settings;
    const maxFull = S.sysinfo?.maxFullReadBytes ?? 64 * 1024 * 1024;
    const editable = Math.min(st.editableLimitBytes && st.editableLimitBytes > 0 ? st.editableLimitBytes : maxFull, maxFull);
    if (size > editable) return 'giant';
    const huge = Math.max(st.hugeThresholdBytes || 0, st.largeThresholdBytes || 0);
    if (huge > 0 && size >= Math.min(huge, editable)) return 'huge';
    if (st.largeThresholdBytes > 0 && size >= st.largeThresholdBytes) return 'large';
    return 'normal';
  };

  const applyIndentDetection = (d: DocModel) => {
    if (d.indentManual) return;
    const st = S.settings;
    if (st.detectIndentation) {
      const det = detectIndentation(d.text, st.tabSize || 4);
      d.tabSize = det.tabSize; d.insertSpaces = det.insertSpaces;
    } else {
      d.tabSize = st.tabSize || 4; d.insertSpaces = true;
    }
  };

  /* ======================= giant file paged viewer ======================= */

  const giantEncodingParam = (d: DocModel, encOverride?: string): string | undefined => {
    if (encOverride === 'auto') return undefined;
    if (encOverride) return encOverride;
    return d.encodingManual ? d.encoding : undefined;
  };

  const cancelGiantSearch = (d: DocModel) => {
    const gs = d.giant;
    if (gs?.search?.abort) { try { gs.search.abort.abort(); } catch { /* ignore */ } gs.search.abort = null; }
    if (gs?.search) gs.search.running = false;
  };

  const initGiantState = (_d?: DocModel): GiantPageState => ({
    offset: 0, end: 0, firstLine: 1, lastLine: 1, totalLines: 0, eof: false, truncatedLine: false, partialStart: false,
    loading: false, error: null, targetLine: null, targetColumn: null, targetMatchLen: null, activeHitLine: null,
    searchOpen: false,
    searchOpts: {
      query: S.findUi.query || '', regex: S.findUi.regex, caseSensitive: S.findUi.caseSensitive, wholeWord: S.findUi.wholeWord,
    },
    search: null,
  });

  const giantApplyTarget = (d: DocModel) => {
    const gs = d.giant;
    if (!gs || gs.targetLine == null) return;
    const ce = controllers.get(d.key);
    const c = ce && !ce.ctrl.destroyed ? ce.ctrl : null;
    if (!c) return;
    try {
      const local = Math.max(1, Math.min(c.view.state.doc.lines, gs.targetLine - gs.firstLine + 1));
      c.revealLine(local, (gs.targetColumn ?? 0) + 1, gs.targetMatchLen ?? 0);
      gs.targetLine = null; gs.targetColumn = null; gs.targetMatchLen = null;
    } catch { /* ignore */ }
  };

  const applyGiantWindow = (d: DocModel, r: Awaited<ReturnType<typeof apiClient.readRange>>, resetView = true) => {
    const gs = d.giant;
    if (!gs) return;
    d.text = r.text; d.savedText = r.text;
    d.encoding = r.encoding; d.encodingName = r.encoding; d.bom = !!r.bom;
    d.eol = (r.eol || 'lf') as Eol; d.originalEol = d.eol;
    d.size = r.size; d.totalBytes = r.size; d.mtimeMs = r.mtimeMs;
    d.loadedBytes = Math.max(0, r.end - r.offset);
    d.largeMode = 'giant'; d.truncated = true; d.readonly = true; d.dirty = false;
    d.missing = false; d.binary = false; d.image = false; d.error = null;
    gs.offset = r.offset; gs.end = r.end; gs.firstLine = r.firstLine;
    gs.lastLine = r.lastLine ?? r.firstLine; gs.totalLines = r.totalLines;
    gs.eof = r.eof; gs.truncatedLine = !!r.truncatedLine; gs.partialStart = !!r.partialStart;
    gs.loading = false; gs.error = null;
    for (const g of S.groups) for (const t of g.tabs) if (!t.diff && docKeyOfTab(t) === d.key) t.giantOffset = gs.offset;
    applyIndentDetection(d);
    const ce = controllers.get(d.key);
    const ctrl = ce && !ce.ctrl.destroyed ? ce.ctrl : null;
    if (ctrl) {
      ctrl.setText(d.text, { markClean: true });
      ctrl.setReadOnly(true);
      ctrl.setLineBase(gs.firstLine - 1);
      const firstLine = (d.text.split('\n', 1)[0] || '');
      void ctrl.loadLanguage(langForDoc(d, firstLine));
    }
    if (!resetView) return;
    if (gs.targetLine !== null) giantApplyTarget(d);
    else if (ctrl) ctrl.view.scrollDOM.scrollTop = 0;
  };

  const giantRead = async (d: DocModel, req: { offset?: number; line?: number; before?: number; targetLine?: number; targetColumn?: number; targetMatchLen?: number; encOverride?: string }): Promise<boolean> => {
    if (!d.path) return false;
    const gs = d.giant;
    if (!gs) return false;
    const seq = (giantSeq.get(d.key) || 0) + 1;
    giantSeq.set(d.key, seq);
    gs.loading = true; gs.error = null;
    if (req.targetLine !== undefined) {
      gs.targetLine = req.targetLine; gs.targetColumn = req.targetColumn ?? null; gs.targetMatchLen = req.targetMatchLen ?? null;
    } else {
      gs.targetLine = null; gs.targetColumn = null; gs.targetMatchLen = null;
    }
    force();
    try {
      const r = await apiClient.readRange(d.path, req.offset ?? 0, 1024 * 1024, giantEncodingParam(d, req.encOverride), undefined, { line: req.line, before: req.before });
      if (giantSeq.get(d.key) !== seq || S.docs.get(d.key) !== d || !d.giant) return false;
      applyGiantWindow(d, r, true);
      S.saveState = 'saved';
      scheduleSessionSave();
      force();
      return true;
    } catch (e) {
      if (giantSeq.get(d.key) !== seq || S.docs.get(d.key) !== d || !d.giant) return false;
      gs.loading = false; gs.error = errorMessage(e);
      force();
      return false;
    }
  };

  const giantNextPage = (d: DocModel | undefined = activeDoc() || undefined) => {
    if (!d?.giant || d.largeMode !== 'giant' || !d.path) return;
    if (d.giant.eof) { notify('已是最后一页', 'info', { timeout: 1400 }); return; }
    void giantRead(d, { offset: d.giant.end });
  };

  const giantPrevPage = (d: DocModel | undefined = activeDoc() || undefined) => {
    if (!d?.giant || d.largeMode !== 'giant' || !d.path) return;
    if (d.giant.offset <= 0) { notify('已是第一页', 'info', { timeout: 1400 }); return; }
    void giantRead(d, { before: d.giant.offset });
  };

  const giantFirstPage = (d: DocModel | undefined = activeDoc() || undefined) => {
    if (!d?.giant || d.largeMode !== 'giant' || !d.path) return;
    if (d.giant.offset <= 0) return;
    void giantRead(d, { offset: 0, targetLine: 1 });
  };

  const giantLastPage = (d: DocModel | undefined = activeDoc() || undefined) => {
    if (!d?.giant || d.largeMode !== 'giant' || !d.path) return;
    if (d.giant.eof) return;
    void giantRead(d, { before: d.size, targetLine: Math.max(1, d.giant.totalLines) });
  };

  const giantGotoLine = (d: DocModel | undefined, line: number, col?: number, matchLen?: number) => {
    if (!d?.giant || d.largeMode !== 'giant' || !d.path) return;
    const total = d.giant.totalLines || 1;
    const ln = Math.max(1, Math.min(total, Math.floor(line) || 1));
    if (ln >= d.giant.firstLine && ln <= d.giant.lastLine) {
      d.giant.targetLine = ln; d.giant.targetColumn = col ?? 0; d.giant.targetMatchLen = matchLen ?? 0;
      if (d.giant.search) d.giant.activeHitLine = ln;
      giantApplyTarget(d);
      force();
      return;
    }
    void giantRead(d, { line: ln, targetLine: ln, targetColumn: col ?? 0, targetMatchLen: matchLen ?? 0 });
  };

  const giantReload = (d: DocModel | undefined = activeDoc() || undefined) => {
    if (!d?.giant || d.largeMode !== 'giant' || !d.path) return;
    void giantRead(d, { offset: d.giant.offset });
  };

  const giantSetEncoding = async (d: DocModel, encId: string): Promise<boolean> => {
    if (!d.giant || d.largeMode !== 'giant' || !d.path) return false;
    if (encId === 'auto') {
      d.encodingManual = false;
      const ok = await giantRead(d, { offset: d.giant.offset, encOverride: 'auto' });
      if (ok) {
        const g = S.groups.find((x) => x.tabs.some((t) => !t.diff && docKeyOfTab(t) === d.key));
        const t = g?.tabs.find((t) => !t.diff && docKeyOfTab(t) === d.key);
        if (t) { t.encoding = d.encoding; t.encodingManual = false; }
        notify(`已恢复自动探测编码：${encodingLabel(d.encoding, d.encodingName)}`, 'info', { timeout: 2200 });
      }
      return ok;
    }
    let label = encId;
    let bomWanted: boolean | undefined;
    if (encId === 'utf-8-bom') { label = 'utf-8'; bomWanted = true; }
    const ok = await giantRead(d, { offset: d.giant.offset, encOverride: label });
    if (!ok) { notify(d.giant.error ? `读取失败：${d.giant.error}` : '读取失败', 'error'); return false; }
    d.encodingManual = true;
    if (bomWanted) d.bom = true;
    const g = S.groups.find((x) => x.tabs.some((t) => !t.diff && docKeyOfTab(t) === d.key));
    const t = g?.tabs.find((t) => !t.diff && docKeyOfTab(t) === d.key);
    if (t) { t.encoding = encId === 'utf-8-bom' ? 'utf-8' : d.encoding; t.encodingManual = true; }
    notify(`已按 ${encodingLabel(d.encoding, d.encodingName)} 重新读取当前分页`, 'success', { timeout: 2200 });
    return true;
  };

  const giantSetSearchOpen = (d: DocModel | undefined, open: boolean) => {
    if (!d?.giant) return;
    d.giant.searchOpen = open;
    if (open) {
      const f = S.findUi;
      if (!d.giant.searchOpts.query && f.query) d.giant.searchOpts.query = f.query;
      d.giant.searchOpts.caseSensitive = f.caseSensitive;
      d.giant.searchOpts.wholeWord = f.wholeWord;
      d.giant.searchOpts.regex = f.regex;
    }
    force();
  };

  const giantUpdateSearchOpts = (d: DocModel | undefined, patch: Partial<GiantPageState['searchOpts']>, run = true) => {
    if (!d?.giant) return;
    const gs = d.giant;
    gs.searchOpts = { ...gs.searchOpts, ...patch };
    S.findUi = { ...S.findUi, query: gs.searchOpts.query, caseSensitive: gs.searchOpts.caseSensitive, wholeWord: gs.searchOpts.wholeWord, regex: gs.searchOpts.regex, total: gs.search?.total ?? 0, index: -1, error: gs.search?.error ?? null, truncated: false };
    if (run) {
      const key = 'giantSearch_' + d.key;
      if (timers[key]) window.clearTimeout(timers[key]);
      timers[key] = window.setTimeout(() => { delete timers[key]; void giantRunSearch(d); }, 160);
    }
    force();
  };

  const giantRunSearch = async (d: DocModel | undefined = activeDoc() || undefined): Promise<void> => {
    if (!d?.giant || d.largeMode !== 'giant' || !d.path) return;
    const gs = d.giant;
    const opts = gs.searchOpts;
    const tkey = 'giantSearch_' + d.key;
    if (timers[tkey]) { window.clearTimeout(timers[tkey]); delete timers[tkey]; }
    cancelGiantSearch(d);
    if (!opts.query) {
      gs.search = null;
      S.findUi = { ...S.findUi, total: 0, index: -1, error: null, truncated: false };
      force();
      return;
    }
    // validate regex early with JS rules so errors match the in-editor find widget
    const compiled = compileSearch(opts.query, { caseSensitive: opts.caseSensitive, wholeWord: opts.wholeWord, regex: opts.regex });
    if (compiled.error || !compiled.re) {
      gs.search = { ...opts, running: false, done: false, hits: [], total: 0, scanned: 0, size: d.size, truncated: false, error: compiled.error || '无效的搜索表达式', abort: null };
      S.findUi = { ...S.findUi, total: 0, index: -1, error: compiled.error || '无效的搜索表达式', truncated: false };
      force();
      return;
    }
    const ac = new AbortController();
    const st: GiantSearchState = { ...opts, running: true, done: false, hits: [], total: 0, scanned: 0, size: d.size, truncated: false, error: null, abort: ac };
    gs.search = st;
    S.findUi = { ...S.findUi, open: true, total: 0, index: -1, error: null, truncated: false };
    force();
    const max = searchMaxResults();
    try {
      const url = apiClient.giantSearchUrl({ path: d.path, q: opts.query, regex: opts.regex, caseSensitive: opts.caseSensitive, wholeWord: opts.wholeWord, encoding: d.encodingManual ? d.encoding : undefined, max });
      const res = await fetch(url, { signal: ac.signal, headers: { Accept: 'application/x-ndjson' }, cache: 'no-store' });
      if (!res.ok) {
        let msg = `搜索失败（HTTP ${res.status}）`;
        try { const j = await res.json(); if (j?.error?.message) msg = j.error.message; } catch { /* ignore */ }
        throw new Error(msg);
      }
      const reader = res.body!.getReader();
      const dec = new TextDecoder('utf-8');
      let buf = '';
      let lastForce = 0;
      const handleLine = (line: string) => {
        if (d.giant?.search !== st) return;
        const s = line.trim(); if (!s) return;
        let msg: any; try { msg = JSON.parse(s); } catch { return; }
        if (msg.type === 'begin') {
          st.size = msg.size ?? st.size;
        } else if (msg.type === 'hits') {
          for (const h of msg.hits || []) st.hits.push({ line: h.line, column: h.column, endColumn: h.endColumn, lineText: h.lineText || '', matchText: h.matchText || '' });
          st.total = msg.total ?? st.hits.length;
          if (S.findUi.open && activeDoc()?.key === d.key) S.findUi = { ...S.findUi, total: st.total, index: st.hits.length ? (S.findUi.index < 0 ? 0 : S.findUi.index) : -1, truncated: false };
          const now = Date.now();
          if (now - lastForce > 80) { lastForce = now; force(); }
        } else if (msg.type === 'progress') {
          st.scanned = msg.scanned ?? st.scanned; st.size = msg.size ?? st.size;
          const now = Date.now();
          if (now - lastForce > 120) { lastForce = now; force(); }
        } else if (msg.type === 'done') {
          st.total = msg.totalMatches ?? st.hits.length; st.truncated = !!msg.truncated; st.elapsedMs = msg.elapsedMs;
          if (msg.totalLines && d.giant) { d.giant.totalLines = Math.max(d.giant.totalLines, msg.totalLines); }
          st.running = false; st.done = true; st.scanned = st.size;
          if (S.findUi.open && activeDoc()?.key === d.key) S.findUi = { ...S.findUi, total: st.total, index: giantHitIndex(d), truncated: st.truncated };
          if (opts.query.trim()) addFindHistory(opts.query);
          force();
        } else if (msg.type === 'error') {
          st.running = false; st.done = true; st.error = msg.message || '搜索失败';
          if (S.findUi.open && activeDoc()?.key === d.key) S.findUi = { ...S.findUi, error: st.error };
          force();
        }
      };
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        if (d.giant?.search !== st) return;
        buf += dec.decode(value, { stream: true });
        let idx: number;
        while ((idx = buf.indexOf('\n')) >= 0) { const line = buf.slice(0, idx); buf = buf.slice(idx + 1); handleLine(line); }
      }
      if (d.giant?.search !== st) return;
      if (buf.trim()) handleLine(buf);
      if (st.running) { st.running = false; st.done = true; force(); }
    } catch (e) {
      if ((e as Error)?.name === 'AbortError') return;
      if (d.giant?.search !== st) return;
      st.running = false; st.done = true; st.error = errorMessage(e);
      if (S.findUi.open && activeDoc()?.key === d.key) S.findUi = { ...S.findUi, error: st.error };
      force();
    }
  };

  const giantStopSearch = (d: DocModel | undefined = activeDoc() || undefined) => {
    if (!d?.giant?.search) return;
    cancelGiantSearch(d);
    d.giant.search.done = true;
    d.giant.search.stopped = true;
    force();
  };

  const giantHitIndex = (d: DocModel | undefined): number => {
    const hits = d?.giant?.search?.hits;
    if (!hits || !hits.length) return -1;
    const active = d?.giant?.activeHitLine;
    if (active !== null && active !== undefined) {
      if (S.findUi.index >= 0 && S.findUi.index < hits.length && hits[S.findUi.index].line === active) return S.findUi.index;
      const i = hits.findIndex((h) => h.line === active);
      if (i >= 0) return i;
    }
    const cur = d?.giant ? d.giant.firstLine : 1;
    const i = hits.findIndex((h) => h.line >= cur);
    return i >= 0 ? i : 0;
  };

  const giantGotoHit = (d: DocModel | undefined, index: number) => {
    const hits = d?.giant?.search?.hits;
    if (!d?.giant || !hits || !hits.length) return;
    const i = Math.max(0, Math.min(hits.length - 1, index));
    const h = hits[i];
    d.giant.activeHitLine = h.line;
    S.findUi = { ...S.findUi, total: hits.length, index: i };
    giantGotoLine(d, h.line, h.column, Math.max(0, h.endColumn - h.column));
  };

  const giantSearchNext = (dir: 1 | -1) => {
    const d = activeDoc();
    const hits = d?.giant?.search?.hits;
    if (!d?.giant || !hits || !hits.length) return;
    const cur = giantHitIndex(d);
    const next = d.giant.activeHitLine == null ? (cur < 0 ? 0 : cur) : (cur < 0 ? 0 : (cur + dir + hits.length) % hits.length);
    giantGotoHit(d, next);
  };

  const giantReplaceDisallowed = () => notify('只读分页文件不可编辑，无法替换', 'warn', { timeout: 1800 });

  const openGiantFile = async (d: DocModel, encOverride?: string, startOffset = 0): Promise<boolean> => {
    const gs = initGiantState(d);
    d.giant = gs;
    d.largeMode = 'giant'; d.truncated = true; d.readonly = true; d.dirty = false;
    const ok = await giantRead(d, { offset: startOffset, encOverride });
    if (!ok) { if (gs.error) d.error = gs.error; d.loading = false; return false; }
    d.loading = false;
    return true;
  };

  const loadDocContent = async (d: DocModel, opts: { encoding?: string; force?: boolean } = {}): Promise<boolean> => {
    if (d.untitled || !d.path) { d.loading = false; return true; }
    d.loading = true; d.error = null; force();
    const encParam = opts.encoding && opts.encoding !== 'auto' ? opts.encoding : undefined;
    try {
      const st = await apiClient.stat(d.path);
      if (!st.exists || st.isDir) { d.missing = true; d.loading = false; d.binary = false; return false; }
      d.totalBytes = st.size;
      const mode = classifySize(st.size);
      if (mode === 'giant') {
        d.loading = true;
        const prevOffset = d.giant && d.largeMode === 'giant' ? d.giant.offset : 0;
        const ok = await openGiantFile(d, encParam, prevOffset);
        if (ok) return true;
        d.loading = false;
        return false;
      }
      d.giant = null;
      const r = await apiClient.read(d.path, encParam);
      if (r.binary) {
        d.binary = true; d.image = !!r.image; d.pdf = !!r.pdf; d.mime = r.mime || 'application/octet-stream';
        d.size = r.size ?? st.size; d.mtimeMs = r.mtimeMs ?? st.mtimeMs; d.readonly = true;
        d.text = ''; d.savedText = ''; d.dirty = false; d.missing = false; d.loading = false;
        d.largeMode = mode; d.truncated = false;
        return true;
      }
      d.text = r.text ?? ''; d.savedText = d.text;
      d.encoding = r.encoding || 'utf-8'; d.encodingName = r.encodingName || d.encoding;
      d.bom = !!r.bom; d.eol = (r.eol || 'lf') as Eol; d.originalEol = d.eol;
      d.size = r.size ?? d.totalBytes; d.mtimeMs = r.mtimeMs ?? st.mtimeMs; d.readonly = !!r.readonly;
      d.binary = false; d.image = false; d.pdf = false; d.mime = r.mime || 'text/plain';
      d.replacementCount = r.replacementCount || 0; d.missing = false;
      d.dirty = false; d.loading = false; d.largeMode = mode; d.truncated = false; d.loadedBytes = d.size;
      if (!d.encodingManual) { /* keep detected */ }
      applyIndentDetection(d);
      if (!opts.force) await consumePendingDraft(d);
      return true;
    } catch (e) {
      if (e instanceof ApiError && e.code === 'not_found') { d.missing = true; d.loading = false; return false; }
      if (e instanceof ApiError && e.code === 'too_large') {
        const meta = (e.detail as any)?.meta;
        if (meta?.size) d.totalBytes = meta.size;
        d.loading = true;
        const ok = await openGiantFile(d, encParam);
        if (ok) return true;
        if (!d.error) d.error = d.giant?.error || null;
        d.loading = false;
        return false;
      }
      d.error = errorMessage(e); d.loading = false;
      return false;
    }
  };

  const makeDocShell = (path: string, t?: TabSession): DocModel => ({
    key: path, path, name: basename(path), text: '', savedText: '', dirty: false, mtimeMs: 0, size: 0,
    encoding: t?.encoding || 'utf-8', encodingName: (t?.encoding || 'utf-8').toUpperCase(), encodingManual: !!t?.encodingManual,
    bom: !!t?.bom, bomManual: false, eol: (t?.eol || 'lf') as Eol, eolManual: !!t?.eolManual, originalEol: (t?.eol || 'lf') as Eol,
    readonly: false, binary: false, image: false, pdf: false, mime: '', missing: false, loading: false, error: null,
    external: !!t?.external, pinned: !!t?.pinned, preview: !!t?.preview, untitled: false, languageOverride: t?.languageOverride ?? null,
    tabSize: S.settings.tabSize || 4, insertSpaces: true, indentManual: false, wrapOverride: t?.wordWrap ?? null, largeMode: 'normal',
    replacementCount: 0, truncated: false, loadedBytes: 0, totalBytes: 0, tailMode: false, tailOffset: 0, createdAt: Date.now(), giant: null,
  });

  /* ======================= markdown image paste ======================= */

  const ensureAssetsDir = async (docDir: string): Promise<string> => {
    const assetsDir = joinPath(docDir, 'assets');
    const st = await apiClient.stat(assetsDir);
    if (st.exists) {
      if (!st.isDir) throw new Error(`“assets”已存在但不是文件夹：${assetsDir}`);
      return assetsDir;
    }
    try { await apiClient.mkdir(docDir, 'assets'); }
    catch (e) { if (!(e instanceof ApiError && e.code === 'exists')) throw e; }
    return assetsDir;
  };

  const insertPastedImages = async (d: DocModel, c: EditorController, files: File[], from: number, to: number): Promise<void> => {
    if (!d.path) {
      notify('请先保存 Markdown 文件后再粘贴图片', 'warn', { timeout: 2600 });
      return;
    }
    const docDir = dirname(d.path);
    let assetsDir: string;
    try { assetsDir = await ensureAssetsDir(docDir); }
    catch (e) { notify(`粘贴图片失败：${errorMessage(e)}`, 'error', { detail: docDir }); return; }
    const links: string[] = [];
    let last = '';
    for (const file of files) {
      try {
        const r = await apiClient.upload(assetsDir, pastedImageName(imageExtForFile(file)), file, { autoRename: true, overwrite: false });
        last = r.name;
        links.push(`![](assets/${encodeMarkdownPath(r.name)})`);
      } catch (e) {
        notify(`图片上传失败：${errorMessage(e)}`, 'error', { detail: file.name || undefined });
      }
    }
    if (!links.length) return;
    if (!c.destroyed) {
      const view = c.view;
      const len = view.state.doc.length;
      const a = Math.max(0, Math.min(len, from));
      const b = Math.max(a, Math.min(len, to));
      const text = links.join('\n');
      view.dispatch({ changes: { from: a, to: b, insert: text }, selection: { anchor: a + text.length }, userEvent: 'input.paste', scrollIntoView: true });
      c.focus();
    }
    if (links.length === 1) notify(`已插入图片 assets/${last}`, 'success', { timeout: 2000 });
    else notify(`已插入 ${links.length} 张图片`, 'success', { timeout: 2000 });
    if (S.treeLoaded.has(docDir)) void refreshDir(docDir, { silent: true });
    if (S.treeLoaded.has(assetsDir)) void refreshDir(assetsDir, { silent: true });
  };

  /* ======================= controllers ======================= */

  const mountController = (d: DocModel, host: HTMLElement): EditorController => {
    const existing = controllers.get(d.key);
    if (existing && !existing.ctrl.destroyed) return existing.ctrl;
    const firstLine = (d.text.split('\n', 1)[0] || '');
    const lang = langForDoc(d, firstLine);
    const ctrl = new EditorController(host, {
      doc: d, settings: S.settings, theme: S.theme, lang,
      callbacks: {
        onDocChanged: (c) => handleDocChanged(d, c),
        onSelection: (c) => { if (activeDoc()?.key === d.key) { force(); } void c; },
        onScroll: () => { /* saved via session */ },
        onFocus: () => { if (S.modal?.type !== 'settings') { S.focusTick++; } },
        onContextMenu: (e: MouseEvent, c: EditorController) => {
          e.preventDefault();
          openEditorContextMenu(e, d, c);
        },
        onSave: () => { void saveDoc(d, {}); },
        onFind: (_c, replace) => openFind(replace),
        onGotoLine: () => openModal({ type: 'gotoLine', groupId: S.activeGroup }),
        onOpenPalette: (_c, kind) => openPalette(kind),
        onToggleCommentFailed: () => notify('当前语言不支持行注释', 'warn'),
        onPasteImages: (c, files, from, to) => {
          void insertPastedImages(d, c, files, from, to);
          return true;
        },
        onPaste: (c) => { void formatAfterPaste(d, c); },
      },
    });
    controllers.set(d.key, { ctrl, unsubs: [] });
    if (d.giant && d.giant.targetLine !== null) giantApplyTarget(d);
    if (!d.binary && !d.image) {
      validateAndDiagnose(d, ctrl);
      if (d.truncated) {
        const total = fmtBytes(d.totalBytes);
        notify(`超出可编辑上限（${total}），只读分页浏览`, 'info', { detail: d.name, timeout: 5000 });
      }
    }
    return ctrl;
  };

  const destroyController = (key: string) => {
    const e = controllers.get(key);
    if (e) { try { e.ctrl.destroy(); } catch { /* ignore */ } controllers.delete(key); }
    const dc = diffHosts.get(key); if (dc) { try { dc.cleanup(); } catch { /* ignore */ } diffHosts.delete(key); }
    const f = findingRef.current.get(key); if (f) findingRef.current.delete(key);
  };

  const findStateFor = (key: string) => {
    let f = findingRef.current.get(key);
    if (!f) {
      f = { query: '', replacement: '', caseSensitive: false, wholeWord: false, regex: false, preserveCase: false, inSelection: false };
      findingRef.current.set(key, f);
    }
    return f;
  };

  const syncFindUiFromController = (c: EditorController) => {
    const st = c.findState;
    S.findUi = { ...S.findUi, query: st.query, caseSensitive: st.opts.caseSensitive, wholeWord: st.opts.wholeWord, regex: st.opts.regex, total: st.matches.length, index: st.current, error: st.error, truncated: st.truncated };
  };

  const handleDocChanged = (d: DocModel, c: EditorController) => {
    if (tailAppending.has(d.key)) return;
    const text = c.getText();
    d.text = text;
    const wasDirty = d.dirty;
    recomputeDirty(d, c);
    if (d.preview && d.dirty) convertPreviewTab(d);
    if (d.tailMode) stopTailFollow(d);
    if (!wasDirty && d.dirty) updateTabPreviewFlag(d);
    // auto save
    if (S.settings.autoSave === 'afterDelay' && d.dirty && d.path && !d.untitled && !d.readonly) {
      if (timers['autoSave_' + d.key]) window.clearTimeout(timers['autoSave_' + d.key]);
      timers['autoSave_' + d.key] = window.setTimeout(() => { void saveDoc(d, { silent: true }); }, Math.max(300, S.settings.autoSaveDelay));
    }
    // draft autosave
    if (d.dirty && (d.untitled || d.path) && d.text.length < 5 * 1024 * 1024 && !d.binary && !d.image) scheduleDraft(d);
    // diagnostics
    validateAndDiagnose(d, c);
    // tail stop is done above
    S.saveState = d.dirty ? 'unsaved' : 'saved';
    scheduleSessionSave();
    force();
    if (S.search.mode === 'open' && S.search.query.trim() && S.search.done && !S.search.running && S.sidebarOpen && S.sidebarPanel === 'search') scheduleGlobalSearch(450);
  };

  const recomputeDirty = (d: DocModel, c?: EditorController) => {
    const ctrl = c || controllers.get(d.key)?.ctrl;
    if (d.untitled) {
      const text = ctrl ? ctrl.getText() : d.text;
      const was = d.dirty;
      d.dirty = text.length > 0 ? text !== d.savedText : false;
      if (was !== d.dirty) force();
      return;
    }
    if (ctrl && !ctrl.destroyed) d.dirty = ctrl.isDirtyAgainstSaved() || (d.truncated && false);
    else d.dirty = d.text !== d.savedText;
  };

  const convertPreviewTab = (d: DocModel) => {
    for (const g of S.groups) {
      for (const t of g.tabs) if (docKeyOfTab(t) === d.key && t.preview) { t.preview = false; d.preview = false; }
    }
  };

  const updateTabPreviewFlag = (d: DocModel) => {
    const g = activeGroup();
    const t = g.tabs[g.activeTab];
    if (t && docKeyOfTab(t) === d.key && !d.preview && t.preview) t.preview = false;
  };

  /* ======================= drafts (backend + localStorage fallback) ======================= */

  interface DraftPayload {
    path: string; name?: string; text: string; savedAt: number; baseMtimeMs?: number;
    encoding?: string; eol?: Eol; bom?: boolean; tabSize?: number; insertSpaces?: boolean; languageOverride?: string | null;
  }
  interface DraftCand { text: string; savedAt: number; baseMtimeMs: number; source: 'backend' | 'local'; id?: string; payload?: DraftPayload; }
  const DRAFT_LS_PREFIX = 'fnpad.draft.';
  const UNTITLED_LS_PREFIX = 'fnpad.untitled.';
  const DRAFT_SKIP_BYTES = 5 * 1024 * 1024;
  // candidates gathered once at session restore, consumed when an inactive tab is first loaded (ref: must survive re-renders)
  const pendingDrafts = useRef(new Map<string, DraftCand[]>()).current;

  const draftPayloadOf = (d: DocModel, text: string): DraftPayload => ({
    path: d.untitled ? 'untitled:' + d.name : (d.path || ''),
    name: d.untitled ? d.name : undefined,
    text, savedAt: Date.now(),
    baseMtimeMs: d.untitled ? 0 : d.mtimeMs,
    encoding: d.encoding, eol: d.eol, bom: d.bom,
    tabSize: d.tabSize, insertSpaces: d.insertSpaces, languageOverride: d.languageOverride,
  });
  const draftLsKey = (d: DocModel) => d.untitled ? UNTITLED_LS_PREFIX + d.name : DRAFT_LS_PREFIX + (d.path || '');
  const writeLocalDraft = (d: DocModel, text: string): boolean => {
    try { localStorage.setItem(draftLsKey(d), JSON.stringify(draftPayloadOf(d, text))); return true; }
    catch { return false; }
  };
  const removeLocalDraft = (path: string) => { try { localStorage.removeItem(DRAFT_LS_PREFIX + path); } catch { /* ignore */ } };
  const removeUntitledDraft = (name: string) => { try { localStorage.removeItem(UNTITLED_LS_PREFIX + name); } catch { /* ignore */ } };
  const readLocalDraftKeys = (): DraftPayload[] => {
    const out: DraftPayload[] = [];
    try {
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (!k || !k.startsWith(DRAFT_LS_PREFIX)) continue;
        try {
          const v = JSON.parse(localStorage.getItem(k) || '');
          if (v && typeof v.path === 'string' && typeof v.text === 'string') out.push(v as DraftPayload);
        } catch { /* ignore */ }
      }
    } catch { /* ignore */ }
    return out;
  };
  const readUntitledLocalDraft = (name: string): DraftPayload | null => {
    try {
      const raw = localStorage.getItem(UNTITLED_LS_PREFIX + name);
      if (!raw) return null;
      const v = JSON.parse(raw);
      return v && typeof v.text === 'string' ? v as DraftPayload : null;
    } catch { return null; }
  };
  const draftTextOf = (d: DocModel): string => {
    const ce = controllers.get(d.key);
    return ce && !ce.ctrl.destroyed ? ce.ctrl.getText() : d.text;
  };

  const scheduleDraft = (d: DocModel) => {
    const old = draftTimers.get(d.key); if (old) window.clearTimeout(old);
    const docKey = d.key;
    const timer = window.setTimeout(async () => {
      draftTimers.delete(docKey);
      const doc = S.docs.get(docKey);
      if (!doc || !doc.dirty || (!doc.path && !doc.untitled)) return;
      const text = draftTextOf(doc);
      if (text.length >= DRAFT_SKIP_BYTES) return;
      if (doc.untitled) { writeLocalDraft(doc, text); return; }
      if (!doc.path) return;
      const payload = draftPayloadOf(doc, text);
      try {
        await apiClient.putDraft({ path: payload.path, text, savedAt: payload.savedAt, baseMtimeMs: payload.baseMtimeMs, encoding: payload.encoding, eol: payload.eol, bom: payload.bom });
        removeLocalDraft(doc.path);
      } catch {
        writeLocalDraft(doc, text);
      }
    }, 2500);
    draftTimers.set(d.key, timer);
  };

  const deleteDraft = async (path: string) => {
    try {
      const list = await apiClient.listDrafts();
      const item = list.drafts.find((x) => x.path === path);
      if (item) await apiClient.deleteDraft(item.id);
    } catch { /* ignore */ }
    removeLocalDraft(path);
    pendingDrafts.delete(path);
  };

  // synchronous localStorage backup of every dirty doc (beforeunload / page hidden)
  const flushDraftsLocal = () => {
    for (const d of S.docs.values()) {
      if (!d.dirty || d.binary || d.image || (!d.path && !d.untitled)) continue;
      const text = draftTextOf(d);
      if (text.length >= DRAFT_SKIP_BYTES) continue;
      writeLocalDraft(d, text);
    }
  };

  // push local drafts of dirty open docs to the backend once connectivity returns
  const syncLocalDrafts = async () => {
    for (const d of S.docs.values()) {
      if (!d.dirty || d.untitled || !d.path || d.binary || d.image) continue;
      const text = draftTextOf(d);
      if (text.length >= DRAFT_SKIP_BYTES) continue;
      const payload = draftPayloadOf(d, text);
      try {
        await apiClient.putDraft({ path: payload.path, text, savedAt: payload.savedAt, baseMtimeMs: payload.baseMtimeMs, encoding: payload.encoding, eol: payload.eol, bom: payload.bom });
        removeLocalDraft(d.path);
      } catch { /* still offline */ }
    }
  };

  const gatherDraftsFor = async (paths: Set<string>): Promise<Map<string, DraftCand[]>> => {
    const map = new Map<string, DraftCand[]>();
    const push = (path: string, c: DraftCand) => { const l = map.get(path); if (l) l.push(c); else map.set(path, [c]); };
    try {
      const drafts = await apiClient.listDrafts();
      for (const dr of drafts.drafts || []) {
        if (!paths.has(dr.path)) continue;
        try {
          const full = await apiClient.getDraft(dr.id);
          if (full && typeof full.text === 'string') push(dr.path, { text: full.text, savedAt: dr.savedAt || 0, baseMtimeMs: dr.baseMtimeMs || 0, source: 'backend', id: dr.id, payload: full as DraftPayload });
        } catch { /* ignore */ }
      }
    } catch { /* backend unreachable: local drafts still apply */ }
    for (const loc of readLocalDraftKeys()) {
      if (!paths.has(loc.path)) continue;
      push(loc.path, { text: loc.text, savedAt: Number(loc.savedAt) || 0, baseMtimeMs: Number(loc.baseMtimeMs) || 0, source: 'local', payload: loc });
    }
    return map;
  };

  // d must already hold the on-disk text/mtime (savedText = disk text); keeps that baseline so the doc is dirty against disk
  const applyDraftToDoc = async (d: DocModel, cands: DraftCand[]): Promise<boolean> => {
    if (!d.path || d.untitled || d.binary || d.image || d.largeMode === 'giant') return false;
    let best: DraftCand | null = null;
    let newest: DraftCand | null = null;
    for (const c of cands) {
      if (!newest || c.savedAt > newest.savedAt) newest = c;
      if (!best || c.savedAt > best.savedAt || (c.savedAt === best.savedAt && c.source === 'backend' && best.source !== 'backend')) best = c;
    }
    const newer = !!newest && (newest.savedAt > d.mtimeMs || (newest.baseMtimeMs > 0 && newest.baseMtimeMs !== d.mtimeMs));
    if (best && newer && best.text !== d.text) {
      d.text = best.text;
      d.dirty = true;
      d.recoveredDraft = true;
      if (best.source === 'backend') {
        removeLocalDraft(d.path);
      } else {
        const p = best.payload;
        const payload = { path: d.path, text: best.text, savedAt: best.savedAt, baseMtimeMs: best.baseMtimeMs || d.mtimeMs, encoding: p?.encoding || d.encoding, eol: p?.eol || d.eol, bom: p?.bom ?? d.bom };
        apiClient.putDraft(payload).then(() => removeLocalDraft(d.path!)).catch(() => { /* keep local copy for next boot */ });
      }
      return true;
    }
    for (const c of cands) if (c.source === 'backend' && c.id) void apiClient.deleteDraft(c.id).catch(() => {});
    removeLocalDraft(d.path);
    return false;
  };

  const consumePendingDraft = async (d: DocModel): Promise<void> => {
    if (!d.path || d.untitled) return;
    const cands = pendingDrafts.get(d.path);
    if (!cands) return;
    pendingDrafts.delete(d.path);
    if (await applyDraftToDoc(d, cands)) {
      notify(`已恢复“${d.name}”的未保存草稿`, 'info', { detail: '文件处于未保存状态，保存后草稿清除', timeout: 6000 });
      S.draftRecovered++;
    }
  };

  /* ======================= diagnostics ======================= */

  const validateAndDiagnose = (d: DocModel, ctrl?: EditorController | null) => {
    const prev = diagTimers.get(d.key); if (prev) window.clearTimeout(prev);
    diagTimers.set(d.key, window.setTimeout(async () => {
      diagTimers.delete(d.key);
      if (d.binary || d.image || d.largeMode !== 'normal') { if (S.diagnostics.delete(d.key)) force(); if (ctrl && !ctrl.destroyed) ctrl.setDiagnostics([]); return; }
      const lang = langForDoc(d);
      if (!lang.format || lang.format === 'sql') { if (S.diagnostics.delete(d.key)) force(); if (ctrl && !ctrl.destroyed) ctrl.setDiagnostics([]); return; }
      const text = ctrl && !ctrl.destroyed ? ctrl.getText() : d.text;
      if (text.length > 2 * 1024 * 1024) return;
      const diags = await validateText(lang.format, text);
      S.diagnostics.set(d.key, diags.map((x) => ({ line: x.line, column: x.column, message: x.message, severity: x.severity })));
      if (ctrl && !ctrl.destroyed) {
        const lines = text.split('\n');
        const offsets: number[] = [0];
        for (let i = 0; i < lines.length; i++) offsets.push(offsets[i] + lines[i].length + 1);
        const mapped = diags.slice(0, 200).map((x) => {
          const li = Math.max(0, Math.min(lines.length - 1, x.line - 1));
          const from = offsets[li] + Math.max(0, Math.min(lines[li].length, x.column - 1));
          const to = Math.min(ctrl.view.state.doc.length, from + 1);
          return { from: Math.min(from, ctrl.view.state.doc.length), to, severity: x.severity, message: `第 ${x.line} 行：${x.message}` };
        });
        ctrl.setDiagnostics(mapped);
      }
      if (activeDoc()?.key === d.key) force();
    }, 400));
  };

  /* ======================= tabs & groups ======================= */

  const recordRecent = (path: string) => {
    if (!path || path.startsWith('untitled:')) return;
    const list = [path, ...(S.settings.recent || []).filter((p) => p !== path)].slice(0, 50);
    applySettings({ recent: list }, { persist: true });
  };

  const ensureDocLoaded = async (key: string, t?: TabSession, opts: { force?: boolean; encoding?: string } = {}): Promise<DocModel> => {
    let d = S.docs.get(key);
    if (!d) {
      d = makeDocShell(key, t);
      S.docs.set(key, d);
    }
    if (!d.untitled && !d.loadedOnce) {
      const ok = await loadDocContent(d, { force: opts.force, encoding: opts.encoding });
      if (ok) d.loadedOnce = true;
      if (d.missing) notify(`文件不存在或已被删除：${basename(key)}`, 'warn', { detail: key });
      else if (!ok && d.error) notify(`无法打开文件：${d.error}`, 'error', { detail: key });
    }
    return d;
  };

  const addTabToGroup = (g: GroupState, tab: TabSession, groupIsActive: boolean): number => {
    // external reuse of an unmodified external tab in the active group
    if (tab.external && S.settings.externalOpenReuse) {
      const ag = activeGroup();
      const cur = ag.tabs[ag.activeTab];
      if (cur && cur.external && !cur.pinned && !cur.diff) {
        const curKey = docKeyOfTab(cur);
        const curDoc = S.docs.get(curKey);
        if (curDoc && !curDoc.dirty && curDoc.loadedOnce) {
          const idx = ag.activeTab;
          ag.tabs[idx] = tab;
          if (!isKeyReferenced(curKey)) { destroyController(curKey); S.docs.delete(curKey); }
          return idx;
        }
      }
    }
    // preview tab reuse
    if (tab.preview) {
      let pIdx = g.tabs.findIndex((t) => t.preview);
      if (pIdx >= 0) {
        const prev = g.tabs[pIdx]; const prevKey = docKeyOfTab(prev);
        if (prevKey === docKeyOfTab(tab)) { g.activeTab = pIdx; return pIdx; }
        g.tabs[pIdx] = tab;
        if (!isKeyReferenced(prevKey)) { destroyController(prevKey); S.docs.delete(prevKey); }
        g.activeTab = pIdx;
        return pIdx;
      }
    }
    // insert after pinned tabs
    let pinnedCount = 0;
    while (pinnedCount < g.tabs.length && g.tabs[pinnedCount].pinned) pinnedCount++;
    let at = g.activeTab + 1;
    if (at < pinnedCount) at = pinnedCount;
    if (at > g.tabs.length) at = g.tabs.length;
    if (tab.pinned) { at = pinnedCount; }
    g.tabs.splice(at, 0, tab);
    g.activeTab = at;
    void groupIsActive;
    return at;
  };

  const isKeyReferenced = (key: string): boolean => S.groups.some((g) => g.tabs.some((t) => docKeyOfTab(t) === key));

  const openDoc = async (path: string, opts: OpenDocOptions = {}): Promise<void> => {
    if (!path) return;
    const gid = opts.groupId || S.activeGroup;
    const g = groupById(gid) || activeGroup();
    const key = path;
    let idx = g.tabs.findIndex((t) => docKeyOfTab(t) === key);
    let d = S.docs.get(key);
    if (!d) {
      // check if any doc has this path (shouldn't normally differ)
      d = makeDocShell(key);
      S.docs.set(key, d);
    }
    const wasUnloaded = !d.loadedOnce && !d.untitled;
    if (!d.untitled && !d.loadedOnce) {
      await loadDocContent(d, { encoding: opts.encodingManual ? opts.encoding : undefined });
      if (!d.error) d.loadedOnce = true;
      if (d.missing) notify(`文件不存在或已被删除：${d.name}`, 'warn', { detail: path });
      else if (d.error) notify(`无法打开文件：${d.error}`, 'error', { detail: path });
    }
    const tab: TabSession = {
      path, encoding: d.encoding, bom: d.bom, eol: d.eol, encodingManual: d.encodingManual, eolManual: d.eolManual,
      languageOverride: d.languageOverride, pinned: !!opts.restoreSession?.pinned, external: !!opts.external, preview: false,
      cursor: opts.restoreSession?.cursor, scrollTop: opts.restoreSession?.scrollTop, folded: opts.restoreSession?.folded, wordWrap: d.wrapOverride,
      giantOffset: d.giant?.offset,
    };
    if (idx < 0) {
      if (opts.preview && S.settings.enablePreview) tab.preview = true;
      if (opts.external && opts.preview !== false) tab.external = true;
      if (opts.restoreSession?.pinned) tab.pinned = true;
      idx = addTabToGroup(g, tab, gid === S.activeGroup);
    } else { g.activeTab = idx; if (opts.external && !g.tabs[idx].external) g.tabs[idx].external = true; }
    S.activeGroup = g.id;
    d.external = !!g.tabs[idx].external; d.pinned = !!g.tabs[idx].pinned; d.preview = !!g.tabs[idx].preview;
    recordRecent(path);
    // preview needs the editor to exist to apply cursor; handled after render via pendingJump
    const wantLine = opts.line ?? opts.restoreSession?.cursor?.line ?? null;
    const wantCol = opts.column ?? opts.restoreSession?.cursor?.ch ?? 1;
    if (d.largeMode === 'giant' && d.giant) {
      const restoreOff = opts.restoreSession?.giantOffset;
      if (wantLine) {
        giantGotoLine(d, wantLine, Math.max(0, wantCol - 1), opts.selectLength);
      } else if (typeof restoreOff === 'number' && restoreOff > 0) {
        void giantRead(d, { offset: restoreOff });
      }
    } else if (opts.line || opts.column || opts.scrollTop || opts.restoreSession?.cursor || opts.restoreSession?.scrollTop) {
      pendingView.current = { key, line: opts.line ?? opts.restoreSession?.cursor?.line, ch: opts.column ?? opts.restoreSession?.cursor?.ch, selLen: opts.selectLength, scrollTop: opts.scrollTop ?? opts.restoreSession?.scrollTop, folded: opts.restoreSession?.folded };
    }
    if (wasUnloaded && d.text && d.binary === false && !d.image) {
      // nothing else
    }
    if (!opts.silent && !opts.noTreeReveal) void locateInTree(path, { keepPanel: S.sidebarPanel === 'outline' || S.sidebarPanel === 'todos' });
    saveStateOfTab(g, idx);
    scheduleSessionSave();
    force();
    if (S.search.mode === 'open' && S.search.query.trim() && S.search.done && !S.search.running && S.sidebarOpen && S.sidebarPanel === 'search') scheduleGlobalSearch(250);
  };
  const pendingView = useRef<{ key: string; line?: number; ch?: number; selLen?: number; scrollTop?: number; folded?: [number, number][] } | null>(null);

  const saveStateOfTab = (g: GroupState, _idx: number) => {
    const t = g.tabs[g.activeTab];
    if (!t || t.diff) { S.saveState = 'saved'; S.saveMessage = ''; return; }
    const d = S.docs.get(docKeyOfTab(t));
    if (!d) { S.saveState = 'saved'; return; }
    S.saveState = d.dirty ? 'unsaved' : 'saved';
  };

  const newUntitled = (groupId?: string) => {
    const g = groupById(groupId || S.activeGroup) || activeGroup();
    let n = 1;
    while ([...S.docs.values()].some((d) => d.untitled && d.name === `Untitled-${n}`)) n++;
    const name = `Untitled-${n}`;
    const d = createEmptyDoc(name, { filesEncoding: S.settings.filesEncoding, filesEol: S.settings.filesEol, tabSize: S.settings.tabSize });
    d.encodingName = d.encoding === 'utf-8' ? 'UTF-8' : d.encoding;
    d.loadedOnce = true;
    S.docs.set(d.key, d);
    const tab: TabSession = { path: d.key, untitled: true, untitledName: name, encoding: d.encoding, eol: d.eol };
    addTabToGroup(g, tab, g.id === S.activeGroup);
    S.activeGroup = g.id;
    S.settingsTab; force(); scheduleSessionSave();
  };

  const removeTabAt = (g: GroupState, index: number) => {
    const t = g.tabs[index];
    g.tabs.splice(index, 1);
    if (g.activeTab >= g.tabs.length) g.activeTab = g.tabs.length - 1;
    if (index < g.activeTab) g.activeTab--;
    if (g.activeTab < 0) g.activeTab = g.tabs.length ? 0 : -1;
    if (t && !t.diff) {
      const key = docKeyOfTab(t);
      if (!isKeyReferenced(key)) {
        const dd = S.docs.get(key);
        if (dd?.giant) { cancelGiantSearch(dd); const tk = 'giantSearch_' + key; if (timers[tk]) { window.clearTimeout(timers[tk]); delete timers[tk]; } }
        stopTailFollow(dd); destroyController(key); S.docs.delete(key);
      }
    }
    if (t?.diff) { const dc = diffHosts.get(t.path); if (dc) { dc.cleanup(); diffHosts.delete(t.path); } }
    if (S.search.mode === 'open' && S.search.query.trim() && S.search.done && !S.search.running && S.sidebarOpen && S.sidebarPanel === 'search') scheduleGlobalSearch(120);
  };

  const closeTab = async (groupId: string, index: number, forceClose = false): Promise<boolean> => {
    const g = groupById(groupId); if (!g) return false;
    const tab = g.tabs[index]; if (!tab) return false;
    if (tab.diff) { removeTabFromGroupAndMaybe(g, index); afterCloseChange(); return true; }
    const key = docKeyOfTab(tab);
    const d = S.docs.get(key);
    if (!forceClose && d && d.dirty) {
      const ans = await new Promise<string>((resolve) => openModal({ type: 'unsaved', message: `是否保存对“${d.name}”的更改？`, detail: '如果不保存，你的更改将丢失。', buttons: [{ label: '保存', value: 'save', primary: true }, { label: '不保存', value: 'discard' }, { label: '取消', value: 'cancel' }], resolve }));
      if (ans === 'cancel') return false;
      if (ans === 'save') {
        if (d.untitled || !d.path) { openSaveAsForDoc(d); return false; }
        const ok = await saveDoc(d, {});
        if (!ok) return false;
      }
      if (ans === 'discard') {
        if (d.untitled) removeUntitledDraft(d.name);
        else if (d.path) void deleteDraft(d.path);
      }
    }
    if (!tab.diff && tab.path && !tab.untitled) {
      const ce = controllers.get(key);
      S.closedTabs = [{ ...tab, cursor: ce && !ce.ctrl.destroyed ? { line: ce.ctrl.getCursor().line, ch: ce.ctrl.getCursor().ch } : tab.cursor, scrollTop: ce && !ce.ctrl.destroyed ? ce.ctrl.getScrollTop() : tab.scrollTop }, ...S.closedTabs].slice(0, 20);
    }
    if (d && d.untitled) removeUntitledDraft(d.name);
    else if (d && d.path && d.dirty) void deleteDraft(d.path);
    if (d) pendingDrafts.delete(d.key);
    const draftT = draftTimers.get(key); if (draftT) { window.clearTimeout(draftT); draftTimers.delete(key); }
    removeTabFromGroupAndMaybe(g, index);
    afterCloseChange();
    return true;
  };

  const removeTabFromGroupAndMaybe = (g: GroupState, index: number) => {
    removeTabAt(g, index);
    const sxTab = g.tabs[g.activeTab];
    if (sxTab && !sxTab.diff) { const d = S.docs.get(docKeyOfTab(sxTab)); if (d && !d.loadedOnce && !d.untitled) void (async () => { await ensureDocLoaded(docKeyOfTab(sxTab), sxTab); force(); })(); }
  };

  const afterCloseChange = () => {
    if (S.groups.length > 1) {
      const empty = S.groups.filter((g) => g.tabs.length === 0);
      for (const g of empty) {
        const next = removeLeaf(S.layout, g.id);
        if (next) { S.layout = next; S.groups = S.groups.filter((x) => x.id !== g.id); }
        if (S.activeGroup === g.id) S.activeGroup = S.groups[0]?.id || 'g1';
      }
    }
    if (!S.groups.length) { S.groups = [newGroup('g1')]; S.layout = { type: 'leaf', groupId: 'g1' }; S.activeGroup = 'g1'; }
    const ag = activeGroup(); const t = ag.tabs[ag.activeTab];
    if (t && !t.diff) { const d = S.docs.get(docKeyOfTab(t)); if (d) { S.saveState = d.dirty ? 'unsaved' : 'saved'; } }
    scheduleSessionSave(); force();
  };

  const closeTabs = async (groupId: string, indices: number[], forceClose = false) => {
    const sorted = [...indices].sort((a, b) => b - a);
    for (const i of sorted) { const ok = await closeTab(groupId, i, forceClose); if (!ok) break; }
  };

  const closeOtherTabs = async (groupId: string, keep: number) => {
    const g = groupById(groupId); if (!g) return;
    const idxs = g.tabs.map((_, i) => i).filter((i) => i !== keep);
    for (const i of idxs.sort((a, b) => b - a)) { const ok = await closeTab(groupId, i, false); if (!ok) break; }
  };

  const closeTabsToRight = async (groupId: string, index: number) => {
    const g = groupById(groupId); if (!g) return;
    for (let i = g.tabs.length - 1; i > index; i--) { const ok = await closeTab(groupId, i, false); if (!ok) break; }
  };

  const closeAllTabs = async (groupId: string, skipDirty = false) => {
    const g = groupById(groupId); if (!g) return;
    for (let i = g.tabs.length - 1; i >= 0; i--) {
      const t = g.tabs[i];
      if (skipDirty) { const d = S.docs.get(docKeyOfTab(t)); if (d?.dirty) continue; }
      const ok = await closeTab(groupId, i, false); if (!ok) break;
    }
  };

  const restoreClosedTab = async () => {
    if (!S.closedTabs.length) { notify('没有可恢复的标签', 'info', { timeout: 1500 }); return; }
    const t = S.closedTabs.shift()!;
    if (!t.path) { force(); return; }
    await openDoc(t.path, { restoreSession: t, silent: false });
    notify(`已恢复：${basename(t.path)}`, 'info', { timeout: 1500 });
  };

  const activateTab = (groupId: string, index: number) => {
    const g = groupById(groupId); if (!g || !g.tabs[index]) return;
    const prevTab = g.tabs[g.activeTab];
    const prevKey = prevTab && !prevTab.diff ? docKeyOfTab(prevTab) : '';
    const prevDoc = prevKey ? S.docs.get(prevKey) : null;
    if (prevDoc?.giant && prevDoc.largeMode === 'giant' && prevDoc.giant.searchOpen) prevDoc.giant.searchOpen = false;
    g.activeTab = index; S.activeGroup = groupId;
    const t = g.tabs[index];
    S.findUi = { ...S.findUi, open: false, total: 0, index: -1, error: null };
    if (!t.diff) {
      const key = docKeyOfTab(t);
      const d = S.docs.get(key);
      if (d && !d.loadedOnce && !d.untitled) {
        void ensureDocLoaded(key, t).then((doc) => {
          if (doc.giant && doc.largeMode === 'giant' && d.giant && d.giant.offset === 0) {
            if (t.cursor?.line) giantGotoLine(doc, t.cursor.line, t.cursor ? Math.max(0, t.cursor.ch - 1) : 0);
            else if (t.giantOffset) void giantRead(doc, { offset: t.giantOffset });
          }
          force();
        });
      }
      if (d) {
        if (d.languageOverride !== (t.languageOverride ?? null)) d.languageOverride = t.languageOverride ?? null;
        d.pinned = !!t.pinned;
        S.saveState = d.dirty ? 'unsaved' : 'saved';
        saveStateOfTab(g, index);
        if (d.giant && d.largeMode === 'giant' && d.giant.searchOpen) {
          const gs = d.giant;
          S.findUi = {
            ...S.findUi, open: true, replace: false, query: gs.searchOpts.query, caseSensitive: gs.searchOpts.caseSensitive, wholeWord: gs.searchOpts.wholeWord, regex: gs.searchOpts.regex,
            total: gs.search?.total ?? 0, index: giantHitIndex(d), error: gs.search?.error ?? null, truncated: !!gs.search?.truncated,
          };
        }
      }
    }
    // editor mount happens on next render; auto focus
    window.setTimeout(() => { const time = timers['focus']; if (time) window.clearTimeout(time); force(); }, 0);
    // Re-clicking the already-active tab keeps focus in the editor; switching tabs reveals the file in the explorer.
    if (!t.diff && t.path && (prevTab !== t || !S.treeSelected.has(t.path))) void locateInTree(t.path, { keepPanel: S.sidebarPanel === 'outline' });
    scheduleSessionSave();
    force();
  };

  const cycleTab = (dir: 1 | -1) => {
    const g = activeGroup(); if (g.tabs.length < 2) return;
    activateTab(g.id, (g.activeTab + dir + g.tabs.length) % g.tabs.length);
  };

  const pinTab = (groupId: string, index: number, pinned?: boolean) => {
    const g = groupById(groupId); if (!g) return;
    const t = g.tabs[index]; if (!t) return;
    const next = pinned === undefined ? !t.pinned : pinned;
    t.pinned = next;
    const d = S.docs.get(docKeyOfTab(t)); if (d) d.pinned = next;
    // move among pinned/unpinned
    g.tabs.splice(index, 1);
    let at: number;
    if (next) { at = g.tabs.filter((x) => x.pinned).length; }
    else { at = g.tabs.length; /* after all pinned, at end */ let p = 0; while (p < g.tabs.length && g.tabs[p].pinned) p++; at = p; }
    g.tabs.splice(at, 0, t);
    g.activeTab = at;
    t.preview = false; if (d) d.preview = false;
    scheduleSessionSave(); force();
  };

  const focusGroup = (groupId: string) => { if (groupById(groupId)) { S.activeGroup = groupId; if (S.modal?.type !== 'settings') S.focusTick++; force(); } };
  const focusGroupByIndex = (i: number) => { const g = S.groups[i]; if (g) focusGroup(g.id); };

  const splitEditor = (groupId: string, dir: 'row' | 'column', before = false) => {
    const max = Math.max(1, Math.min(4, S.settings.maxGroups || 4));
    if (S.groups.length >= max) { notify(`最多支持 ${max} 个编辑器组`, 'warn'); return; }
    const g = groupById(groupId) || activeGroup();
    const id = uid('g');
    const ng = newGroup(id);
    S.groups.push(ng);
    S.layout = splitLeaf(S.layout, g.id, dir, id, before);
    // move a copy of the active file into the new group (VS Code: duplicates the active tab)
    const t = g.tabs[g.activeTab];
    if (t) {
      const copy: TabSession = { ...t, pinned: false, preview: false, external: false, cursor: undefined, scrollTop: 0 };
      ng.tabs.push(copy); ng.activeTab = 0;
      const d = S.docs.get(docKeyOfTab(t));
      if (d) { d.preview = false; }
    }
    S.activeGroup = id;
    scheduleSessionSave(); force();
  };

  const closeGroup = (groupId: string) => {
    if (S.groups.length <= 1) return;
    const g = groupById(groupId); if (!g) return;
    const next = removeLeaf(S.layout, groupId);
    if (next) S.layout = next;
    S.groups = S.groups.filter((x) => x.id !== groupId);
    for (const t of g.tabs) {
      if (t.diff) continue;
      const key = docKeyOfTab(t);
      if (!isKeyReferenced(key)) { stopTailFollow(S.docs.get(key)); destroyController(key); S.docs.delete(key); }
    }
    if (S.activeGroup === groupId) S.activeGroup = S.groups[0]?.id || 'g1';
    scheduleSessionSave(); force();
  };

  const closeOtherGroups = (keepId: string) => {
    for (const g of [...S.groups]) if (g.id !== keepId) closeGroup(g.id);
  };

  const mergeAllGroups = (keepGroupId?: string) => {
    const keep = groupById(keepGroupId || S.activeGroup) || S.groups[0];
    for (const g of S.groups) {
      if (g.id === keep.id) continue;
      for (const t of g.tabs) {
        if (t.diff) continue;
        const key = docKeyOfTab(t);
        // skip duplicates already in keep
        if (!keep.tabs.some((x) => docKeyOfTab(x) === key)) keep.tabs.push({ ...t, preview: false, pinned: false });
        else {
          // will be unreferenced after removing group
        }
      }
    }
    const old = S.groups;
    S.groups = [keep]; S.layout = { type: 'leaf', groupId: keep.id }; S.activeGroup = keep.id;
    for (const g of old) {
      if (g.id === keep.id) continue;
      for (const t of g.tabs) { if (t.diff) continue; const key = docKeyOfTab(t); if (!isKeyReferenced(key)) { destroyController(key); S.docs.delete(key); } }
    }
    keep.preview = keep.preview || { enabled: false, width: 0.4 };
    scheduleSessionSave(); force();
  };

  const presetLayout = (preset: 'rows' | 'cols' | 'grid' | 'resetSizes') => {
    if (preset === 'resetSizes') { resetSizesNode(S.layout); scheduleSessionSave(); force(); return; }
    // reorganize current groups into preset layout
    const ids = S.groups.map((g) => g.id);
    while (ids.length < 2) { const id = uid('g'); S.groups.push(newGroup(id)); ids.push(id); }
    if (preset === 'rows') {
      S.layout = ids.length === 2 ? { type: 'split', dir: 'column', sizes: [0.5, 0.5], children: ids.map((id) => ({ type: 'leaf', groupId: id })) }
        : { type: 'split', dir: 'column', sizes: ids.map(() => 1 / ids.length), children: ids.map((id) => ({ type: 'leaf', groupId: id })) };
    } else if (preset === 'cols') {
      S.layout = { type: 'split', dir: 'row', sizes: ids.map(() => 1 / ids.length), children: ids.map((id) => ({ type: 'leaf', groupId: id })) };
    } else if (preset === 'grid') {
      while (ids.length < 4) { const id = uid('g'); S.groups.push(newGroup(id)); ids.push(id); }
      const four = ids.slice(0, 4);
      S.layout = { type: 'split', dir: 'row', sizes: [0.5, 0.5], children: [
        { type: 'split', dir: 'column', sizes: [0.5, 0.5], children: [{ type: 'leaf', groupId: four[0] }, { type: 'leaf', groupId: four[2] }] },
        { type: 'split', dir: 'column', sizes: [0.5, 0.5], children: [{ type: 'leaf', groupId: four[1] }, { type: 'leaf', groupId: four[3] }] },
      ] };
    }
    scheduleSessionSave(); force();
  };
  const resetSizesNode = (node: LayoutNode) => {
    if (node.type === 'split') { node.sizes = node.children.map(() => 1 / node.children.length); node.children.forEach(resetSizesNode); }
  };

  const moveTab = (fromGroup: string, fromIndex: number, toGroup: string, toIndex: number, split?: 'right' | 'down' | 'left' | 'up') => {
    const fg = groupById(fromGroup), tg = groupById(toGroup);
    if (!fg || !tg) {
      if (fg && toGroup === '__new__') return;
      return;
    }
    const tab = fg.tabs[fromIndex]; if (!tab) return;
    if (fromGroup === toGroup) {
      if (fromIndex === toIndex) return;
      fg.tabs.splice(fromIndex, 1);
      let at = toIndex;
      if (fromIndex < toIndex) at--;
      at = Math.max(0, Math.min(fg.tabs.length, at));
      // keep pinned ordering
      if (tab.pinned) { at = Math.min(at, fg.tabs.filter((x) => x.pinned).length); } else { let p = 0; while (p < fg.tabs.length && fg.tabs[p].pinned) p++; at = Math.max(at, p); }
      fg.tabs.splice(at, 0, tab);
      fg.activeTab = at;
    } else {
      fg.tabs.splice(fromIndex, 1);
      if (fg.activeTab >= fg.tabs.length) fg.activeTab = fg.tabs.length - 1;
      if (fromIndex < fg.activeTab) fg.activeTab--;
      if (fg.activeTab < 0) fg.activeTab = 0;
      const at = Math.max(0, Math.min(tg.tabs.length, toIndex));
      tg.tabs.splice(at, 0, tab);
      tg.activeTab = at;
      S.activeGroup = tg.id;
      if (fg.tabs.length === 0 && S.groups.length > 1) {
        // clean up empty group
        const next = removeLeaf(S.layout, fg.id);
        if (next) S.layout = next;
        S.groups = S.groups.filter((x) => x.id !== fg.id);
      }
      void split;
    }
    scheduleSessionSave(); force();
  };

  const moveTabToNewGroup = (groupId: string, index: number, dir: 'row' | 'column', before = false) => {
    const max = Math.max(1, Math.min(4, S.settings.maxGroups || 4));
    if (S.groups.length >= max) { notify(`最多支持 ${max} 个编辑器组`, 'warn'); return; }
    const g = groupById(groupId); if (!g) return;
    const tab = g.tabs[index]; if (!tab) return;
    const id = uid('g'); const ng = newGroup(id);
    S.groups.push(ng);
    S.layout = splitLeaf(S.layout, groupId, dir, id, before);
    g.tabs.splice(index, 1);
    if (g.activeTab >= g.tabs.length) g.activeTab = g.tabs.length - 1;
    if (index < g.activeTab) g.activeTab--;
    if (g.activeTab < 0) g.activeTab = g.tabs.length ? 0 : -1;
    if (tab.diff) {
      // diff tabs can't be shared; regenerate
    }
    ng.tabs.push({ ...tab, pinned: false, preview: false });
    ng.activeTab = 0;
    S.activeGroup = id;
    if (g.tabs.length === 0) {
      const next = removeLeaf(S.layout, g.id); if (next) S.layout = next;
      S.groups = S.groups.filter((x) => x.id !== g.id);
    }
    scheduleSessionSave(); force();
  };

  /* ======================= saving ======================= */

  const openSaveAsForDoc = (d: DocModel) => { openModal({ type: 'saveAs', docKey: d.key }); };

  const prepareTextForSave = (d: DocModel, c: EditorController | null): string => {
    let text = c && !c.destroyed ? c.getText() : d.text;
    const st = S.settings;
    if (st.formatOnSave && d.largeMode === 'normal') {
      const lang = langForDoc(d);
      if (lang.format) {
        // format synchronously-ish: handled in saveDoc before write
      }
    }
    let out = text;
    if (st.trimTrailingWhitespace) out = out.split('\n').map((l) => l.replace(/[ \t]+$/, '')).join('\n');
    if (st.trimFinalNewlines) out = out.replace(/\n+$/, '\n');
    if (st.insertFinalNewline && out.length > 0 && !out.endsWith('\n')) out += '\n';
    if (st.trimFinalNewlines && out === '\n') out = '';
    return out;
  };

  const saveDoc = async (d: DocModel, opts: { asPath?: string; asName?: string; force?: boolean; silent?: boolean; noFormat?: boolean } = {}): Promise<boolean> => {
    if (S.docs.get(d.key) !== d) return false;
    const ce = controllers.get(d.key);
    const c = ce && !ce.ctrl.destroyed ? ce.ctrl : null;
    if (!opts.asPath && (d.readonly || d.largeMode === 'giant') && !d.untitled) { notify('当前文件为只读，无法保存', 'warn'); return false; }
    if (!opts.asPath && (d.untitled || !d.path)) { openSaveAsForDoc(d); return false; }
    let targetPath = opts.asPath || d.path!;
    if (opts.asName) targetPath = joinPath(dirname(targetPath), opts.asName);
    const isAs = !!opts.asPath || !!opts.asName;
    const existedBefore = isAs ? (await apiClient.stat(targetPath)).exists : true;
    // formatOnSave
    let text = c ? c.getText() : d.text;
    if (S.settings.formatOnSave && !opts.noFormat && d.largeMode === 'normal') {
      const lang = langForDoc(d);
      if (lang.format) {
        const fr = await formatText(lang.format, text, { tabSize: d.tabSize, insertSpaces: d.insertSpaces, languageId: lang.id });
        if (fr.ok && fr.text !== undefined) {
          const nextText = fr.text.replace(/\n$/, '') + ((c ? c.getText() : text).endsWith('\n') ? '\n' : '');
          if (nextText !== text && c) {
            c.view.dispatch({ changes: { from: 0, to: c.view.state.doc.length, insert: nextText }, userEvent: 'input.format' });
            text = c.getText();
          }
        }
      }
    }
    const finalText = prepareTextForSave(d, c);
    const encoding = d.encoding || 'utf-8';
    const bom = encoding === 'utf-16le' || encoding === 'utf-16be' ? true : d.bom;
    const eol = d.eol || 'lf';
    const prevKey = d.key;
    const prevPath = d.path;
    const prevUntitledName = d.untitled ? d.name : '';
    S.saveState = 'saving'; force();
    try {
      const r = await apiClient.write({
        path: targetPath, text: finalText, encoding, bom, eol,
        expectedMtimeMs: (!isAs || existedBefore) && !opts.force && d.mtimeMs ? d.mtimeMs : undefined,
        createIfMissing: isAs || d.untitled, force: opts.force || false,
        historyKeep: S.settings.historyKeep, historyMaxBytes: S.settings.historyMaxBytes,
      });
      // if save-as to a different path: re-key doc & tab
      if (targetPath !== d.path) {
        const oldKey = d.key;
        const wasUntitled = d.untitled;
        d.path = targetPath; d.name = basename(targetPath); d.untitled = false; d.key = targetPath; d.external = false; d.preview = false;
        S.docs.delete(oldKey);
        const ceOld = controllers.get(oldKey);
        if (ceOld) { controllers.delete(oldKey); controllers.set(targetPath, ceOld); ceOld.ctrl.docKey = targetPath; }
        for (const g of S.groups) {
          for (let i = 0; i < g.tabs.length; i++) {
            const t = g.tabs[i];
            if (docKeyOfTab(t) === oldKey) {
              const nt: TabSession = { ...t, path: targetPath, untitled: false, untitledName: undefined, external: false, preview: false, encodingManual: d.encodingManual, eolManual: d.eolManual, languageOverride: d.languageOverride };
              g.tabs[i] = nt;
            }
          }
        }
        S.docs.set(targetPath, d);
        if (wasUntitled) { /* nothing */ }
        recordRecent(targetPath);
        void refreshDir(dirname(targetPath), { silent: true });
      }
      d.mtimeMs = r.mtimeMs; d.size = r.size; d.encoding = r.encoding || encoding; d.eol = (r.eol || eol) as Eol;
      d.savedText = finalText; d.dirty = false; d.missing = false; d.external = false; d.recoveredDraft = false; onWarnedExternal.delete(d.key);
      if (d.externalConflict?.toastId) closeToast(d.externalConflict.toastId);
      d.externalConflict = null;
      d.largeMode = d.truncated ? d.largeMode : classifySize(r.size ?? 0);
      if (c && !c.destroyed) {
        c.markSaved();
        // if prepared text differs from editor content (trim/add newline), editor keeps original; clean state tracks current
        recomputeDirty(d, c);
        if (!d.dirty) d.savedText = c.getText();
      }
      S.saveState = d.dirty ? 'unsaved' : 'saved'; S.saveMessage = '';
      if (prevUntitledName) removeUntitledDraft(prevUntitledName);
      if (d.path) void deleteDraft(d.path);
      if (prevPath && prevPath !== d.path) void deleteDraft(prevPath);
      for (const k of [d.key, prevKey]) { const dt = draftTimers.get(k); if (dt) { window.clearTimeout(dt); draftTimers.delete(k); } }
      if (!opts.silent) { /* status bar shows saved */ }
      emit('saved', { path: d.path });
      void refreshDir(dirname(targetPath || ''), { silent: true });
      scheduleSessionSave(); force();
      return true;
    } catch (e) {
      if (e instanceof ApiError && e.code === 'conflict') {
          const gi = S.groups.findIndex((g) => g.tabs.some((t) => docKeyOfTab(t) === d.key));
        const g = gi >= 0 ? S.groups[gi] : activeGroup();
        const ti = g.tabs.findIndex((t) => docKeyOfTab(t) === d.key);
        const answer = await new Promise<string>((resolve) => openModal({
          type: 'unsaved', message: `“${d.name}”在磁盘上已被其他程序修改。`, detail: '覆盖将丢弃磁盘上的外部更改（覆盖前会自动保留历史版本）；重新加载将丢弃你当前的编辑。',
          buttons: [{ label: '覆盖保存', value: 'overwrite', danger: true }, { label: '重新加载', value: 'reload' }, { label: '取消', value: 'cancel', primary: true }], resolve,
        }));
        S.saveState = 'unsaved'; S.saveMessage = '文件已被外部修改';
        if (answer === 'overwrite') { return await saveDoc(d, { ...opts, force: true }); }
        if (answer === 'reload') { await reloadTabFromDisk(g.id, ti, true); return false; }
        force(); return false;
      }
      if (e instanceof ApiError && e.code === 'encoding_error') {
        const gi = S.groups.findIndex((g) => g.tabs.some((t) => docKeyOfTab(t) === d.key));
        const g = gi >= 0 ? S.groups[gi] : activeGroup();
        const ti = Math.max(0, g.tabs.findIndex((t) => docKeyOfTab(t) === d.key));
        S.saveState = 'error'; S.saveMessage = e.message;
        openModal({ type: 'encodingError', groupId: g.id, tabIndex: ti, message: e.message, char: e.detail as any });
        force(); return false;
      }
      S.saveState = 'error'; S.saveMessage = errorMessage(e);
      notify(`保存失败：${errorMessage(e)}`, 'error', { detail: targetPath });
      force(); return false;
    }
  };

  const saveAll = async () => {
    const seen = new Set<string>();
    let saved = 0, failed = 0, skipped = 0;
    const list: DocModel[] = [];
    for (const g of S.groups) for (const t of g.tabs) {
      if (t.diff) continue;
      const key = docKeyOfTab(t); const d = S.docs.get(key);
      if (d && !seen.has(key)) { seen.add(key); if (d.dirty) list.push(d); }
    }
    for (const d of list) {
      if (d.untitled) { openSaveAsForDoc(d); skipped++; continue; }
      const ok = await saveDoc(d, { silent: true });
      if (ok) saved++; else failed++;
    }
    if (saved || failed) notify(failed ? `已保存 ${saved} 个文件，${failed} 个失败` : `已保存 ${saved} 个文件`, failed ? 'warn' : 'success', { timeout: 2500 });
    else if (!skipped) notify('没有需要保存的文件', 'info', { timeout: 1500 });
  };

  const reloadTabFromDisk = async (groupId: string, tabIndex: number, forceReload = false) => {
    const g = groupById(groupId); if (!g) return;
    const t = g.tabs[tabIndex]; if (!t) return;
    const key = docKeyOfTab(t); const d = S.docs.get(key); if (!d || !d.path) return;
    if (d.dirty && !forceReload) {
      const ans = await new Promise<string>((resolve) => openModal({ type: 'unsaved', message: `重新加载“${d.name}”将丢弃当前未保存的更改。`, buttons: [{ label: '重新加载', value: 'reload', danger: true }, { label: '取消', value: 'cancel', primary: true }], resolve }));
      if (ans !== 'reload') return;
    }
    if (d.largeMode === 'giant' && d.giant) {
      const ok = await giantRead(d, { offset: d.giant.offset });
      if (!ok) { notify(d.giant.error ? `重新加载失败：${d.giant.error}` : '文件不存在', 'error'); return; }
      d.loadedOnce = true; d.dirty = false; onWarnedExternal.delete(d.key);
      d.externalConflict = null;
      if (forceReload) notify(`已重新加载“${d.name}”`, 'info', { timeout: 1800 });
      S.saveState = 'saved'; scheduleSessionSave(); force();
      return;
    }
    const ok = await loadDocContent(d, { force: true });
    if (!ok) { notify(d.error ? `重新加载失败：${d.error}` : '文件不存在', 'error'); return; }
    d.loadedOnce = true; d.dirty = false; d.recoveredDraft = false; onWarnedExternal.delete(d.key);
    if (d.externalConflict?.toastId) closeToast(d.externalConflict.toastId);
    d.externalConflict = null;
    const ce = controllers.get(d.key);
    if (ce && !ce.ctrl.destroyed) {
      ce.ctrl.setText(d.text, { markClean: true });
      ce.ctrl.setReadOnly(d.readonly);
      ce.ctrl.setTabSize(d.tabSize, d.insertSpaces);
      const firstLine = (d.text.split('\n', 1)[0] || '');
      void ce.ctrl.loadLanguage(langForDoc(d, firstLine));
    }
    if (d.path) void deleteDraft(d.path);
    if (forceReload) notify(`已重新加载“${d.name}”`, 'info', { timeout: 1800 });
    validateAndDiagnose(d, ce?.ctrl || undefined);
    S.saveState = 'saved'; scheduleSessionSave(); force();
  };

  /* ======================= encoding / eol / indent / language ======================= */

  const setEncodingForTab = async (groupId: string, tabIndex: number, encId: string, reload: boolean) => {
    const g = groupById(groupId); if (!g) return;
    const t = g.tabs[tabIndex]; if (!t || t.diff) return;
    const key = docKeyOfTab(t); const d = S.docs.get(key); if (!d) return;
    const ce = controllers.get(key);
    const c = ce && !ce.ctrl.destroyed ? ce.ctrl : null;
    if (d.largeMode === 'giant' && d.giant) {
      await giantSetEncoding(d, encId);
      return;
    }
    if (encId === 'auto') {
      if (reload) {
        const ok = await loadDocContent(d, { force: true });
        if (ok) { d.recoveredDraft = false; if (d.path) void deleteDraft(d.path); d.encodingManual = false; if (c) { c.setText(d.text, { markClean: true }); void c.loadLanguage(langForDoc(d, (d.text.split('\n', 1)[0] || ''))); } }
      } else { d.encodingManual = false; }
      t.encoding = d.encoding; t.encodingManual = false;
      if (c && !c.destroyed) c.view.dispatch({});
      notify(`已恢复自动探测编码：${d.encodingName || d.encoding}`, 'info', { timeout: 2000 });
      force(); return;
    }
    if (reload) {
      if (d.dirty) {
        const ans = await new Promise<string>((resolve) => openModal({ type: 'unsaved', message: `按 ${encId.toUpperCase()} 重新解码将丢弃当前未保存的修改。`, buttons: [{ label: '重新解码', value: 'reload', danger: true }, { label: '取消', value: 'cancel', primary: true }], resolve }));
        if (ans !== 'reload') return;
      }
      const ok = await loadDocContent(d, { force: true, encoding: encId });
      if (!ok) { notify(d.error ? `读取失败：${d.error}` : '文件不存在', 'error'); return; }
      d.recoveredDraft = false; if (d.path) void deleteDraft(d.path);
      d.encodingManual = true;
      t.encoding = d.encoding; t.encodingManual = true;
      if (c) { c.setText(d.text, { markClean: true }); void c.loadLanguage(langForDoc(d, (d.text.split('\n', 1)[0] || ''))); c.setReadOnly(d.readonly); }
      if (d.truncated) { /* giant paged */ }
      notify(`已按 ${d.encodingName || encId} 重新解码`, 'success', { timeout: 2200 });
    } else {
      d.encoding = encId; d.encodingName = encId; d.encodingManual = true; d.bomManual = false;
      t.encoding = encId; t.encodingManual = true;
      notify(`编码已切换为 ${encId}（保存时生效）`, 'info', { timeout: 2200 });
    }
    validateAndDiagnose(d, ce?.ctrl);
    scheduleSessionSave(); force();
  };

  const setBomForTab = (groupId: string, tabIndex: number, bom: boolean) => {
    const g = groupById(groupId); if (!g) return;
    const t = g.tabs[tabIndex]; const d = t && !t.diff ? S.docs.get(docKeyOfTab(t)) : null; if (!d) return;
    if (d.largeMode === 'giant') { notify('只读分页文件不可修改 BOM', 'warn', { timeout: 1800 }); return; }
    d.bom = bom; d.bomManual = true; t.bom = bom; d.dirty = true; force();
  };

  const setEolForTab = (groupId: string, tabIndex: number, eol: Eol) => {
    const g = groupById(groupId); if (!g) return;
    const t = g.tabs[tabIndex]; if (!t || t.diff) return;
    const key = docKeyOfTab(t); const d = S.docs.get(key); if (!d) return;
    if (d.largeMode === 'giant') { notify('只读分页文件不可修改行尾序列', 'warn', { timeout: 1800 }); return; }
    if (d.eol === eol) return;
    d.eol = eol; d.eolManual = true; t.eol = eol; t.eolManual = true;
    const ce = controllers.get(key);
    const savedText = d.savedText;
    if (ce && !ce.ctrl.destroyed) recomputeDirty(d, ce.ctrl);
    else { d.dirty = d.text !== savedText; d.dirty = true; }
    // mark dirty since line endings changed
    const c = ce?.ctrl;
    if (c && !c.destroyed) {
      // force dirty by dispatching an empty transaction? Better: track eolManual != originalEol
      d.dirty = c.isDirtyAgainstSaved() || d.eol !== d.originalEol;
    } else d.dirty = true;
    emit('doc-changed', { key });
    S.saveState = d.dirty ? 'unsaved' : 'saved';
    scheduleSessionSave(); force();
  };

  const setIndentForTab = (groupId: string, tabIndex: number, tabSize: number, insertSpaces: boolean) => {
    const g = groupById(groupId); if (!g) return;
    const t = g.tabs[tabIndex]; if (!t || t.diff) return;
    const key = docKeyOfTab(t); const d = S.docs.get(key); if (!d) return;
    d.tabSize = tabSize; d.insertSpaces = insertSpaces; d.indentManual = true;
    const ce = controllers.get(key);
    if (ce && !ce.ctrl.destroyed) ce.ctrl.setTabSize(tabSize, insertSpaces);
    force();
  };

  const setLanguageForTab = (groupId: string, tabIndex: number, langId: string | null) => {
    const g = groupById(groupId); if (!g) return;
    const t = g.tabs[tabIndex]; if (!t || t.diff) return;
    const key = docKeyOfTab(t); const d = S.docs.get(key); if (!d) return;
    d.languageOverride = langId; t.languageOverride = langId;
    const ce = controllers.get(key);
    const lang = langForDoc(d, (d.text.split('\n', 1)[0] || ''));
    if (ce && !ce.ctrl.destroyed) {
      void ce.ctrl.loadLanguage(lang);
      reconfigAppearanceForDoc(d, ce.ctrl);
    }
    if (langId && g.preview.enabled && !canPreviewDocument(d, lang)) {
      g.preview.enabled = false;
      if (S.narrow) (S as any).narrowMode = 'edit';
    }
    validateAndDiagnose(d, ce?.ctrl);
    scheduleSessionSave();
    notify(`语言模式：${lang.name}${langId ? '（手动指定）' : '（自动探测）'}`, 'info', { timeout: 1800 });
    force();
  };

  const reconfigAppearanceForDoc = (d: DocModel, c: EditorController) => {
    // wrap depends on language; re-apply settings triggers wrap recompute
    c.applySettings(S.settings);
    c.setWrappedByLanguage(langForDoc(d).id);
  };

  const toggleWordWrapForTab = (groupIndex?: number, tabIndex?: number) => {
    const g = groupIndex !== undefined ? S.groups[groupIndex] : activeGroup();
    const ti = tabIndex ?? g.activeTab;
    const t = g.tabs[ti]; if (!t || t.diff) return;
    const key = docKeyOfTab(t); const d = S.docs.get(key); if (!d) return;
    const ce = controllers.get(key);
    const c = ce?.ctrl;
    const cur = c && !c.destroyed ? c.currentWrap() : (d.wrapOverride !== null ? d.wrapOverride === 'on' : S.settings.wordWrap === 'on');
    const next: 'on' | 'off' = cur ? 'off' : 'on';
    d.wrapOverride = next; t.wordWrap = next;
    if (c && !c.destroyed) c.setWrapOverride(next);
    scheduleSessionSave(); force();
  };

  /* ======================= preview pane toggle ======================= */

  const togglePreviewPane = (groupId?: string) => {
    const g = groupById(groupId || S.activeGroup); if (!g) return;
    const t = g.tabs[g.activeTab];
    const d = t && !t.diff ? S.docs.get(docKeyOfTab(t)) : null;
    const lang = d ? langForDoc(d) : null;
    if (!canPreviewDocument(d, lang)) { notify('当前文件不支持预览分栏', 'warn', { timeout: 1800 }); return; }
    const next = !g.preview.enabled;
    g.preview.enabled = next;
    if (S.narrow) (S as any).narrowMode = next ? 'preview' : 'edit';
    force(); scheduleSessionSave();
  };

  const closePreviewPane = (groupId?: string) => {
    const g = groupById(groupId || S.activeGroup); if (!g || !g.preview.enabled) return;
    g.preview.enabled = false;
    if (S.narrow) (S as any).narrowMode = 'edit';
    force(); scheduleSessionSave();
  };

  /* ======================= versions / diff ======================= */

  const openDiffModal = (spec: DiffSpec) => openModal({ type: 'diff', ...spec });

  const compareWithDisk = async (groupId?: string, tabIndex?: number) => {
    const g = groupById(groupId || S.activeGroup) || activeGroup();
    const t = g.tabs[tabIndex ?? g.activeTab];
    if (!t || t.diff) { notify('没有可比较的文件', 'info'); return; }
    const key = docKeyOfTab(t); const d = S.docs.get(key); if (!d || !d.path) { notify('未保存的文件无法与磁盘比较', 'info'); return; }
    if (d.binary || d.image || d.largeMode === 'giant') { notify('当前文件不支持文本对比', 'warn'); return; }
    const ce = controllers.get(key);
    const c = ce && !ce.ctrl.destroyed ? ce.ctrl : null;
    const editorText = c ? c.getText() : d.text;
    if (!d.dirty && c && c.isDirtyAgainstSaved() === false && d.mtimeMs && d.savedText === editorText) {
      // possibly no differences but still compare to be sure
    }
    try {
      const r = await apiClient.read(d.path, d.encodingManual ? d.encoding : undefined);
      const diskText = r.text ?? '';
      if (diskText === editorText) { notify('当前内容与磁盘一致，没有差异', 'info', { timeout: 2000 }); return; }
      const rsz = r.size ?? 0; if (rsz > 8 * 1024 * 1024 && !confirmLargeDiff(rsz)) return;
      openDiffModal({
        title: `${d.name} ↔ 磁盘版本`, leftTitle: `磁盘（${fmtTimeShort(r.mtimeMs || Date.now())}）`, rightTitle: `当前编辑器内容${d.dirty ? '（未保存）' : ''}`,
        left: diskText, right: editorText, readOnly: false, path: d.path, allowSaveBack: true, rightIsDisk: false,
      });
    } catch (e) { notify(`读取磁盘文件失败：${errorMessage(e)}`, 'error'); }
  };

  const confirmLargeDiff = (size: number): boolean => {
    return size <= 4 * 1024 * 1024 ? true : window.confirm(`文件较大（${fmtBytes(size)}），对比可能需要一些时间，是否继续？`);
  };

  const fmtTimeShort = (ms: number) => { const dt = new Date(ms); const p = (v: number) => String(v).padStart(2, '0'); return `${dt.getFullYear()}-${p(dt.getMonth() + 1)}-${p(dt.getDate())} ${p(dt.getHours())}:${p(dt.getMinutes())}`; };

  const openHistory = (path: string) => openModal({ type: 'history', path, name: basename(path) });

  const restoreVersionToEditor = async (d: DocModel, text: string, versionId: string) => {
    const ce = controllers.get(d.key);
    const c = ce && !ce.ctrl.destroyed ? ce.ctrl : null;
    // snapshot current editor content as version first (if dirty)
    try { if (d.path) await apiClient.versionSnapshot(d.path, c ? c.getText() : d.text); } catch { /* ignore */ }
    if (d.readonly && !d.untitled) { notify('当前文件为只读，无法写入编辑器', 'warn', { timeout: 1800 }); return; }
    if (d.binary || d.image || d.largeMode === 'giant') { notify('当前文件不支持写入编辑器', 'warn', { timeout: 1800 }); return; }
    if (c) {
      const old = c.getText();
      if (old !== text) {
        // minimal replacement keeps the editor undo history intact
        let start = 0;
        const min = Math.min(old.length, text.length);
        while (start < min && old.charCodeAt(start) === text.charCodeAt(start)) start++;
        let oldEnd = old.length, newEnd = text.length;
        while (oldEnd > start && newEnd > start && old.charCodeAt(oldEnd - 1) === text.charCodeAt(newEnd - 1)) { oldEnd--; newEnd--; }
        c.view.dispatch({ changes: { from: start, to: oldEnd, insert: text.slice(start, newEnd) }, userEvent: 'input' });
      }
      d.text = c.getText();
      recomputeDirty(d, c);
    } else { d.text = text; d.dirty = text !== d.savedText; }
    c?.setScrollTop(0);
    void versionId;
    S.saveState = d.dirty ? 'unsaved' : 'saved';
    scheduleSessionSave(); force();
  };

  /* ======================= explorer actions ======================= */

  const currentExplorerDir = (): string => {
    // selected dir -> itself; selected file -> parent; else treeRoot
    for (const p of S.treeSelected) {
      const parent = dirname(p);
      // find entry kind in cached lists
      const entries = S.tree.get(parent);
      const e = entries?.find((x) => x.path === p);
      if (e?.kind === 'dir') return p;
      return parent;
    }
    return S.treeRoot;
  };

  const sortEntries = (entries: Entry[]): Entry[] => {
    const foldersFirst = S.settings.foldersFirst !== false;
    const sort = S.settings.treeSort;
    const cmp = (a: Entry, b: Entry): number => {
      if (foldersFirst && (a.kind === 'dir') !== (b.kind === 'dir')) return a.kind === 'dir' ? -1 : 1;
      if (sort === 'mtime') return (b.mtimeMs - a.mtimeMs) || naturalCompare(a.name, b.name);
      if (sort === 'size') return ((b.kind === 'dir' ? -1 : b.size) - (a.kind === 'dir' ? -1 : a.size)) || naturalCompare(a.name, b.name);
      return naturalCompare(a.name, b.name);
    };
    return [...entries].sort(cmp);
  };

  const refreshDir = async (dir: string, opts: { silent?: boolean; keepWatch?: boolean } = {}): Promise<void> => {
    try {
      const r = await apiClient.list(dir, !!S.settings.showHidden);
      S.tree.set(dir, sortEntries(r.entries));
      S.treeLoaded.add(dir);
      S.treeError = null;
      if (!opts.keepWatch) {
        try { const w = await apiClient.watch(dir, 0); S.treeDirMtime.set(dir, w.mtimeMs); } catch { /* ignore */ }
      }
    } catch (e) {
      if (opts.silent) { S.treeLoaded.delete(dir); }
      else { S.treeError = errorMessage(e); if (dir === S.treeRoot) notify(`无法读取目录：${errorMessage(e)}`, 'error', { detail: dir }); }
    }
    S.treeTick++; force();
  };

  const refreshTree = (dir?: string) => {
    if (dir) { S.treeLoaded.delete(dir); void refreshDir(dir); return; }
    const dirs = [S.treeRoot, ...[...S.treeExpanded].filter((d) => d !== S.treeRoot && isInside(S.treeRoot, d))];
    for (const d of dirs) { S.treeLoaded.delete(d); void refreshDir(d, { silent: true }); }
    // prune expanded dirs not under root
    for (const d of [...S.treeExpanded]) if (!isInside(S.treeRoot, d)) S.treeExpanded.delete(d);
    force();
  };

  const toggleDir = async (path: string, open?: boolean) => {
    const next = open === undefined ? !S.treeExpanded.has(path) : open;
    if (next) {
      S.treeExpanded.add(path);
      if (!S.treeLoaded.has(path) || !S.tree.has(path)) {
        S.treeLoading.add(path); force();
        await refreshDir(path);
        S.treeLoading.delete(path);
      }
    } else S.treeExpanded.delete(path);
    scheduleSessionSave(); force();
  };

  const openFolderAsRoot = async (dir: string) => {
    try {
      const st = await apiClient.stat(dir);
      if (!st.exists || !st.isDir) { notify('目录不存在', 'warn'); return; }
      const rootChanged = S.treeRoot !== dir;
      S.treeRoot = dir; S.treeSelected.clear(); S.treeExpanded.clear(); S.treeFilter = '';
      S.treeLoaded.clear(); S.tree.clear();
      await refreshDir(dir);
      if (rootChanged && S.search.mode === 'root') {
        S.search.done = false; resetSearchResults(S.search);
        if (S.search.query.trim() && S.sidebarPanel === 'search') scheduleGlobalSearch(50);
      }
      scheduleSessionSave(); force();
    } catch (e) { notify(`无法打开目录：${errorMessage(e)}`, 'error'); }
  };

  const locateInTree = async (path: string, opts?: { keepPanel?: boolean }): Promise<void> => {
    if (!path || path.startsWith('untitled:')) return;
    // a tree filter that hides the target would make the reveal a no-op
    if (S.treeFilter && !matchFilter(basename(path), S.treeFilter)) S.treeFilter = '';
    // find appropriate root
    const roots = S.roots.length ? S.roots : [{ name: 'root', path: '/' }];
    if (!isInside(S.treeRoot, path)) {
      const best = roots.filter((r) => isInside(r.path, path)).sort((a, b) => b.path.length - a.path.length)[0];
      if (best) {
        const rootChanged = S.treeRoot !== best.path;
        S.treeRoot = best.path; S.treeSelected.clear(); S.treeExpanded.clear(); S.treeLoaded.clear(); S.tree.clear(); await refreshDir(best.path);
        if (rootChanged && S.search.mode === 'root' && S.sidebarPanel === 'search') {
          S.search.done = false; resetSearchResults(S.search);
          if (S.search.query.trim()) scheduleGlobalSearch(50);
        }
      }
      else return;
    }
    // expand ancestors
    const chain: string[] = [];
    let cur = dirname(path);
    while (cur && isInside(S.treeRoot, cur) && cur !== S.treeRoot) { chain.unshift(cur); cur = dirname(cur); }
    for (const d of chain) {
      S.treeExpanded.add(d);
      if (!S.treeLoaded.has(d) || !S.tree.has(d)) await refreshDir(d, { silent: true });
    }
    S.treeSelected = new Set([path]);
    S.treeAnchor = path;
    if (!S.narrow && !S.sidebarOpen) S.sidebarOpen = true;
    if (!opts?.keepPanel && S.sidebarPanel !== 'files') { S.sidebarPanel = 'files'; if (!S.narrow) S.sidebarOpen = true; }
    S.treeTick++;
    force();
    emit('tree-reveal', path);
  };

  const validateName = (name: string): string | null => {
    const n = name.trim();
    if (!n) return '名称不能为空';
    if (n === '.' || n === '..') return '名称无效';
    if (/[\/\\:*?"<>|]/.test(n)) return '名称不能包含 / \\ : * ? " < > |';
    if (n.length > 255) return '名称过长';
    if (name !== n) return '名称首尾不能有空白';
    return null;
  };

  const createEntry = (dir: string, kind: 'file' | 'folder') => {
    // open inline edit on target dir
    if (!S.treeExpanded.has(dir) && dir !== S.treeRoot) void toggleDir(dir, true);
    S.inlineEdit = { mode: kind === 'file' ? 'newFile' : 'newFolder', dir, value: kind === 'file' ? '未命名.md' : '新建文件夹' };
    // ensure the dir node is visible
    emit('tree-ensure-visible', dir);
    force();
  };

  const submitInlineEdit = async (value: string): Promise<boolean> => {
    const ie = S.inlineEdit; if (!ie) return false;
    const err = validateName(value);
    if (err) { notify(err, 'warn', { timeout: 2000 }); return false; }
    try {
      if (ie.mode === 'rename' && ie.path) {
        const parent = dirname(ie.path);
        if (basename(ie.path) === value) { S.inlineEdit = null; force(); return true; }
        const r = await apiClient.rename(ie.path, value);
        updatePathsAfterMove(ie.path, r.path);
        S.treeSelected = new Set([r.path]); S.treeAnchor = r.path;
        S.inlineEdit = null;
        await refreshDir(parent);
        notify(`已重命名为 ${value}`, 'success', { timeout: 1800 });
        force(); return true;
      }
      if (ie.mode === 'newFile' && ie.dir) {
        const r = await apiClient.createFile(ie.dir, value, '');
        S.inlineEdit = null;
        await refreshDir(ie.dir);
        if (!S.treeExpanded.has(ie.dir) && ie.dir !== S.treeRoot) S.treeExpanded.add(ie.dir);
        await openDoc(r.path, { noTreeReveal: true });
        return true;
      }
      if (ie.mode === 'newFolder' && ie.dir) {
        const r = await apiClient.mkdir(ie.dir, value);
        S.inlineEdit = null;
        await refreshDir(ie.dir);
        S.treeSelected = new Set([r.path]); S.treeAnchor = r.path;
        force(); return true;
      }
    } catch (e) {
      notify(errorMessage(e), 'error');
      return false;
    }
    return false;
  };

  const cancelInlineEdit = () => { S.inlineEdit = null; force(); };

  const renameEntry = (path: string) => {
    if (!path) return;
    S.inlineEdit = { mode: 'rename', path, value: basename(path) };
    force();
  };

  const openBatchRename = (paths: string[]) => {
    const list = paths.filter(Boolean);
    if (!list.length) { notify('请先选择要重命名的文件或文件夹', 'info', { timeout: 1600 }); return; }
    openModal({ type: 'batchRename', paths: list });
  };

  const openBatchConvert = (paths: string[]) => {
    const list = paths.filter(Boolean);
    if (!list.length) { notify('请先选择要转换的文本文件', 'info', { timeout: 1600 }); return; }
    openModal({ type: 'batchConvert', paths: list });
  };

  const batchRename = async (items: { from: string; toName: string }[]): Promise<{ renamed: number; errors: string[] }> => {
    const errors: string[] = [];
    const dirs = new Set<string>();
    const tag = '.fnpad-rename-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 6);
    const staged: { orig: string; tmp: string; to: string; dir: string }[] = [];
    let seq = 0;
    // phase 1: move every source to a temporary name so swaps/cycles cannot collide
    for (const it of items) {
      const dir = dirname(it.from);
      const tmpName = `${tag}-${seq++}`;
      try {
        const r = await apiClient.rename(it.from, tmpName);
        staged.push({ orig: it.from, tmp: r.path || joinPath(dir, tmpName), to: joinPath(dir, it.toName), dir });
        dirs.add(dir);
      } catch (e) { errors.push(`${basename(it.from)}：${errorMessage(e)}`); }
    }
    const succeeded: { orig: string; to: string }[] = [];
    // phase 2: move temporaries to their final names
    for (const st of staged) {
      try {
        const r = await apiClient.rename(st.tmp, basename(st.to));
        const finalPath = r.path || st.to;
        updatePathsAfterMove(st.orig, finalPath);
        succeeded.push({ orig: st.orig, to: finalPath });
        dirs.add(dirname(finalPath));
      } catch (e) {
        errors.push(`${basename(st.orig)} → ${basename(st.to)}：${errorMessage(e)}`);
        try { await apiClient.rename(st.tmp, basename(st.orig)); }
        catch { errors.push(`${basename(st.orig)} 回滚失败，临时文件保留为 ${basename(st.tmp)}`); }
      }
    }
    for (const dir of dirs) await refreshDir(dir);
    if (succeeded.length) {
      S.treeSelected = new Set(succeeded.map((s) => s.to));
      S.treeAnchor = succeeded[succeeded.length - 1].to;
    }
    S.treeTick++; force();
    return { renamed: succeeded.length, errors };
  };

  const fmtConvertFormat = (enc: string, bom: boolean, eol: Eol): string =>
    `${encodingLabel(enc, enc)}${bom ? ' + BOM' : ''} · ${eol.toUpperCase()}`;

  const batchConvertFiles = async (
    paths: string[],
    opts: import('./batchOps').BatchConvertOpts,
    onProgress?: (done: number, total: number, item: import('./batchOps').BatchConvertItem) => void,
  ): Promise<import('./batchOps').BatchConvertItem[]> => {
    const results: import('./batchOps').BatchConvertItem[] = [];
    const dirs = new Set<string>();
    let done = 0;
    const push = (item: import('./batchOps').BatchConvertItem) => {
      results.push(item); done++;
      onProgress?.(done, paths.length, item);
    };
    for (const p of paths) {
      const name = basename(p);
      const open = [...S.docs.values()].find((d) => d.path === p) || null;
      try {
        const st = await apiClient.stat(p);
        if (st.exists && st.isDir) {
          push({ path: p, name, status: 'skipped', message: '目录（仅转换文本文件）' });
          continue;
        }
        const ce = open ? controllers.get(open.key) : undefined;
        const ctrl = ce && !ce.ctrl.destroyed ? ce.ctrl : null;
        if (open) {
          if (open.binary || open.image || open.largeMode === 'giant') {
            push({ path: p, name, status: 'skipped', message: '二进制或只读分页文件' });
            continue;
          }
          if (open.readonly) {
            push({ path: p, name, status: 'skipped', message: '只读文件，无法写入' });
            continue;
          }
          if (open.dirty || (ctrl && ctrl.isDirtyAgainstSaved())) {
            push({ path: p, name, status: 'skipped', message: '文件有未保存修改，请先保存后再转换' });
            continue;
          }
        }
        const r = await apiClient.read(p, open?.encodingManual ? open.encoding : undefined);
        if (r.binary || r.image || r.text === null || r.text === undefined) {
          push({ path: p, name, status: 'skipped', message: '非文本或二进制文件' });
          continue;
        }
        const curEnc = canonicalEncodingId(r.encoding || 'utf-8');
        const curBom = !!r.bom;
        const curEol = (r.eol || 'lf') as Eol;
        const rawTarget = opts.encoding || r.encoding || 'utf-8';
        const targetEnc = canonicalEncodingId(rawTarget) || curEnc;
        const rawWasBom = String(rawTarget).toLowerCase() === 'utf-8-bom';
        const bomSupported = targetEnc === 'utf-8' || targetEnc === 'utf-16le' || targetEnc === 'utf-16be';
        let targetBom: boolean;
        if (targetEnc === 'utf-16le' || targetEnc === 'utf-16be') targetBom = true;
        else if (!bomSupported) targetBom = false;
        else if (opts.bom === 'yes') targetBom = true;
        else if (opts.bom === 'no') targetBom = false;
        else targetBom = rawWasBom ? true : curBom;
        const targetEol = (opts.eol || curEol) as Eol;
        if (targetEnc === curEnc && targetBom === curBom && targetEol === curEol) {
          push({ path: p, name, status: 'skipped', message: '已是目标格式' });
          continue;
        }
        const sourceText = ctrl ? ctrl.getText() : (r.text ?? '');
        const w = await apiClient.write({
          path: p, text: sourceText, encoding: targetEnc, bom: targetBom, eol: targetEol,
          expectedMtimeMs: r.mtimeMs, force: false,
          historyKeep: S.settings.historyKeep, historyMaxBytes: S.settings.historyMaxBytes,
        });
        const finalEnc = canonicalEncodingId(w.encoding || targetEnc) || targetEnc;
        const finalEol = (w.eol || targetEol) as Eol;
        if (open) {
          if (open.externalConflict?.toastId !== undefined) closeToast(open.externalConflict.toastId);
          open.externalConflict = null;
          open.encoding = finalEnc; open.encodingName = finalEnc; open.encodingManual = true;
          open.bom = targetBom; open.bomManual = true;
          open.eol = finalEol; open.eolManual = true; open.originalEol = finalEol;
          open.mtimeMs = w.mtimeMs; open.size = w.size;
          open.text = sourceText; open.savedText = sourceText; open.missing = false;
          for (const g of S.groups) for (const t of g.tabs) {
            if (t.diff) continue;
            if (docKeyOfTab(t) === open.key) {
              t.encoding = finalEnc; t.bom = targetBom; t.eol = finalEol; t.encodingManual = true; t.eolManual = true;
            }
          }
          if (ctrl) { ctrl.markSaved(); recomputeDirty(open, ctrl); ctrl.view.dispatch({}); }
          open.dirty = false;
        }
        dirs.add(dirname(p));
        push({
          path: p, name, status: 'ok',
          message: `${fmtConvertFormat(curEnc, curBom, curEol)} → ${fmtConvertFormat(finalEnc, targetBom, finalEol)}`,
        });
      } catch (e) {
        push({ path: p, name, status: 'failed', message: errorMessage(e) });
      }
    }
    for (const dir of dirs) await refreshDir(dir, { silent: true });
    S.treeTick++;
    const ad = activeDoc();
    S.saveState = ad?.dirty ? 'unsaved' : S.saveState;
    force();
    return results;
  };

  const updatePathsAfterMove = (oldPath: string, newPath: string) => {
    if (oldPath === newPath) return;
    // doc whose path is oldPath or inside oldPath
    const oldKeys = [...S.docs.keys()].filter((k) => k === oldPath || k.startsWith(oldPath + '/'));
    for (const oldKey of oldKeys) {
      const d = S.docs.get(oldKey)!;
      const newKey = newPath + oldKey.slice(oldPath.length);
      S.docs.delete(oldKey); d.key = newKey; d.path = newKey; d.name = basename(newKey); S.docs.set(newKey, d);
      const ce = controllers.get(oldKey);
      if (ce) { controllers.delete(oldKey); controllers.set(newKey, ce); ce.ctrl.docKey = newKey; }
      const f = findingRef.current.get(oldKey); if (f) { findingRef.current.delete(oldKey); findingRef.current.set(newKey, f); }
      for (const g of S.groups) for (const t of g.tabs) if (docKeyOfTab(t) === oldKey) t.path = newKey;
    }
    // tree state
    const mapPath = (p: string) => (p === oldPath || p.startsWith(oldPath + '/') ? newPath + p.slice(oldPath.length) : p);
    S.treeSelected = new Set([...S.treeSelected].map(mapPath));
    S.treeExpanded = new Set([...S.treeExpanded].map(mapPath));
    // move cached tree lists
    for (const [dir] of [...S.tree]) { const np = mapPath(dir); if (np !== dir) { S.tree.set(np, S.tree.get(dir)!); S.tree.delete(dir); } }
    S.treeLoaded = new Set([...S.treeLoaded].map(mapPath));
    S.treeDirMtime = new Map([...S.treeDirMtime].map(([k, v]) => [mapPath(k), v]));
    if (S.treeAnchor) S.treeAnchor = mapPath(S.treeAnchor);
    if (S.inlineEdit?.path) S.inlineEdit.path = mapPath(S.inlineEdit.path);
    const favs = (S.settings.favorites || []).map(mapPath);
    if (favs.join('\n') !== (S.settings.favorites || []).join('\n')) applySettings({ favorites: favs }, { persist: true });
    // update parent list entries directly for instant UI
    const parent = dirname(oldPath);
    const entries = S.tree.get(parent);
    if (entries) S.tree.set(parent, sortEntries(entries.map((e) => (e.path === oldPath || e.path.startsWith(oldPath + '/') ? { ...e, path: newPath + e.path.slice(oldPath.length), name: e.path === oldPath ? basename(newPath) : e.name } : e))));
    S.treeTick++; scheduleSessionSave();
  };

  const deleteEntries = async (paths: string[]) => {
    if (!paths.length) return;
    if (paths.length === 1) {
      const p = paths[0];
      const isDir = S.tree.get(dirname(p))?.find((e) => e.path === p)?.kind === 'dir';
      const permanent = !S.settings.trashEnabled;
      openModal({
        type: 'unsaved', message: `确定要删除“${basename(p)}”吗？`, detail: permanent ? '将永久删除，无法恢复。' : '文件将移入回收站，可在回收站中恢复。',
        buttons: [{ label: permanent ? '永久删除' : '移到回收站', value: 'delete', danger: true }, { label: '取消', value: 'cancel', primary: true }],
        resolve: (v) => { if (v !== 'delete') return; void doDeleteEntries([p], permanent); },
      });
      void isDir;
    } else {
      const permanent = !S.settings.trashEnabled;
      openModal({
        type: 'unsaved', message: `确定要删除选中的 ${paths.length} 项吗？`, detail: permanent ? '将永久删除，无法恢复。' : '将移入回收站，可在回收站中恢复。',
        buttons: [{ label: permanent ? '永久删除' : '移到回收站', value: 'delete', danger: true }, { label: '取消', value: 'cancel', primary: true }],
        resolve: (v) => { if (v !== 'delete') return; void doDeleteEntries(paths, permanent); },
      });
    }
  };

  const doDeleteEntries = async (paths: string[], permanent: boolean) => {
    const trashed: { id: string; originalPath: string }[] = [];
    let failed = 0;
    for (const p of paths) {
      try {
        const r = await apiClient.deletePath(p, permanent);
        if (!permanent && r.trash) trashed.push({ id: r.trash.id, originalPath: r.trash.originalPath });
        // close tabs referencing deleted paths
        closeDocsForPaths([p]);
      } catch (e) { failed++; notify(`删除失败：${errorMessage(e)}`, 'error', { detail: p }); }
    }
    const parents = new Set(paths.map(dirname));
    for (const dir of parents) await refreshDir(dir);
    S.treeSelected = new Set(); force();
    if (!permanent && trashed.length) {
      notify(`已移入回收站${trashed.length > 1 ? `（${trashed.length} 项）` : `：${basename(trashed[0].originalPath)}`}`, 'success', {
        actionLabel: '撤销', onAction: async () => {
          let ok = 0;
          for (const it of trashed) { try { await apiClient.trashRestore(it.id, false, true); ok++; } catch { /* ignore */ } }
          for (const dir of parents) await refreshDir(dir);
          void updateTrashCount();
          notify(ok ? `已还原 ${ok} 项` : '还原失败', ok ? 'success' : 'error', { timeout: 1800 });
        },
      });
      updateTrashCount();
    } else if (!permanent) notify('已移入回收站', 'success', { timeout: 1800 });
    if (failed && !trashed.length) { /* already notified */ }
  };

  const closeDocsForPaths = (paths: string[]) => {
    const match = (p: string) => paths.some((x) => p === x || p.startsWith(x + '/'));
    // close tabs and mark docs missing
    for (const g of S.groups) {
      for (let i = g.tabs.length - 1; i >= 0; i--) {
        const t = g.tabs[i]; if (t.diff) continue;
        if (match(t.path)) { removeTabAt(g, i); }
      }
    }
    for (const [key, d] of [...S.docs]) {
      if (d.path && match(d.path) && !isKeyReferenced(key)) { destroyController(key); S.docs.delete(key); }
      else if (d.path && match(d.path)) { d.missing = true; }
    }
    afterCloseChange();
  };

  const updateTrashCount = async () => {
    try { const r = await apiClient.trashList(); (S as any).trashCount = r.items.length; force(); } catch { /* ignore */ }
  };

  const copyEntries = (paths: string[], cut: boolean) => {
    if (!paths.length) return;
    S.clipboard = { paths: [...paths], cut };
    force();
  };

  const pasteInto = async (dir: string) => {
    const cb = S.clipboard; if (!cb || !cb.paths.length) return;
    let done = 0, failed = 0;
    const touchedParents = new Set<string>([dir]);
    for (const src of cb.paths) {
      try {
        const parent = dirname(src);
        if (cb.cut) {
          if (dir === parent) continue;
          const r = await apiClient.move(src, dir, { autoRename: true });
          updatePathsAfterMove(src, r.path);
          touchedParents.add(parent);
        } else {
          if (isInside(src, dir) && src === dir) { notify('不能把目录复制到自身内部', 'warn'); continue; }
          await apiClient.copy(src, dir, { autoRename: true });
        }
        done++;
      } catch (e) { failed++; notify(`${cb.cut ? '移动' : '复制'}失败：${errorMessage(e)}`, 'error', { detail: src }); }
    }
    if (cb.cut) S.clipboard = null;
    for (const p of touchedParents) await refreshDir(p);
    if (!S.treeExpanded.has(dir) && dir !== S.treeRoot) { S.treeExpanded.add(dir); await refreshDir(dir); }
    if (done) notify(cb.cut ? `已移动 ${done} 项` : `已复制 ${done} 项`, 'success', { timeout: 1800 });
    void failed;
    force();
  };

  const moveEntriesTo = async (sources: string[], destDir: string, copy: boolean) => {
    if (!sources.length) return;
    const parents = new Set<string>([destDir]);
    let done = 0, failed = 0;
    for (const src of sources) {
      if (src === destDir) continue;
      if (isInside(src, destDir)) { notify('不能移动到自身或子目录', 'warn'); failed++; continue; }
      if (dirname(src) === destDir && !copy) continue;
      try {
        if (copy) await apiClient.copy(src, destDir, { autoRename: true });
        else { const r = await apiClient.move(src, destDir, { autoRename: true }); updatePathsAfterMove(src, r.path); parents.add(dirname(src)); }
        done++;
      } catch (e) { failed++; notify(`${copy ? '复制' : '移动'}失败：${errorMessage(e)}`, 'error', { detail: src }); }
    }
    if (!S.treeExpanded.has(destDir)) S.treeExpanded.add(destDir);
    for (const p of parents) await refreshDir(p);
    S.treeTick++; force();
  };

  const pickAndUpload = (dir: string) => {
    const input = document.createElement('input');
    input.type = 'file'; input.multiple = true;
    input.onchange = () => { const files = [...(input.files || [])]; if (files.length) void uploadFiles(files, dir); };
    input.click();
  };

  const uploadFiles = async (files: File[], dir: string) => {
    if (!files.length) return;
    const toastId = notify(`正在上传 ${files.length} 个文件…`, 'info', { sticky: true });
    const ac = new AbortController();
    updateToast(toastId, { progress: 0, actionLabel: '取消', onAction: () => ac.abort() });
    let done = 0, failed = 0, totalBytes = files.reduce((a, f) => a + f.size, 0), sentBytes = 0;
    for (const file of files) {
      try {
        await apiClient.upload(dir, file.name, file, {
          autoRename: true, overwrite: false, signal: ac.signal,
          onProgress: (loaded) => { updateToast(toastId, { progress: totalBytes ? (sentBytes + loaded) / totalBytes : 0 }); },
        });
        done++; sentBytes += file.size;
      } catch (e) {
        if ((e as any)?.code === 'aborted') break;
        failed++; notify(`上传失败：${file.name}：${errorMessage(e)}`, 'error');
      }
    }
    closeToast(toastId);
    if (done || failed) {
      if (failed) notify(`上传完成：成功 ${done}，失败 ${failed}`, 'warn');
      else notify(`已上传 ${done} 个文件`, 'success', { timeout: 2000 });
    }
    if (!S.treeExpanded.has(dir)) S.treeExpanded.add(dir);
    await refreshDir(dir);
    force();
  };

  const downloadPath = (path: string) => {
    const a = document.createElement('a');
    a.href = apiClient.downloadUrl(path);
    document.body.appendChild(a); a.click(); a.remove();
  };

  const toggleFavorite = (dir: string) => {
    const favs = S.settings.favorites || [];
    const next = favs.includes(dir) ? favs.filter((x) => x !== dir) : [...favs, dir];
    applySettings({ favorites: next }, { persist: true });
    notify(favs.includes(dir) ? '已取消收藏' : '已收藏此目录', 'info', { timeout: 1400 });
  };

  const showFileInfo = (path: string) => openModal({ type: 'fileInfo', path });

  /* ======================= current-file find UI ======================= */

  const openFind = (replace: boolean, seedFromSelection = true) => {
    const c = activeController()?.ctrl;
    const d = activeDoc();
    const f = S.findUi;
    let query = f.query;
    let seeded = false;
    if (seedFromSelection && c && S.settings && (S.settings as any).seedFindFromSelection !== false) {
      const sel = c.selectedSingleLine();
      if (sel) { query = sel; seeded = true; }
    }
    if (d?.giant && d.largeMode === 'giant') {
      if (replace) notify('只读分页文件仅支持查找，不提供替换', 'info', { timeout: 1800 });
      const gs = d.giant;
      gs.searchOpen = true;
      gs.searchOpts = {
        ...gs.searchOpts,
        query: seeded ? query : (gs.searchOpts.query || query),
        caseSensitive: f.caseSensitive, wholeWord: f.wholeWord, regex: f.regex,
      };
      const q = gs.searchOpts.query;
      S.findUi = {
        ...f, open: true, replace: false, query: q, caseSensitive: gs.searchOpts.caseSensitive, wholeWord: gs.searchOpts.wholeWord, regex: gs.searchOpts.regex,
        total: gs.search?.total ?? 0, index: gs.search?.hits?.length ? giantHitIndex(d) : -1, error: gs.search?.error ?? null, truncated: !!gs.search?.truncated,
      };
      const stale = !gs.search || gs.search.query !== gs.searchOpts.query || gs.search.caseSensitive !== gs.searchOpts.caseSensitive || gs.search.wholeWord !== gs.searchOpts.wholeWord || gs.search.regex !== gs.searchOpts.regex;
      if (q && (seeded || stale)) void giantRunSearch(d);
      else if (!q && gs.search) void giantRunSearch(d);
      else force();
      emit('find-focus', { replace: false, selectAll: seeded });
      return;
    }
    S.findUi = { ...f, open: true, replace: replace || f.replace, query };
    if (c && d) {
      const fs = findStateFor(d.key);
      if (seeded) fs.query = query;
      S.findUi = { ...S.findUi, caseSensitive: fs.caseSensitive, wholeWord: fs.wholeWord, regex: fs.regex, preserveCase: fs.preserveCase };
    }
    force();
    emit('find-focus', { replace, selectAll: seeded });
  };

  const changeFindParams = (patch: Partial<AppState['findUi']>, action: 'select' | 'keep' | 'none' = 'select') => {
    const d = activeDoc();
    if (d?.giant && d.largeMode === 'giant') {
      const gs = d.giant;
      const nextUi = { ...S.findUi, ...patch };
      if ('replace' in patch) nextUi.replace = false;
      S.findUi = nextUi;
      if (patch.replacement !== undefined || patch.preserveCase !== undefined) { force(); return; }
      const nextOpts = { query: nextUi.query, caseSensitive: nextUi.caseSensitive, wholeWord: nextUi.wholeWord, regex: nextUi.regex };
      const changed = nextOpts.query !== gs.searchOpts.query || nextOpts.caseSensitive !== gs.searchOpts.caseSensitive || nextOpts.wholeWord !== gs.searchOpts.wholeWord || nextOpts.regex !== gs.searchOpts.regex;
      gs.searchOpts = nextOpts;
      if (changed) { giantUpdateSearchOpts(d, nextOpts, true); return; }
      force();
      return;
    }
    S.findUi = { ...S.findUi, ...patch };
    const c = activeController()?.ctrl;
    if (c && d) {
      const fs = findStateFor(d.key);
      const ui = S.findUi;
      const opts = { caseSensitive: ui.caseSensitive, wholeWord: ui.wholeWord, regex: ui.regex };
      const query = ui.query;
      if (query !== fs.query || opts.caseSensitive !== fs.caseSensitive || opts.wholeWord !== fs.wholeWord || opts.regex !== fs.regex) {
        if (c.doc.readonly && false) return;
        const r = c.setFind(query, opts, action);
        S.findUi = { ...S.findUi, total: r.total, index: r.index, error: r.error, truncated: r.truncated };
      }
      fs.query = query; fs.replacement = S.findUi.replacement; fs.caseSensitive = opts.caseSensitive; fs.wholeWord = opts.wholeWord; fs.regex = opts.regex; fs.preserveCase = S.findUi.preserveCase;
    }
    force();
  };

  const findNext = (dir: 1 | -1) => {
    const d = activeDoc();
    if (d?.giant && d.largeMode === 'giant') {
      if (!S.findUi.query) { openFind(false); return; }
      const st = d.giant.search;
      if (!st || st.query !== d.giant.searchOpts.query || st.caseSensitive !== d.giant.searchOpts.caseSensitive || st.wholeWord !== d.giant.searchOpts.wholeWord || st.regex !== d.giant.searchOpts.regex) {
        void giantRunSearch(d); return;
      }
      if (!st.hits.length) { if (!st.running) notify('没有匹配结果', 'info', { timeout: 1300 }); return; }
      giantSearchNext(dir);
      force();
      return;
    }
    const c = activeController()?.ctrl; if (!c) return;
    if (!S.findUi.query) { openFind(false); return; }
    if (!c.findNext(dir)) { /* no match */ }
    syncFindUiFromController(c);
    force();
  };

  const findReplaceOne = () => {
    const d0 = activeDoc();
    if (d0?.giant && d0.largeMode === 'giant') { giantReplaceDisallowed(); return; }
    const c = activeController()?.ctrl; if (!c) return;
    if (c.doc.readonly || c.doc.largeMode === 'giant') { notify('当前文件不可编辑，无法替换', 'warn', { timeout: 1800 }); return; }
    const ui = S.findUi;
    if (!ui.query) return;
    const ok = c.replaceCurrent(ui.replacement, ui.preserveCase);
    if (ok) {
      const r = { total: c.findState.matches.length, index: c.findState.current, error: c.findState.error };
      S.findUi = { ...S.findUi, total: r.total, index: r.index, error: r.error };
      // record history
      addFindHistory(ui.query, ui.replacement);
    }
    force();
  };

  const findReplaceAll = () => {
    const d0 = activeDoc();
    if (d0?.giant && d0.largeMode === 'giant') { giantReplaceDisallowed(); return; }
    const c = activeController()?.ctrl; if (!c) return;
    if (c.doc.readonly || c.doc.largeMode === 'giant') { notify('当前文件不可编辑，无法替换全部', 'warn', { timeout: 1800 }); return; }
    const ui = S.findUi;
    if (!ui.query) return;
    if (c.doc.largeMode === 'large' || c.doc.largeMode === 'huge') {
      // confirm before large replace
      openModal({ type: 'unsaved', message: `将在较大文件中替换全部 ${c.findState.matches.length} 处匹配，是否继续？`, buttons: [{ label: '替换全部', value: 'go', primary: true }, { label: '取消', value: 'cancel' }], resolve: (v) => { if (v === 'go') { const n = c.replaceAll(ui.replacement, ui.preserveCase); notify(`已替换 ${n} 处`, 'success', { timeout: 2000 }); S.findUi = { ...S.findUi, total: c.findState.matches.length, index: c.findState.current }; addFindHistory(ui.query, ui.replacement); force(); } } });
      return;
    }
    const n = c.replaceAll(ui.replacement, ui.preserveCase);
    S.findUi = { ...S.findUi, total: c.findState.matches.length, index: c.findState.current };
    if (n > 0) { addFindHistory(ui.query, ui.replacement); notify(`已替换 ${n} 处`, 'success', { timeout: 1800 }); }
    else notify('没有可替换的匹配', 'info', { timeout: 1500 });
    force();
  };

  const findSelectAll = () => {
    const d = activeDoc();
    if (d?.giant && d.largeMode === 'giant') { notify('只读分页文件不支持全选匹配，请使用搜索结果列表', 'info', { timeout: 1800 }); return; }
    const c = activeController()?.ctrl; if (!c) return;
    c.selectAllMatches(); force();
  };

  const addFindHistory = (q: string, r?: string) => {
    const patch: Partial<Settings> = {};
    if (q.trim()) patch.searchHistory = [q, ...(S.settings.searchHistory || []).filter((x) => x !== q)].slice(0, 20);
    if (r) patch.replaceHistory = [r, ...(S.settings.replaceHistory || []).filter((x) => x !== r)].slice(0, 10);
    applySettings(patch, { persist: true });
  };

  const closeFind = () => {
    const d = activeDoc();
    const c = activeController()?.ctrl;
    if (d?.giant && d.largeMode === 'giant') {
      const tk = 'giantSearch_' + d.key;
      if (timers[tk]) { window.clearTimeout(timers[tk]); delete timers[tk]; }
      if (d.giant.search?.running) giantStopSearch(d);
      d.giant.searchOpen = false;
      S.findUi = { ...S.findUi, open: false };
      force();
      return;
    }
    S.findUi = { ...S.findUi, open: false };
    if (c) { c.clearFind(); c.focus(); }
    force();
  };

  /* ======================= global search ======================= */

  const searchMaxResults = () => Math.max(1, S.settings.search.maxResults || 2000);
  const hasUserSearchFilter = (st: SearchState) => !!(st.include.trim() || st.exclude.trim());
  const searchRootDir = () => S.treeRoot || S.root || '/';
  let searchConfirmOpen = false;

  const resetSearchResults = (st: SearchState) => {
    st.results = [];
    st.totalMatches = 0;
    st.filesScanned = 0;
    st.filesWithMatches = 0;
    st.truncated = false;
    st.collapsedFiles = new Set();
  };

  const openSearchPanel = (withReplace: boolean) => {
    S.sidebarPanel = 'search';
    S.sidebarOpen = true;
    S.search.showReplace = withReplace;
    S.search.caseSensitive = S.settings.search.caseSensitive;
    S.search.wholeWord = S.settings.search.wholeWord;
    S.search.regex = S.settings.search.regex;
    S.search.preserveCase = S.settings.search.preserveCase;
    force();
    emit('search-focus', { replace: withReplace });
    if (S.search.query.trim() && !S.search.results.length) void runGlobalSearch();
  };

  const setSearchMode = (mode: 'open' | 'root') => {
    const st = S.search;
    if (st.mode === mode) return;
    if (st.abort) { try { st.abort.abort(); } catch { /* ignore */ } st.abort = null; }
    st.mode = mode;
    st.running = false; st.done = false; st.error = null; st.selectedHit = null;
    resetSearchResults(st);
    force();
    if (st.query.trim()) void runGlobalSearch();
  };

  let searchTimer: number | undefined;
  const scheduleGlobalSearch = (delay = 200) => {
    if (searchTimer) window.clearTimeout(searchTimer);
    searchTimer = window.setTimeout(() => { searchTimer = undefined; void runGlobalSearch(); }, delay);
  };

  const runOpenTabSearch = async (ac: AbortController): Promise<void> => {
    const st = S.search;
    const compiled = compileSearch(st.query, { caseSensitive: st.caseSensitive, wholeWord: st.wholeWord, regex: st.regex });
    if (compiled.error || !compiled.re) {
      if (st.abort === ac) st.abort = null;
      st.running = false; st.done = false; st.error = compiled.error || '无效的搜索表达式';
      force();
      return;
    }
    const re = compiled.re;
    const max = searchMaxResults();
    const seen = new Set<string>();
    const targets: { key: string; tab: TabSession }[] = [];
    for (const g of S.groups) {
      for (const t of g.tabs) {
        if (t.diff) continue;
        const key = docKeyOfTab(t);
        if (seen.has(key)) continue;
        seen.add(key);
        targets.push({ key, tab: t });
      }
    }
    let total = 0, scanned = 0, truncated = false;
    for (const { key, tab } of targets) {
      if (ac.signal.aborted) return;
      let doc = S.docs.get(key);
      if (doc && !doc.untitled && !doc.loadedOnce && !doc.loading && !doc.missing) {
        try { doc = await ensureDocLoaded(key, tab); } catch { /* ignore */ }
        if (ac.signal.aborted) return;
      }
      if (!doc || doc.loading || doc.binary || doc.image || doc.missing || doc.truncated || doc.largeMode === 'giant') continue;
      if (!doc.untitled && !doc.loadedOnce) continue;
      const ce = controllers.get(key);
      const text = ce && !ce.ctrl.destroyed ? ce.ctrl.getText() : doc.text;
      scanned++;
      st.filesScanned = scanned;
      if (text) {
        const remaining = max - total;
        if (remaining <= 0) { truncated = true; break; }
        const ms = findMatchesWithRegex(text, re, remaining + 1);
        if (ms.length) {
          const lineStarts: number[] = [0];
          let p = text.indexOf('\n');
          while (p >= 0) { lineStarts.push(p + 1); p = text.indexOf('\n', p + 1); }
          const lineAt = (off: number): number => {
            let lo = 0, hi = lineStarts.length - 1;
            while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (lineStarts[mid] <= off) lo = mid; else hi = mid - 1; }
            return lo;
          };
          const lineEndAt = (li: number): number => (li + 1 < lineStarts.length ? lineStarts[li + 1] - 1 : text.length);
          const take = Math.min(ms.length, remaining);
          if (ms.length > remaining) truncated = true;
          const hits: SearchHitResult[] = [];
          for (let i = 0; i < take; i++) {
            const m = ms[i];
            const sl = lineAt(m.from);
            const el = lineAt(m.to);
            const ls = lineStarts[sl];
            const le = lineEndAt(sl);
            const hit: SearchHitResult = {
              line: sl + 1, column: m.from - ls,
              endColumn: el === sl ? m.to - ls : le - ls,
              lineText: text.slice(ls, Math.min(le, ls + 400)),
              matchText: m.text.slice(0, 200),
            };
            if (el !== sl) {
              const els = lineStarts[el];
              const ele = lineEndAt(el);
              hit.endLine = el + 1;
              hit.endLineText = text.slice(els, Math.min(ele, els + 200));
              hit.endLineColumn = m.to - els;
            }
            hits.push(hit);
          }
          if (hits.length) {
            total += hits.length;
            st.results.push({ path: doc.path || doc.key, name: doc.name, hits, count: hits.length });
            st.filesWithMatches = st.results.length;
            st.totalMatches = total;
            force();
          }
        }
      }
      if (truncated || total >= max) { truncated = true; break; }
      await new Promise<void>((r) => window.setTimeout(r, 0));
    }
    if (ac.signal.aborted) return;
    st.filesScanned = scanned;
    st.filesWithMatches = st.results.length;
    st.totalMatches = total;
    st.truncated = truncated;
    st.running = false; st.done = true;
    if (st.abort === ac) st.abort = null;
    force();
  };

  const runGlobalSearch = async (opts: { confirm?: boolean } = {}) => {
    const st = S.search;
    if (st.abort) { try { st.abort.abort(); } catch { /* ignore */ } st.abort = null; }
    if (!st.query.trim()) {
      st.running = false; st.done = false; st.error = null; st.selectedHit = null; resetSearchResults(st); force(); return;
    }
    // persist toggles
    if (S.settings.search.caseSensitive !== st.caseSensitive || S.settings.search.wholeWord !== st.wholeWord || S.settings.search.regex !== st.regex || S.settings.search.preserveCase !== st.preserveCase) {
      S.settings.search = { ...S.settings.search, caseSensitive: st.caseSensitive, wholeWord: st.wholeWord, regex: st.regex, preserveCase: st.preserveCase };
      persistSettings();
    }
    if (st.mode === 'root') {
      const root = searchRootDir();
      if (!hasUserSearchFilter(st) && st.fullAckKey !== root) {
        if (!opts.confirm) {
          st.running = false; st.done = false; st.error = null; st.selectedHit = null; resetSearchResults(st);
          force();
          return;
        }
        if (searchConfirmOpen) return;
        st.running = false; st.done = false;
        force();
        searchConfirmOpen = true;
        const ans = await new Promise<string>((resolve) => openModal({
          type: 'confirm',
          title: '扫描整个根目录？',
          message: `未设置包含/排除过滤，将在资源管理器根目录「${root}」下扫描所有文件${root === '/' ? '（即整个文件系统）' : ''}，可能非常耗时并占用较多资源。`,
          detail: '建议先在「包含」或「排除」中填写过滤范围（例如 *.md,*.ts 或 node_modules/**）后再搜索。确认后本次会话内对同一根目录不再重复提示。',
          confirmLabel: '仍然搜索', cancelLabel: '取消', danger: true,
          extra: [{ label: '设置过滤', value: 'filter' }],
          resolve,
        }));
        searchConfirmOpen = false;
        if (ans === 'filter') { st.showDetails = true; emit('search-focus', { filter: true }); force(); return; }
        if (ans !== 'confirm') { force(); return; }
        if (!st.query.trim() || st.mode !== 'root') { force(); return; }
        st.fullAckKey = root;
      }
    }
    const ac = new AbortController(); st.abort = ac;
    st.running = true; st.done = false; st.error = null; st.selectedHit = null;
    resetSearchResults(st);
    force();
    if (st.mode === 'open') {
      await runOpenTabSearch(ac);
      return;
    }
    const root = searchRootDir();
    try {
      const url = apiClient.searchUrl({
        path: root, q: st.query, regex: st.regex, caseSensitive: st.caseSensitive, wholeWord: st.wholeWord,
        include: st.include || undefined, exclude: st.exclude || undefined, max: searchMaxResults(),
        useIgnoreFiles: st.useIgnoreFiles, maxFileBytes: S.settings.search.maxFileBytes || 8 * 1024 * 1024,
      });
      const res = await fetch(url, { signal: ac.signal, headers: { Accept: 'application/x-ndjson' }, cache: 'no-store' });
      if (!res.ok) {
        let msg = `搜索失败（HTTP ${res.status}）`;
        try { const j = await res.json(); if (j?.error?.message) msg = j.error.message; } catch { /* ignore */ }
        throw new Error(msg);
      }
      const reader = res.body!.getReader();
      const dec = new TextDecoder('utf-8');
      let buf = '';
      const handleLine = (line: string) => {
        if (st.abort !== ac) return;
        const s = line.trim(); if (!s) return;
        let msg: any; try { msg = JSON.parse(s); } catch { return; }
        if (msg.type === 'file') {
          st.results.push({ path: msg.path, name: msg.name, hits: msg.hits || [], count: msg.count ?? (msg.hits || []).length });
          st.totalMatches += msg.count ?? (msg.hits || []).length;
          st.filesWithMatches = st.results.length;
          force();
        } else if (msg.type === 'done') {
          st.totalMatches = msg.totalMatches ?? st.totalMatches; st.filesScanned = msg.filesScanned ?? 0; st.filesWithMatches = msg.filesWithMatches ?? st.results.length; st.truncated = !!msg.truncated;
          st.done = true; st.running = false; force();
        }
      };
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        if (st.abort !== ac) return;
        buf += dec.decode(value, { stream: true });
        let idx: number;
        while ((idx = buf.indexOf('\n')) >= 0) { const line = buf.slice(0, idx); buf = buf.slice(idx + 1); handleLine(line); }
      }
      if (st.abort !== ac) return;
      if (buf.trim()) handleLine(buf);
      if (st.running) { st.running = false; st.done = true; }
    } catch (e) {
      if ((e as Error)?.name === 'AbortError') return;
      if (st.abort !== ac) return;
      st.running = false; st.done = false; st.error = errorMessage(e);
    }
    if (st.abort === ac) st.abort = null;
    force();
  };

  const stopGlobalSearch = () => {
    const st = S.search; if (st.abort) { try { st.abort.abort(); } catch { /* ignore */ } st.abort = null; }
    st.running = false; st.done = true; force();
  };

  const applyHitToController = (key: string, hit: SearchHitResult, matchLen: number | undefined): boolean => {
    const ce = controllers.get(key);
    const c = ce && !ce.ctrl.destroyed ? ce.ctrl : null;
    if (!c) return false;
    try {
      const doc = c.view.state.doc;
      const lineNo = Math.max(1, Math.min(doc.lines, hit.line));
      const fromLine = doc.line(lineNo);
      const from = Math.min(doc.length, fromLine.from + Math.max(0, hit.column));
      let to = from;
      if (hit.endLine && hit.endLine !== hit.line) {
        const toLine = doc.line(Math.max(1, Math.min(doc.lines, hit.endLine)));
        to = Math.min(doc.length, toLine.from + Math.max(0, hit.endLineColumn ?? hit.endColumn));
      } else if (matchLen && matchLen > 0) {
        to = Math.min(doc.length, from + matchLen);
      }
      if (to !== from) c.gotoOffset(from, to);
      else c.setCursor(lineNo, Math.max(0, hit.column) + 1);
      c.focus();
      return true;
    } catch { return false; }
  };

  const openSearchHit = async (file: SearchFileResult, hit: SearchHitResult, opts: { preview?: boolean; groupId?: string } = {}) => {
    const st = S.search;
    st.selectedHit = { path: file.path, line: hit.line, column: hit.column };
    const matchLen = (hit.endLine && hit.endLine !== hit.line) ? undefined : Math.max(0, hit.endColumn - hit.column);
    const key = file.path;
    const keyOfTab = (t: TabSession): string | null => (t.diff ? null : docKeyOfTab(t));
    const groupsWith = S.groups.filter((g) => g.tabs.some((t) => keyOfTab(t) === key));
    if (groupsWith.length) {
      // Jump to the existing tab without leaving the search panel.
      const g = (opts.groupId && groupsWith.find((x) => x.id === opts.groupId)) || groupsWith.find((x) => x.id === S.activeGroup) || groupsWith[0];
      const idx = g.tabs.findIndex((t) => keyOfTab(t) === key);
      const tab = g.tabs[idx];
      const d = S.docs.get(key);
      if (S.activeGroup !== g.id || g.activeTab !== idx) {
        g.activeTab = idx; S.activeGroup = g.id;
        S.findUi = { ...S.findUi, open: false, total: 0, index: -1, error: null };
        if (d) { d.pinned = !!tab.pinned; S.saveState = d.dirty ? 'unsaved' : 'saved'; saveStateOfTab(g, idx); }
        scheduleSessionSave();
      }
      if (d && !d.untitled && !d.loadedOnce && !d.loading) void ensureDocLoaded(key, tab).then(() => force());
      pendingView.current = { key, line: hit.line, ch: hit.column + 1, selLen: matchLen };
      force();
      if (applyHitToController(key, hit, matchLen) && pendingView.current && pendingView.current.key === key) pendingView.current = null;
      return;
    }
    await openDoc(key, { line: hit.line, column: hit.column + 1, selectLength: matchLen, preview: opts.preview, groupId: opts.groupId, silent: true, encoding: undefined });
    if (applyHitToController(key, hit, matchLen) && pendingView.current && pendingView.current.key === key) pendingView.current = null;
    force();
  };

  const promptReplaceAll = () => {
    const st = S.search;
    if (!st.query) return;
    if (!st.results.length) { notify('没有可替换的结果', 'info', { timeout: 1800 }); return; }
    const files = st.results.map((f) => {
      const d = S.docs.get(f.path) || [...S.docs.values()].find((x) => x.path === f.path);
      return { path: f.path, name: f.name, count: f.count, openDirty: !!(d && (d.dirty || (controllers.get(d.key)?.ctrl.isDirtyAgainstSaved() ?? false))), open: !!d };
    });
    openModal({
      type: 'replaceAllConfirm', mode: st.mode, files: files.map((f) => ({ path: f.path, name: f.name, count: f.count, openDirty: f.openDirty })), totalMatches: st.totalMatches,
      openCount: files.filter((f) => f.open).length,
      onConfirm: () => { void performGlobalReplace(files); },
      onConfirmOpen: (openFiles) => {
        const picked = openFiles.map((f) => ({ ...f, open: true }));
        if (picked.length) void performGlobalReplace(picked);
      },
    });
  };

  const performGlobalReplace = async (files: { path: string; name: string; count: number; openDirty: boolean; open?: boolean }[]) => {
    const st = S.search;
    const q = st.query, replacement = st.replacement;
    const opts = { caseSensitive: st.caseSensitive, wholeWord: st.wholeWord, regex: st.regex };
    const preserveCase = st.preserveCase;
    let replacedInMemory = 0, replacedInMemoryFiles = 0;
    let replacedOnDisk = 0, replacedOnDiskFiles = 0;
    const skipped: string[] = [], failed: string[] = [];
    const undoDisk: { path: string; versionId: string }[] = [];
    const memoryUndo: { docKey: string; text: string }[] = [];
    const diskFiles: { path: string; name: string }[] = [];
    // 1) open files: dirty ones (or untitled) are replaced in memory; clean ones on disk
    const openDocs = new Map<string, DocModel>();
    for (const d of S.docs.values()) {
      if (d.path) openDocs.set(d.path, d);
      openDocs.set(d.key, d);
    }
    for (const f of files) {
      const d = openDocs.get(f.path);
      const ce = d ? controllers.get(d.key) : null;
      const c = ce && !ce.ctrl.destroyed ? ce.ctrl : null;
      const isUntitled = !!d?.untitled;
      const isDirty = isUntitled || !!(d && (d.dirty || (c ? c.isDirtyAgainstSaved() : false)));
      // open-tab mode never touches disk: every open doc is replaced in memory and marked dirty
      const memoryOnly = isUntitled || st.mode === 'open';
      if (d) {
        if (d.binary || d.image || d.largeMode === 'giant') { skipped.push(f.path); continue; }
        const text = c ? c.getText() : d.text;
        const before = text;
        if (isDirty || memoryOnly) {
          // replace in memory only
          const r = replaceTextAll(text, q, replacement, opts, preserveCase);
          if (r.error) { failed.push(f.path); continue; }
          if (r.count > 0) {
            if (c) {
              // apply undoable change
              const changes = computeReplaceChanges(text, q, replacement, opts, preserveCase);
              if (changes.length) c.view.dispatch({ changes, userEvent: 'input.replace.all' });
            } else { d.text = r.text; recomputeDirty(d); }
            memoryUndo.push({ docKey: d.key, text: before });
            replacedInMemory += r.count; replacedInMemoryFiles++;
          }
          continue;
        }
        if (d.path) diskFiles.push({ path: d.path, name: f.name });
      } else {
        diskFiles.push({ path: f.path, name: f.name });
      }
    }
    // 2) disk replace via backend in one request
    if (diskFiles.length) {
      try {
        const body: any = {
          files: diskFiles.map((f) => ({ path: f.path, q, replacement, regex: opts.regex, case: opts.caseSensitive, wholeWord: opts.wholeWord, preserveCase })),
          skipPaths: [],
        };
        const res = await apiClient.replace(body);
        for (const r of res.results || []) {
          if (r.changed) {
            replacedOnDisk += r.replacements; replacedOnDiskFiles++;
            if (r.versionId) undoDisk.push({ path: r.path, versionId: r.versionId });
            // if open & clean: reload editor content from disk
            const d = openDocs.get(r.path);
            if (d) {
              d.mtimeMs = r.mtimeMs; d.size = r.size;
              try {
                const rr = await apiClient.read(r.path, d.encodingManual ? d.encoding : undefined);
                d.text = rr.text ?? ''; d.savedText = d.text; d.dirty = false;
                const ce = controllers.get(d.key);
                if (ce && !ce.ctrl.destroyed) ce.ctrl.setText(d.text, { markClean: true });
              } catch { /* ignore */ }
            }
          }
        }
        skipped.push(...(res.skipped || []));
        failed.push(...(res.failed || []));
      } catch (e) {
        notify(`替换失败：${errorMessage(e)}`, 'error');
        return;
      }
    }
    const totalChanged = replacedInMemory + replacedOnDisk;
    const totalFiles = replacedInMemoryFiles + replacedOnDiskFiles;
    if (totalChanged > 0) {
      const memNote = st.mode === 'open'
        ? '（仅在内存中修改已打开文件，未写入磁盘，请自行保存）'
        : '（已打开未保存的文件在内存中替换，请自行保存）';
      notify(`已替换 ${totalFiles} 个文件中的 ${totalChanged} 处${memNote}${skipped.length ? `，跳过 ${skipped.length}` : ''}${failed.length ? `，失败 ${failed.length}` : ''}`, 'success', {
        sticky: true, timeout: 8000,
        actionLabel: (undoDisk.length || memoryUndo.length) ? '撤销' : undefined,
        onAction: async () => {
          // undo memory
          for (const m of memoryUndo) {
            const d = S.docs.get(m.docKey); const ce = controllers.get(m.docKey);
            if (!d) continue;
            if (ce && !ce.ctrl.destroyed) { ce.ctrl.setText(m.text); recomputeDirty(d, ce.ctrl); }
            else { d.text = m.text; recomputeDirty(d); }
          }
          // undo disk via version restore
          let undone = 0;
          for (const u of undoDisk) { try { await apiClient.versionRestore(u.path, u.versionId); undone++; } catch { /* ignore */ } }
          for (const f of diskFiles) await refreshDir(dirname(f.path), { silent: true });
          notify(`已撤销替换${undone ? `（恢复 ${undone} 个文件）` : ''}`, 'info', { timeout: 2200 });
          void runGlobalSearch();
          force();
        },
      });
      // refresh search results after replacement
      void runGlobalSearch();
      for (const f of files) { if (f.path.startsWith('/')) void refreshDir(dirname(f.path), { silent: true }); }
    } else {
      notify('没有发生替换', 'info', { timeout: 1800 });
    }
    force();
  };

  const replaceTextAll = (text: string, q: string, replacement: string, opts: { caseSensitive: boolean; wholeWord: boolean; regex: boolean }, preserveCase: boolean): { text: string; count: number; error: string | null } => {
    // Use local search helpers via dynamic import is async; reimplement minimal sync path here using RegExp
    const pattern = opts.regex ? q : q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    let re: RegExp;
    try { re = new RegExp(opts.wholeWord ? `\\b(?:${pattern})\\b` : pattern, 'gm' + (opts.caseSensitive ? '' : 'i')); }
    catch (e) { return { text, count: 0, error: (e as Error).message }; }
    let count = 0;
    const out = text.replace(re, (...args) => {
      const m = args[0] as string;
      count++;
      let rep = expandReplacementLocal(replacement, args, opts.regex);
      if (preserveCase) rep = preserveCaseLocal(m, rep);
      return rep;
    });
    return { text: out, count, error: null };
  };

  const computeReplaceChanges = (text: string, q: string, replacement: string, opts: { caseSensitive: boolean; wholeWord: boolean; regex: boolean }, preserveCase: boolean): { from: number; to: number; insert: string }[] => {
    const pattern = opts.regex ? q : q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    let re: RegExp;
    try { re = new RegExp(opts.wholeWord ? `\\b(?:${pattern})\\b` : pattern, 'gm' + (opts.caseSensitive ? '' : 'i')); }
    catch { return []; }
    const changes: { from: number; to: number; insert: string }[] = [];
    let m: RegExpExecArray | null; let guard = 0;
    while ((m = re.exec(text)) !== null) {
      if (m[0].length === 0) {
        const cp = text.codePointAt(re.lastIndex);
        re.lastIndex += cp !== undefined && cp > 0xffff ? 2 : 1;
        if (m.index >= text.length) break;
      }
      const args: any[] = [m[0], ...m.slice(1), m.index, text];
      let rep = expandReplacementLocal(replacement, args, opts.regex, m.groups ? m.groups as any : undefined);
      if (preserveCase) rep = preserveCaseLocal(m[0], rep);
      changes.push({ from: m.index, to: m.index + m[0].length, insert: rep });
      if (++guard > 200000) break;
    }
    return changes;
  };

  const expandReplacementLocal = (tpl: string, args: any[], regexMode: boolean, named?: Record<string, string | undefined>): string => {
    // args: match, groups..., offset, string
    const match = args[0] as string;
    const stringArg = args[args.length - 1];
    const offset = args[args.length - 2];
    void stringArg; void offset;
    const groups = args.slice(1, args.length - 2) as (string | undefined)[];
    let out = '';
    for (let i = 0; i < tpl.length; i++) {
      const ch = tpl[i];
      if (ch === '\\' && i + 1 < tpl.length) {
        const n = tpl[++i];
        if (n === 'n') out += '\n'; else if (n === 't') out += '\t'; else if (n === 'r') out += '\r'; else if (n === '\\') out += '\\'; else out += '\\' + n;
        continue;
      }
      if (ch === '$' && regexMode) {
        const nx = tpl[i + 1];
        if (nx === '$') { out += '$'; i++; continue; }
        if (nx === '&') { out += match; i++; continue; }
        if (nx === '{') { const end = tpl.indexOf('}', i + 2); if (end > 0) { const nm = tpl.slice(i + 2, end); out += named?.[nm] ?? groups[parseInt(nm, 10) - 1] ?? ''; i = end; continue; } }
        if (nx >= '0' && nx <= '9') {
          let j = i + 1; while (j < tpl.length && j < i + 3 && tpl[j] >= '0' && tpl[j] <= '9') j++;
          let idx = parseInt(tpl.slice(i + 1, j), 10);
          if (idx >= 1 && idx <= groups.length) { out += groups[idx - 1] ?? ''; i = j - 1; continue; }
          idx = parseInt(nx, 10);
          if (idx >= 1 && idx <= groups.length) { out += groups[idx - 1] ?? ''; i++; continue; }
        }
      }
      out += ch;
    }
    return out;
  };
  const preserveCaseLocal = (matched: string, replacement: string): string => {
    if (!matched || !replacement) return replacement;
    const isLetter = (c: string) => /\p{L}/u.test(c);
    const letters = [...matched].filter(isLetter);
    if (!letters.length) return replacement;
    const allUpper = letters.every((c) => c === c.toUpperCase());
    const allLower = letters.every((c) => c === c.toLowerCase());
    if (allUpper) return replacement.toUpperCase();
    if (allLower) return replacement.toLowerCase();
    const first = letters[0];
    const firstUpper = first === first.toUpperCase();
    if (firstUpper) {
      const chars = [...replacement];
      for (let i = 0; i < chars.length; i++) if (isLetter(chars[i])) { chars[i] = chars[i].toUpperCase(); break; }
      return chars.join('');
    }
    return replacement;
  };

  /* ======================= tail / external watch ======================= */

  const stopTailFollow = (d: DocModel | undefined) => {
    if (!d) return;
    d.tailMode = false;
    const t = timers['tail_' + d.key]; if (t) { window.clearTimeout(t); delete timers['tail_' + d.key]; }
  };

  const tickTail = async (d: DocModel) => {
    if (!d.tailMode || !d.path) return;
    const key = d.key;
    try {
      const r = await apiClient.tail(d.path, d.tailOffset, d.size, d.encodingManual ? d.encoding : undefined);
      const doc = S.docs.get(key); if (!doc || !doc.tailMode) return;
      if (r.reset) {
        doc.tailOffset = 0;
        const full = await apiClient.read(d.path, doc.encodingManual ? doc.encoding : undefined);
        if (full.binary) { stopTailFollow(doc); return; }
        doc.text = full.text ?? ''; doc.savedText = doc.text; doc.size = full.size ?? r.size; doc.mtimeMs = full.mtimeMs ?? doc.mtimeMs;
        const ce = controllers.get(key);
        if (ce && !ce.ctrl.destroyed) ce.ctrl.setText(doc.text, { markClean: true });
        doc.tailOffset = r.size;
        notify('日志文件被截断或轮转，已从头重新加载', 'info', { timeout: 2500 });
      } else if (r.text) {
        const add = r.text.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
        const ce = controllers.get(key);
        if (ce && !ce.ctrl.destroyed) {
          const sc = ce.ctrl.view.scrollDOM;
          const nearBottom = sc.scrollHeight - sc.scrollTop - sc.clientHeight < 80;
          const len = ce.ctrl.view.state.doc.length;
          tailAppending.add(key);
          try {
            ce.ctrl.view.dispatch({ changes: { from: len, insert: add } });
          } finally {
            tailAppending.delete(key);
          }
          ce.ctrl.markSaved();
          if (nearBottom) { sc.scrollTop = sc.scrollHeight; }
        }
        doc.text += add; doc.savedText = doc.text; doc.tailOffset = r.offset; doc.size = r.size; doc.mtimeMs = r.mtimeMs; doc.dirty = false;
        S.tailTick++; force();
      } else { doc.tailOffset = r.offset; doc.size = r.size; doc.mtimeMs = r.mtimeMs; }
    } catch (e) {
      if (e instanceof ApiError && (e.code === 'not_found' || e.code === 'bad_request')) { notify('文件不可跟随，已停止', 'warn'); stopTailFollow(d); force(); return; }
    }
    if (S.docs.get(key)?.tailMode) {
      timers['tail_' + key] = window.setTimeout(() => { void tickTail(S.docs.get(key) || d); }, 1000);
    }
  };

  const toggleTailFollow = (groupId?: string) => {
    const g = groupById(groupId || S.activeGroup) || activeGroup();
    const t = g.tabs[g.activeTab]; if (!t || t.diff) return;
    const d = S.docs.get(docKeyOfTab(t)); if (!d || !d.path) return;
    if (d.binary || d.image) { notify('当前文件不支持实时跟随', 'warn', { timeout: 1800 }); return; }
    if (d.largeMode === 'giant' || d.readonly) { notify('当前文件为只读分页档，不支持实时跟随', 'warn', { timeout: 1800 }); return; }
    if (d.tailMode) { stopTailFollow(d); notify('已停止实时跟随', 'info', { timeout: 1500 }); force(); return; }
    if (d.dirty) { notify('请先保存文件，再开启实时跟随', 'warn', { timeout: 2000 }); return; }
    // reload current content first to guarantee sync
    d.tailMode = true;
    d.tailOffset = d.size;
    if (d.mtimeMs) { /* size from last read */ }
    notify(`已开启实时跟随：${d.name}`, 'info', { timeout: 1800 });
    void tickTail(d);
    force();
  };

  const checkExternalChanges = async () => {
    if (externalCheckBusy.current || document.hidden || !S.ready) return;
    externalCheckBusy.current = true;
    try {
      // open docs
      for (const d of [...S.docs.values()]) {
        if (!d.path || d.untitled || d.loading || d.binary || d.image || d.tailMode || !d.loadedOnce) continue;
        if (d.largeMode === 'giant') continue;
        if (S.modal && S.modal.type === 'settings') continue;
        try {
          const st = await apiClient.stat(d.path);
          if (!st.exists) {
            if (!d.missing) { d.missing = true; notify(`文件已被删除或移动：${d.name}`, 'warn', { detail: d.path, timeout: 5000 }); force(); }
            continue;
          }
          if (d.missing) { d.missing = false; force(); }
          if (st.mtimeMs === d.mtimeMs) {
            if (d.externalConflict || onWarnedExternal.has(d.key)) { d.externalConflict = null; onWarnedExternal.delete(d.key); d.warnedExternalResolved = 0; force(); }
            continue;
          }
          const ce = controllers.get(d.key);
          const dirty = d.dirty || (ce && !ce.ctrl.destroyed && ce.ctrl.isDirtyAgainstSaved());
          if (dirty) {
            if (!onWarnedExternal.has(d.key)) {
              onWarnedExternal.add(d.key);
              d.externalConflict = { mtimeMs: st.mtimeMs, size: st.size };
              notify(`“${d.name}”已被外部修改（当前有未保存的修改）`, 'warn', { sticky: true, actionLabel: '对比', onAction: () => { void compareWithDiskForDoc(d); }, timeout: 9000 });
              force();
            }
          } else if (S.settings.autoReloadOnExternalChange) {
            await reloadTabFromDiskAny(d, true);
          } else if (!onWarnedExternal.has(d.key)) {
            onWarnedExternal.add(d.key);
            d.warnedExternalResolved = st.mtimeMs;
            const tid = notify(`“${d.name}”在磁盘上已被修改`, 'info', { sticky: true, actionLabel: '重新加载', onAction: async () => { closeToast(tid); await reloadTabFromDiskAny(d, true); onWarnedExternal.delete(d.key); } });
            d.externalConflict = { mtimeMs: st.mtimeMs, size: st.size, toastId: tid };
            force();
          }
        } catch { /* ignore */ }
      }
      // expanded dirs
      if (S.sidebarOpen && S.sidebarPanel === 'files') {
        for (const dir of [...S.treeExpanded]) {
          if (!S.treeLoaded.has(dir)) continue;
          try {
            const prev = S.treeDirMtime.get(dir) ?? 0;
            // cheap list compare: skip separate watch, rely on watch endpoint
            const w = await apiClient.watch(dir, prev);
            if (prev && w.changed) { S.treeDirMtime.set(dir, w.mtimeMs); await refreshDir(dir, { silent: true, keepWatch: true }); }
          } catch { /* ignore */ }
        }
      }
      // root dir itself
      try {
        const prev = S.treeDirMtime.get(S.treeRoot) ?? 0;
        if (prev) { const w = await apiClient.watch(S.treeRoot, prev); if (w.changed) { S.treeDirMtime.set(S.treeRoot, w.mtimeMs); await refreshDir(S.treeRoot, { silent: true, keepWatch: true }); } }
      } catch { /* ignore */ }
    } finally { externalCheckBusy.current = false; }
  };

  const reloadTabFromDiskAny = async (d: DocModel, notifyDone: boolean) => {
    for (let gi = 0; gi < S.groups.length; gi++) {
      const g = S.groups[gi];
      const ti = g.tabs.findIndex((t) => !t.diff && docKeyOfTab(t) === d.key);
      if (ti >= 0) { await reloadTabFromDisk(g.id, ti, true); if (notifyDone) { /* handled */ } return; }
    }
    // not in any group: just reload doc
    await loadDocContent(d, { force: true });
    force();
  };

  const replaceDocText = (d: DocModel | undefined, text: string): boolean => {
    if (!d) return false;
    if (d.readonly) { notify('当前文件为只读，无法修改', 'warn', { timeout: 1800 }); return false; }
    if (d.binary || d.image || d.largeMode === 'giant') return false;
    const ce = controllers.get(d.key);
    const ctrl = ce && !ce.ctrl.destroyed ? ce.ctrl : null;
    if (!ctrl) {
      if (d.text === text) return true;
      d.text = text;
      d.dirty = text !== d.savedText;
      S.saveState = d.dirty ? 'unsaved' : 'saved';
      scheduleSessionSave();
      force();
      return true;
    }
    const old = ctrl.getText();
    if (old === text) return true;
    let start = 0;
    const min = Math.min(old.length, text.length);
    while (start < min && old.charCodeAt(start) === text.charCodeAt(start)) start++;
    let oldEnd = old.length, newEnd = text.length;
    while (oldEnd > start && newEnd > start && old.charCodeAt(oldEnd - 1) === text.charCodeAt(newEnd - 1)) { oldEnd--; newEnd--; }
    ctrl.view.dispatch({ changes: { from: start, to: oldEnd, insert: text.slice(start, newEnd) }, userEvent: 'input' });
    return true;
  };

  const compareWithDiskForDoc = async (d: DocModel) => {
    if (!d.path) return;
    if (d.largeMode === 'giant') { notify('只读分页文件不支持与磁盘文本对比', 'warn', { timeout: 1800 }); return; }
    try {
      const r = await apiClient.read(d.path, d.encodingManual ? d.encoding : undefined);
      const ce = controllers.get(d.key);
      if (r.binary) { notify('磁盘文件已变为二进制', 'warn'); return; }
      const c = ce && !ce.ctrl.destroyed ? ce.ctrl : null;
      const cur = c ? c.getText() : d.text;
      openDiffModal({
        title: `${d.name} ↔ 磁盘版本`, leftTitle: `磁盘（${fmtTimeShort(r.mtimeMs || Date.now())}）`, rightTitle: `当前编辑器内容`, left: r.text ?? '', right: cur, readOnly: false, path: d.path, allowSaveBack: true,
      });
    } catch (e) { notify(`读取失败：${errorMessage(e)}`, 'error'); }
  };

  const openFolderCompare = (left: string, right: string) => {
    openModal({ type: 'folderDiff', left, right });
  };

  const compareFiles = async (pathA: string, pathB: string) => {
    try {
      const [ra, rb] = await Promise.all([apiClient.read(pathA), apiClient.read(pathB)]);
      if (ra.binary || ra.image || rb.binary || rb.image) {
        const bad = ra.binary || ra.image ? basename(pathA) : basename(pathB);
        notify(`二进制/图片文件不支持文本对比：${bad}`, 'warn', { timeout: 2200 });
        return;
      }
      const maxSize = Math.max(ra.size ?? 0, rb.size ?? 0);
      if (maxSize > 8 * 1024 * 1024 && !confirmLargeDiff(maxSize)) return;
      const left = ra.text ?? ''; const right = rb.text ?? '';
      if (left === right) { notify('两个文件内容完全一致，没有差异', 'info', { timeout: 2000 }); return; }
      openDiffModal({
        title: `${basename(pathA)} ↔ ${basename(pathB)}`, leftTitle: basename(pathA), rightTitle: basename(pathB),
        left, right, readOnly: false, allowSaveBack: true, rightPath: pathB,
      });
    } catch (e) { notify(`读取文件失败：${errorMessage(e)}`, 'error'); }
  };

  const compareWithClipboard = async () => {
    const d = activeDoc();
    const ce = activeController();
    const c = ce && !ce.ctrl.destroyed ? ce.ctrl : null;
    if (!d && !c) { notify('没有打开的文件', 'info', { timeout: 1500 }); return; }
    if (d && (d.binary || d.image || d.largeMode === 'giant')) { notify('当前文件不支持文本对比', 'warn', { timeout: 1800 }); return; }
    let clip = '';
    try { clip = await navigator.clipboard.readText(); }
    catch { notify('无法读取剪贴板（浏览器拒绝访问）', 'error'); return; }
    if (clip.length > 8 * 1024 * 1024 && !confirmLargeDiff(clip.length)) return;
    const cur = c ? c.getText() : (d?.text ?? '');
    if (clip === cur) { notify('剪贴板内容与当前内容一致，没有差异', 'info', { timeout: 2000 }); return; }
    openDiffModal({
      title: `剪贴板 ↔ ${d?.name || '当前内容'}`, leftTitle: '剪贴板', rightTitle: `当前编辑器内容${d && (d.dirty || d.untitled) ? '（未保存）' : ''}`,
      left: clip, right: cur, readOnly: true,
    });
  };

  /* ======================= markdown tools / print ======================= */

  const markdownActive = (): { d: DocModel; c: EditorController } | null => {
    const d = activeDoc();
    const ce = activeController();
    const c = ce && !ce.ctrl.destroyed ? ce.ctrl : null;
    if (!d || !c) { notify('没有打开的文件', 'info', { timeout: 1500 }); return null; }
    if (d.binary || d.image || d.largeMode === 'giant') { notify('当前文件不支持 Markdown 工具', 'warn', { timeout: 1800 }); return null; }
    if (langForDoc(d).id !== 'markdown') { notify('该命令仅适用于 Markdown 文件', 'info', { timeout: 1800 }); return null; }
    return { d, c };
  };

  const insertMarkdownToc = async () => {
    const r = markdownActive();
    if (!r) return;
    if (r.d.readonly) { notify('当前文件为只读', 'warn', { timeout: 1600 }); return; }
    const { generateToc } = await import('./markdownTools');
    const { toc, count } = generateToc(r.c.getText());
    if (!count) { notify('文档中没有标题，无法生成目录', 'info', { timeout: 1800 }); return; }
    const snippet = `<!-- TOC -->\n${toc}\n<!-- /TOC -->\n`;
    r.c.insertText(snippet);
    r.c.focus();
    notify(`已插入目录（${count} 个标题）`, 'success', { timeout: 1800 });
  };

  const formatMarkdownTablesCmd = async () => {
    const r = markdownActive();
    if (!r) return;
    if (r.d.readonly) { notify('当前文件为只读', 'warn', { timeout: 1600 }); return; }
    const { formatMarkdownTables } = await import('./markdownTools');
    let tables = 0;
    let changed = false;
    const res = r.c.replaceSelectionsOrAll((text) => {
      const out = formatMarkdownTables(text);
      tables += out.tables;
      changed = changed || out.changed;
      return out.text;
    });
    if (!res.ok) { notify(`格式化表格失败：${res.error || '未知错误'}`, 'error'); return; }
    if (!tables) { notify('没有找到可格式化的 Markdown 表格', 'info', { timeout: 1800 }); return; }
    if (!changed) { notify(`已检查 ${tables} 个表格，格式已对齐`, 'info', { timeout: 1800 }); return; }
    notify(`已格式化 ${tables} 个 Markdown 表格`, 'success', { timeout: 1800 });
  };

  const checkMarkdownLinks = async () => {
    const r = markdownActive();
    if (!r) return;
    const { findBrokenLinks } = await import('./markdownTools');
    try {
      const issues = await findBrokenLinks(r.c.getText(), r.d.path || '');
      const real = issues.filter((i) => i.severity !== 'info');
      if (!issues.length) { notify('没有发现失效的链接或图片引用', 'success', { timeout: 2000 }); return; }
      if (!real.length && issues.every((i) => i.severity === 'info')) { notify(issues[0].message, 'info', { timeout: 2600 }); return; }
      openModal({ type: 'markdownIssues', title: `链接检查：${r.d.name}`, items: issues });
    } catch (e) { notify(`链接检查失败：${errorMessage(e)}`, 'error'); }
  };

  const printActiveDoc = async () => {
    const d = activeDoc();
    if (!d) { notify('没有可打印的文档', 'info', { timeout: 1500 }); return; }
    if (d.binary || d.image || d.missing || d.largeMode === 'giant') { notify('当前文件不支持打印 / 导出 PDF', 'warn', { timeout: 1800 }); return; }
    const win = window.open('', '_blank');
    if (!win) { notify('浏览器阻止了弹出窗口，请允许本站弹出窗口后重试', 'warn', { timeout: 3000 }); return; }
    try {
      win.document.write('<!DOCTYPE html><html lang="zh-CN"><head><meta charset="utf-8"><title>正在准备打印…</title></head><body style="font-family:system-ui,sans-serif;padding:36px;color:#555;font-size:14px">正在生成打印页面（渲染 Markdown / 图表 / 图片），请稍候…</body></html>');
      win.document.close();
    } catch { /* ignore */ }
    try {
      const mod = await import('./exportDoc');
      const lang = langForDoc(d);
      const isMd = lang.id === 'markdown';
      const stem = d.name.replace(/\.[A-Za-z0-9]+$/, '') || d.name;
      const res = await mod.buildExport(d.text, {
        format: 'html', title: stem, theme: activeTheme(), markdown: isMd,
        math: isMd && S.settings.markdownMath !== false, mermaid: isMd && S.settings.markdownMermaid !== false,
        embedImages: true, sourceName: d.name, docPath: d.path,
      });
      try {
        win.document.open();
        win.document.write(res.content);
        win.document.close();
        const doPrint = () => { try { win.focus(); win.print(); } catch { /* ignore */ } };
        if (win.document.readyState === 'complete') window.setTimeout(doPrint, 250);
        else win.addEventListener('load', () => window.setTimeout(doPrint, 150), { once: true });
        notify('已生成打印页面，在打印对话框中选择「另存为 PDF」即可保存 PDF', 'info', { timeout: 3600 });
        if (res.warnings.length) notify(`打印页面提示：${res.warnings[0]}${res.warnings.length > 1 ? `（另有 ${res.warnings.length - 1} 条）` : ''}`, 'warn', { timeout: 3600 });
      } catch { notify('无法写入打印页面，可能弹窗已被关闭', 'error'); }
    } catch (e) {
      try { win.close(); } catch { /* ignore */ }
      notify(`生成打印页面失败：${errorMessage(e)}`, 'error');
    }
  };

  const revealLocation = async (path: string, line: number, column = 1, selectLength?: number) => {
    if (!path) return;
    const targetLine = Math.max(1, line || 1);
    const targetCol = Math.max(1, column || 1);
    const ctrl = controllers.get(path)?.ctrl;
    if (ctrl && !ctrl.destroyed) {
      // make sure a tab showing this document is active
      const g = activeGroup();
      const inActive = g.tabs.some((t, i) => !t.diff && docKeyOfTab(t) === path && i === g.activeTab);
      if (!inActive) {
        const localIdx = g.tabs.findIndex((t) => !t.diff && docKeyOfTab(t) === path);
        if (localIdx >= 0) activateTab(g.id, localIdx);
        else {
          let other: { gid: string; idx: number } | null = null;
          for (const gg of S.groups) {
            const idx = gg.tabs.findIndex((t) => !t.diff && docKeyOfTab(t) === path);
            if (idx >= 0) { other = { gid: gg.id, idx }; break; }
          }
          if (other) activateTab(other.gid, other.idx);
          else await openDoc(path, { preview: false });
        }
      }
      const d = S.docs.get(path);
      const c = controllers.get(path)?.ctrl;
      if (d?.largeMode === 'giant' && d.giant) giantGotoLine(d, targetLine, targetCol - 1, selectLength);
      else if (c && !c.destroyed) { c.setCursor(targetLine, targetCol); c.focus(); }
      force();
      return;
    }
    await openDoc(path, { line: targetLine, column: targetCol, selectLength, preview: false });
  };

  /* ======================= diff tab / modal ======================= */

  /* ======================= format / minify ======================= */

  const formatActive = async (selectionOnly: boolean) => {
    const d = activeDoc(); const ce = activeController(); const c = ce?.ctrl;
    if (!d || !c) { notify('没有打开的文件', 'info', { timeout: 1500 }); return; }
    if (d.readonly || d.largeMode !== 'normal') { notify('当前文件无法格式化', 'warn', { timeout: 1800 }); return; }
    if (d.binary || d.image) return;
    const lang = langForDoc(d);
    if (!lang.format) { notify('当前语言不支持格式化', 'warn', { timeout: 1800 }); return; }
    const sel = c.view.state.selection.main;
    const text = selectionOnly ? c.view.state.sliceDoc(sel.from, sel.to) : c.getText();
    if (selectionOnly && sel.from === sel.to) { notify('没有选中内容', 'info', { timeout: 1500 }); return; }
    const r = await formatText(lang.format, text, { tabSize: d.tabSize, insertSpaces: d.insertSpaces, languageId: lang.id });
    if (!r.ok || r.text === undefined) { notify(`格式化失败：${r.error || '未知错误'}`, 'error'); return; }
    if (selectionOnly) {
      const selNow = c.view.state.selection.main;
      c.replaceRange(selNow.from, selNow.to, r.text.replace(/\n$/, ''));
    } else {
      const pos = c.view.state.selection.main.head;
      c.replaceRange(0, c.view.state.doc.length, r.text);
      const len = c.view.state.doc.length;
      c.gotoOffset(Math.min(pos, len));
    }
    notify('已格式化', 'success', { timeout: 1600 });
  };

  /** formatOnPaste: format the document after text is pasted (formattable languages only). */
  const formatAfterPaste = async (d: DocModel, c: EditorController) => {
    if (!S.settings.formatOnPaste || d.readonly || d.largeMode !== 'normal' || d.binary || d.image) return;
    if (S.docs.get(d.key) !== d || c.destroyed) return;
    const lang = langForDoc(d);
    if (!lang.format) return;
    const before = c.getText();
    const r = await formatText(lang.format, before, { tabSize: d.tabSize, insertSpaces: d.insertSpaces, languageId: lang.id });
    if (!r.ok || r.text === undefined || c.destroyed || S.docs.get(d.key) !== d) return;
    if (c.getText() !== before) return;
    if (r.text === before) return;
    const pos = c.view.state.selection.main.head;
    c.replaceRange(0, c.view.state.doc.length, r.text);
    c.gotoOffset(Math.min(pos, c.view.state.doc.length));
  };

  const minifyActive = async () => {
    const d = activeDoc(); const c = activeController()?.ctrl;
    if (!d || !c) return;
    if (d.readonly || d.largeMode !== 'normal') { notify('当前文件无法压缩', 'warn', { timeout: 1800 }); return; }
    const lang = langForDoc(d);
    if (lang.format !== 'json') { notify('仅 JSON 支持压缩', 'warn', { timeout: 1800 }); return; }
    const r = await minifyJson(c.getText());
    if (!r.ok || r.text === undefined) { notify(`压缩失败：${r.error}`, 'error'); return; }
    c.replaceRange(0, c.view.state.doc.length, r.text);
    notify('已压缩 JSON', 'success', { timeout: 1600 });
  };

  /* ======================= history (nav) ======================= */

  const pushHistory = (path: string | null, groupId: string, line: number, ch: number) => {
    const last = S.historyStack[S.historyIndex];
    if (last && last.path === path && last.groupId === groupId && last.line === line && last.ch === ch) return;
    S.historyStack = S.historyStack.slice(0, S.historyIndex + 1);
    S.historyStack.push({ path, groupId, line, ch });
    if (S.historyStack.length > 80) S.historyStack.shift();
    S.historyIndex = S.historyStack.length - 1;
  };
  const navBack = async (dir: 1 | -1) => {
    const next = S.historyIndex + dir;
    if (next < 0 || next >= S.historyStack.length) return;
    S.historyIndex = next;
    const item = S.historyStack[next];
    if (!item.path) return;
    await openDoc(item.path, { groupId: groupById(item.groupId) ? item.groupId : S.activeGroup, line: item.line, column: item.ch, silent: true });
  };

  /* ======================= layout sizes ======================= */

  const setSidebarWidth = (w: number) => { S.sidebarWidth = Math.max(180, Math.min(480, w)); applyEditorCssVars(); force(); };

  /* ======================= palette / pickers ======================= */

  const openPalette = (mode: 'files' | 'commands' | 'snippets') => { S.paletteOpen = true; S.paletteMode = mode; force(); };
  const closePalette = () => { S.paletteOpen = false; S.paletteMode = ''; force(); };

  const openPicker = (kind: PickerKind, groupId?: string, tabIndex?: number) => { openModal({ type: 'picker', kind, groupId, tabIndex }); };

  /* ======================= session restore ======================= */

  const restoreSession = async (sess: any): Promise<boolean> => {
    try {
      if (!sess || typeof sess !== 'object') return false;
      const groupsIn = Array.isArray(sess.groups) ? sess.groups : [];
      const groups: GroupState[] = [];
      const validIds = new Set<string>();
      for (const gi of groupsIn) {
        if (!gi || typeof gi.id !== 'string') continue;
        const g = newGroup(gi.id);
        if (gi.preview) g.preview = { enabled: !!gi.preview.enabled, width: typeof gi.preview.width === 'number' ? Math.max(0.3, Math.min(0.5, gi.preview.width)) : 0.4 };
        const tabsIn = Array.isArray(gi.tabs) ? gi.tabs : [];
        for (const t of tabsIn) {
          if (t && t.untitled) {
            const uname = typeof t.untitledName === 'string' && t.untitledName ? t.untitledName : 'Untitled-1';
            g.tabs.push({
              path: 'untitled:' + uname, cursor: t.cursor, scrollTop: typeof t.scrollTop === 'number' ? t.scrollTop : 0, encoding: t.encoding || 'utf-8', bom: !!t.bom,
              eol: (t.eol === 'crlf' || t.eol === 'cr' ? t.eol : 'lf') as Eol, encodingManual: false, eolManual: false,
              languageOverride: t.languageOverride ?? null, pinned: !!t.pinned, external: false, preview: false,
              folded: Array.isArray(t.folded) ? t.folded : undefined, wordWrap: t.wordWrap ?? null,
              untitled: true, untitledName: uname,
            });
            continue;
          }
          if (!t || typeof t.path !== 'string' || !t.path.startsWith('/')) continue;
          g.tabs.push({
            path: t.path, cursor: t.cursor, scrollTop: typeof t.scrollTop === 'number' ? t.scrollTop : 0, encoding: t.encoding || 'utf-8', bom: !!t.bom,
            eol: (t.eol === 'crlf' || t.eol === 'cr' ? t.eol : 'lf') as Eol, encodingManual: !!t.encodingManual, eolManual: !!t.eolManual,
            languageOverride: t.languageOverride ?? null, pinned: !!t.pinned, external: false, preview: false, folded: Array.isArray(t.folded) ? t.folded : undefined, wordWrap: t.wordWrap ?? null,
            giantOffset: typeof t.giantOffset === 'number' && t.giantOffset > 0 ? t.giantOffset : undefined,
          });
        }
        g.activeTab = Math.max(0, Math.min(g.tabs.length - 1, typeof gi.activeTab === 'number' ? gi.activeTab : 0));
        groups.push(g); validIds.add(g.id);
      }
      if (!groups.length) return false;
      let layout: LayoutNode = isValidLayout(sess.layout) ? JSON.parse(JSON.stringify(sess.layout)) : { type: 'leaf', groupId: groups[0].id };
      // ensure all groups are in layout
      let ids = new Set(allGroupIds(layout));
      for (const g of groups) if (!ids.has(g.id)) { layout = splitLeaf(layout, [...ids][0] || groups[0].id, 'row', g.id, false); ids = new Set(allGroupIds(layout)); }
      const pruned = pruneLayout(layout, validIds);
      if (!pruned) return false;
      layout = pruned;
      const inLayout = new Set(allGroupIds(layout));
      const kept = groups.filter((g) => inLayout.has(g.id));
      if (!kept.length) return false;
      S.groups = kept; S.layout = layout;
      S.activeGroup = kept.some((g) => g.id === sess.activeGroup) ? sess.activeGroup : kept[0].id;
      S.closedTabs = Array.isArray(sess.closedTabs) ? sess.closedTabs.filter((t: any) => t && typeof t.path === 'string' && t.path.startsWith('/')).slice(0, 20) : [];
      if (sess.sidebar && typeof sess.sidebar === 'object') {
        S.sidebarOpen = sess.sidebar.open !== false;
        S.sidebarWidth = Math.max(180, Math.min(480, Number(sess.sidebar.width) || 248));
        S.sidebarPanel = typeof sess.sidebar.panel === 'string' && ['files', 'search', 'outline', 'todos', 'recent', 'theme', 'icontheme', 'settings'].includes(sess.sidebar.panel) ? sess.sidebar.panel : 'files';
        if (typeof sess.sidebar.root === 'string' && sess.sidebar.root.startsWith('/')) { S.treeRoot = sess.sidebar.root; }
        S.treeExpanded = new Set(Array.isArray(sess.sidebar.expanded) ? sess.sidebar.expanded.filter((x: any) => typeof x === 'string') : []);
        S.treeScrollTop = Number(sess.sidebar.scrollTop) || 0;
        S.treeScrollLeft = Number(sess.sidebar.scrollLeft) || 0;
      }
      if (sess.preview && typeof sess.preview.width === 'number') S.previewWidth = Math.max(0.3, Math.min(0.5, sess.preview.width));
      // create doc shells (untitled tabs come back with their localStorage draft, if any)
      for (const g of S.groups) for (const t of g.tabs) {
        if (S.docs.has(t.path)) continue;
        if (t.untitled) {
          const uname = t.untitledName || 'Untitled';
          const d = createEmptyDoc(uname, { filesEncoding: S.settings.filesEncoding, filesEol: S.settings.filesEol, tabSize: S.settings.tabSize });
          d.key = t.path; d.path = null; d.untitled = true; d.loadedOnce = true;
          d.name = uname;
          d.encoding = t.encoding || d.encoding; d.encodingName = d.encoding === 'utf-8' ? 'UTF-8' : d.encoding;
          d.eol = (t.eol || 'lf') as Eol; d.languageOverride = t.languageOverride ?? null;
          const loc = readUntitledLocalDraft(uname);
          if (loc && typeof loc.text === 'string') {
            d.text = loc.text; d.savedText = '';
            d.dirty = loc.text.length > 0; d.recoveredDraft = loc.text.length > 0;
            if (typeof loc.tabSize === 'number') d.tabSize = loc.tabSize;
            if (typeof loc.insertSpaces === 'boolean') d.insertSpaces = loc.insertSpaces;
            if (typeof loc.encoding === 'string' && loc.encoding) { d.encoding = loc.encoding; d.encodingName = d.encoding === 'utf-8' ? 'UTF-8' : d.encoding; }
            if (loc.eol === 'crlf' || loc.eol === 'cr' || loc.eol === 'lf') d.eol = loc.eol;
            if (loc.languageOverride) d.languageOverride = loc.languageOverride;
          }
          S.docs.set(d.key, d);
        } else {
          S.docs.set(t.path, makeDocShell(t.path, t));
        }
      }
      // load active tab content
      const ag = activeGroup();
      const at = ag.tabs[ag.activeTab];
      if (at) {
        const d = S.docs.get(at.path)!;
        await loadDocContent(d);
        d.loadedOnce = !d.missing;
        if (d.largeMode === 'giant' && d.giant) {
          if (at.cursor?.line) await giantRead(d, { line: at.cursor.line, targetLine: at.cursor.line, targetColumn: Math.max(0, at.cursor.ch - 1) });
          else if (at.giantOffset && at.giantOffset > 0) await giantRead(d, { offset: at.giantOffset });
        }
      }
      // drafts: the active tab has disk text/mtime loaded now; inactive tabs consume theirs on first load
      pendingDrafts.clear();
      const loadedPaths = new Set<string>();
      for (const d of S.docs.values()) if (!d.untitled && d.path) loadedPaths.add(d.path);
      if (loadedPaths.size) {
        const candsMap = await gatherDraftsFor(loadedPaths);
        for (const [path, cands] of candsMap) {
          const d = S.docs.get(path);
          if (!d) continue;
          if (d.loadedOnce) await applyDraftToDoc(d, cands);
          else pendingDrafts.set(path, cands);
        }
      }
      return true;
    } catch (e) { console.warn('[restoreSession]', e); return false; }
  };

  /* ======================= boot ======================= */

  const boot = async () => {
    if (booted.current) return; booted.current = true;
    try {
      const [settingsRaw, sessionRaw, sysinfo] = await Promise.all([
        apiClient.getSettings().catch(() => ({})),
        apiClient.getSession().catch(() => ({})),
        apiClient.sysinfo().catch(() => null),
      ]);
      S.sysinfo = sysinfo;
      // deep merge settings with defaults
      const merge = (base: any, over: any): any => {
        if (over === undefined || over === null) return base;
        if (Array.isArray(base)) return Array.isArray(over) ? over : base;
        if (typeof base !== 'object' || typeof over !== 'object') return over;
        const out: any = { ...base };
        for (const k of Object.keys(over)) out[k] = k in base ? merge(base[k], over[k]) : over[k];
        return out;
      };
      const settings: Settings = merge(JSON.parse(JSON.stringify(DEFAULT_SETTINGS)), settingsRaw && typeof settingsRaw === 'object' ? settingsRaw : {});
      if (!settings.search || typeof settings.search !== 'object') settings.search = { ...DEFAULT_SETTINGS.search };
      if (!Array.isArray(settings.search.exclude)) settings.search.exclude = [...DEFAULT_SETTINGS.search.exclude];
      if (!Array.isArray(settings.customThemes)) settings.customThemes = [];
      settings.snippets = sanitizeSnippets(settings.snippets);
      if (!Array.isArray(settings.recent)) settings.recent = [];
      if (!Array.isArray(settings.favorites)) settings.favorites = [];
      if (!settings.keymap || typeof settings.keymap !== 'object') settings.keymap = { overrides: {} };
      settings.fontSize = Math.max(9, Math.min(40, Number(settings.fontSize) || 14));
      S.settings = settings;
      // theme
      const t = resolveTheme();
      applyTheme(t);
      setIconTheme(t ? settings.fileIconTheme : 'material'); preloadIconTheme(settings.fileIconTheme);
      applyEditorCssVars();
      // roots
      try {
        const r = await apiClient.roots();
        S.roots = r.roots && r.roots.length ? r.roots : [{ name: 'root', path: '/' }];
      } catch { S.roots = [{ name: 'root', path: '/' }]; }
      S.root = S.sysinfo?.defaultRoot || S.roots[0]?.path || '/';
      S.treeRoot = S.root;
      // session
      let restored = false;
      if (settings.restoreSession && sessionRaw && typeof sessionRaw === 'object' && (sessionRaw as any).schema >= 1) restored = await restoreSession(sessionRaw);
      if (!restored) {
        S.groups = [newGroup('g1')]; S.layout = { type: 'leaf', groupId: 'g1' }; S.activeGroup = 'g1';
        S.treeRoot = S.root;
      }
      if (!S.treeRoot || !S.treeRoot.startsWith('/') || !S.roots.some((r) => isInside(r.path, S.treeRoot))) S.treeRoot = S.root;
      S.ready = true;
      rebuildKeymap();
      force();
      void refreshDir(S.treeRoot);
      // refresh restored expanded dirs (after root load)
      for (const d of [...S.treeExpanded]) if (d !== S.treeRoot && isInside(S.treeRoot, d)) void refreshDir(d);
      void updateTrashCount();
      // external entry ?path=
      const params = new URLSearchParams(location.search);
      const extPath = params.get('path') || params.get('open') || '';
      if (extPath) {
        try {
          const decoded = decodeURIComponent(extPath);
          if (decoded.startsWith('/') && !decoded.startsWith('//')) await openDoc(decoded, { external: true, silent: false });
          else if (/^[A-Za-z]:[\\/]/.test(decoded)) await openDoc(decoded, { external: true, silent: false });
        } catch { /* ignore */ }
      }
      // recovered draft active tab notification
      const ag = activeGroup(); const at = ag.tabs[ag.activeTab];
      if (at && !at.diff) {
        const d = S.docs.get(docKeyOfTab(at));
        if (d?.recoveredDraft) { notify(`已恢复“${d.name}”的未保存草稿`, 'info', { detail: '文件处于未保存状态，保存后草稿清除', timeout: 6000 }); S.draftRecovered++; }
        if (d) S.saveState = d.dirty ? 'unsaved' : 'saved';
      }
      // observers / timers
      window.addEventListener('resize', onResize);
      window.addEventListener('beforeunload', () => { flushDraftsLocal(); saveSessionNow(); });
      window.addEventListener('pagehide', () => { flushDraftsLocal(); });
      window.addEventListener('online', () => { void syncLocalDrafts(); });
      document.addEventListener('visibilitychange', () => {
        if (document.hidden) { flushDraftsLocal(); saveSessionNow(); }
        else { void syncLocalDrafts(); void checkExternalChanges(); }
      });
      window.addEventListener('blur', () => {
        if (S.settings.autoSave === 'onWindowChange') {
          for (const d of S.docs.values()) if (d.dirty && d.path && !d.untitled && !d.readonly) void saveDoc(d, { silent: true });
        }
      });
      window.addEventListener('focus', () => { void checkExternalChanges(); });
      timers['external'] = window.setInterval(() => { void checkExternalChanges(); }, 3000);
      if (window.matchMedia) {
        const mq = window.matchMedia('(prefers-color-scheme: dark)');
        const handler = () => { if (S.settings.appearance === 'system') { const nt = resolveTheme(); if (nt.id !== S.theme.id) applyTheme(nt); force(); } };
        if (mq.addEventListener) mq.addEventListener('change', handler);
      }
      window.addEventListener('keydown', onGlobalKeyDown, true);
      // native context menu suppression except inputs
      document.addEventListener('contextmenu', (e) => {
        const t = e.target as HTMLElement;
        if (t.closest?.('.cm-editor')) return; // CM handles its own (we intercept via domEventHandlers)
        if (t.closest?.('input, textarea')) return;
        e.preventDefault();
      });
      onResize();
    } catch (e) {
      console.error('boot', e);
      S.ready = true;
      notify(`初始化失败：${errorMessage(e)}`, 'error', { sticky: true });
      force();
    }
  };

  function onResize() {
    S.width = window.innerWidth;
    S.narrow = S.width < 1100;
    S.mobile = S.width < 768;
    S.sidebarVisible = S.mobile ? S.sidebarOpen : true;
    force();
  }

  useEffect(() => { void boot(); return () => { /* cleanup on unmount */ const t = timers['external']; if (t) window.clearInterval(t); }; }, []);

  /* ======================= keymap ======================= */

  const rebuildKeymap = () => {
    const map = new Map<string, string>();
    const overrides: Record<string, string[]> = (S.settings.keymap && S.settings.keymap.overrides) || {};
    const set = (combo: string, id: string) => { map.set(normalizeKeyString(combo), id); };
    for (const c of COMMANDS) for (const k of c.keys || []) set(k, c.id);
    for (const [id, keys] of Object.entries(overrides)) {
      // remove existing assignments for this command
      for (const [k, v] of [...map]) if (v === id) map.delete(k);
      for (const k of keys || []) set(k, id);
    }
    keymapRef.current = map;
  };
  const setKeyOverride = (commandId: string, keys: string[] | null) => {
    const overrides = { ...(S.settings.keymap?.overrides || {}) };
    if (keys === null) delete overrides[commandId]; else overrides[commandId] = keys.map(normalizeKeyString);
    applySettings({ keymap: { overrides } }, { persist: true });
    rebuildKeymap();
  };

  const isChordPrefix = (combo: string): boolean => {
    for (const k of keymapRef.current.keys()) if (k.includes(' ') && k.startsWith(combo + ' ')) return true;
    return false;
  };

  const onGlobalKeyDown = (e: KeyboardEvent) => {
    if (!S.ready) return;
    if (e.isComposing || e.keyCode === 229) return;
    const keyStr = keyEventToString(e);
    if (!keyStr) return;
    const normalized = normalizeKeyString(keyStr);
    const target = e.target as HTMLElement;
    const inEditor = !!target?.closest?.('.cm-editor');
    const inInput = !!target?.closest?.('input, textarea, select') || !!target?.isContentEditable;
    // Escape: close menus
    if (e.key === 'Escape') {
      chordRef.current.first = null;
      if (S.ctxMenu) { closeContextMenu(); return; }
    }
    // chords
    const chord = chordRef.current;
    if (chord.first) {
      const combo = chord.first + ' ' + normalized;
      chord.first = null;
      const id = keymapRef.current.get(combo);
      if (id) { e.preventDefault(); e.stopPropagation(); runCommand(id); return; }
    }
    const id = keymapRef.current.get(normalized);
    if (id) {
      // let CodeMirror handle its own keys (save, find, goto line, etc.) — CM has keymap for them
      if (inEditor && editorHandledCommands.has(id)) return;
      // when typing in an input, only allow global commands
      if (inInput && !inEditor && !alwaysGlobalCommands.has(id)) return;
      e.preventDefault(); e.stopPropagation();
      runCommand(id);
      return;
    }
    // chord prefix start (e.g. Ctrl+K)
    if (isChordPrefix(normalized) && !normalized.includes(' ')) {
      // only if the key combo with modifiers is a prefix (Ctrl+K) and not a plain typing key
      if (/^(Ctrl|Alt|Meta)\+/.test(normalized) || normalized === 'Ctrl+K') {
        chordRef.current = { first: normalized, at: Date.now() };
        if (inEditor || !inInput) e.preventDefault();
        window.setTimeout(() => { if (chordRef.current.at === chord.at || chordRef.current.first === normalized) chordRef.current.first = null; }, 1800);
      }
    }
  };

  const editorHandledCommands = new Set(['file.save', 'edit.find', 'edit.replace', 'file.open', 'view.commandPalette', 'go.line', 'edit.undo', 'edit.redo']);

  const alwaysGlobalCommands = new Set([
    'file.save', 'file.saveAll', 'file.saveAs', 'file.open', 'view.commandPalette', 'edit.find', 'edit.replace', 'view.toggleSidebar',
    'view.previewToggle', 'view.wordWrap', 'view.closeTab', 'view.nextTab', 'view.prevTab', 'view.zoomIn', 'view.zoomOut', 'view.zoomReset', 'view.notifications',
    'view.splitRight', 'pref.settings', 'pref.theme', 'view.restoreClosed', 'edit.findNext', 'edit.findPrev', 'view.search', 'view.replaceGlobal', 'view.explorer', 'view.outline', 'pref.language', 'pref.encoding',
    'snippet.insert',
  ]);

  /* ======================= text tools ======================= */

  const copyPlainText = async (text: string): Promise<boolean> => {
    try {
      if (navigator.clipboard?.writeText) { await navigator.clipboard.writeText(text); return true; }
    } catch { /* fall through */ }
    try {
      const ta = document.createElement('textarea');
      ta.value = text; ta.style.position = 'fixed'; ta.style.left = '-9999px'; ta.style.top = '0';
      document.body.appendChild(ta); ta.focus(); ta.select();
      const ok = document.execCommand('copy');
      ta.remove();
      return ok;
    } catch { return false; }
  };

  const textToolTarget = () => {
    const d = activeDoc();
    const ce = activeController();
    const c = ce && !ce.ctrl.destroyed ? ce.ctrl : null;
    return { d, c };
  };

  const notifyToolResult = (res: { ok: boolean; error?: string; changed: boolean }, label: string) => {
    if (!res.ok) { notify(`${label}失败：${res.error || '输入无效'}`, 'error', { timeout: 3000 }); return; }
    if (!res.changed) { notify(`${label}：内容无变化`, 'info', { timeout: 1400 }); return; }
    notify(`${label}完成`, 'success', { timeout: 1400 });
  };

  const runTextTool = (fn: (text: string) => string, label: string) => {
    const { d, c } = textToolTarget();
    if (!d || !c) { notify('没有打开的文本文件', 'info', { timeout: 1600 }); return; }
    if (d.readonly || d.binary || d.image || d.largeMode === 'giant') { notify('当前文件无法修改', 'warn', { timeout: 1800 }); return; }
    notifyToolResult(c.replaceSelectionsOrAll(fn), label);
  };

  const runAsyncTextTool = async (fn: (text: string) => Promise<string>, label: string) => {
    const { d, c } = textToolTarget();
    if (!d || !c) { notify('没有打开的文本文件', 'info', { timeout: 1600 }); return; }
    if (d.readonly || d.binary || d.image || d.largeMode === 'giant') { notify('当前文件无法修改', 'warn', { timeout: 1800 }); return; }
    notifyToolResult(await c.replaceSelectionsOrAllAsync(fn), label);
  };

  const runHashTool = async (alg: 'sha1' | 'sha256') => {
    const { d, c } = textToolTarget();
    if (!d || !c) { notify('没有打开的文本文件', 'info', { timeout: 1600 }); return; }
    if (d.binary || d.image || d.largeMode === 'giant') { notify('当前文件不支持计算哈希', 'warn', { timeout: 1800 }); return; }
    const { text, selected } = c.selectedOrAllText();
    if (!text) { notify('没有可计算的内容', 'info', { timeout: 1400 }); return; }
    const label = alg === 'sha1' ? 'SHA-1' : 'SHA-256';
    const hex = alg === 'sha1' ? sha1Hex(text) : sha256Hex(text);
    const copied = await copyPlainText(hex);
    notify(`${label} 哈希（${selected ? '选区' : '全文'}）${copied ? '已复制' : '生成（复制失败）'}`, copied ? 'success' : 'warn', { detail: hex, timeout: 6000 });
  };

  const runInsertTool = (make: (index: number) => string, label: string) => {
    const { d, c } = textToolTarget();
    if (!d || !c) { notify('没有打开的文本文件', 'info', { timeout: 1600 }); return; }
    if (d.readonly || d.binary || d.image || d.largeMode === 'giant') { notify('当前文件无法修改', 'warn', { timeout: 1800 }); return; }
    if (!c.insertAtSelections(make)) { notify(`${label}失败`, 'error', { timeout: 1800 }); return; }
    notify(label, 'success', { timeout: 1400 });
  };

  const applySnippet = (snippetId: string) => {
    const { d, c } = textToolTarget();
    if (!d || !c) { notify('没有打开的文本文件', 'info', { timeout: 1600 }); return; }
    if (d.readonly || d.binary || d.image || d.largeMode === 'giant') { notify('当前文件无法插入代码片段', 'warn', { timeout: 1800 }); return; }
    const snippet = (S.settings.snippets || []).find((s) => s.id === snippetId);
    if (!snippet) { notify('找不到该代码片段', 'warn', { timeout: 1600 }); return; }
    if (!c.insertSnippet(snippet)) { notify('插入代码片段失败', 'error', { timeout: 1800 }); return; }
    notify(`已插入片段：${snippet.name}`, 'success', { timeout: 1400 });
  };

  /* ======================= command dispatch ======================= */

  const runCommand = (id: string): void => {
    const d = activeDoc();
    const ce = activeController();
    const c = ce && !ce.ctrl.destroyed ? ce.ctrl : null;
    const g = activeGroup();
    const ti = g.activeTab;
    switch (id) {
      case 'file.save': if (d) void (d.untitled || !d.path ? Promise.resolve(openSaveAsForDoc(d)) : saveDoc(d, {})); break;
      case 'file.saveAll': void saveAll(); break;
      case 'file.saveAs': if (d) openSaveAsForDoc(d); break;
      case 'file.newUntitled': newUntitled(); break;
      case 'file.newFile': createEntry(currentExplorerDir(), 'file'); break;
      case 'file.newFolder': createEntry(currentExplorerDir(), 'folder'); break;
      case 'file.upload': pickAndUpload(currentExplorerDir()); break;
      case 'file.open': openPalette('files'); break;
      case 'file.revert':
        if (d && d.path && !d.binary && !d.image) void (async () => {
          if (d.dirty && c) { try { await apiClient.versionSnapshot(d.path!, c.getText()); } catch { /* ignore */ } }
          await reloadTabFromDisk(g.id, ti, true);
        })();
        break;
      case 'file.compareDisk': void compareWithDisk(); break;
      case 'file.compareClipboard': void compareWithClipboard(); break;
      case 'file.history': if (d?.path) openHistory(d.path); else notify('未保存的文件没有历史版本', 'info', { timeout: 1600 }); break;
      case 'file.info': if (d?.path) showFileInfo(d.path); else if (d) notify(`${d.name} · ${fmtBytes(d.text.length)}（未保存）`, 'info'); break;
      case 'file.download': if (d?.path) downloadPath(d.path); break;
      case 'file.export': if (d) openModal({ type: 'exportDoc', docKey: d.key }); else notify('没有可导出的文档', 'info', { timeout: 1600 }); break;
      case 'file.print': void printActiveDoc(); break;
      case 'file.openInNewPage': saveSessionNow(); window.open(new URL(basePath() + '/', location.origin).href, '_blank', 'noopener'); break;
      case 'md.insertToc': void insertMarkdownToc(); break;
      case 'md.formatTables': void formatMarkdownTablesCmd(); break;
      case 'md.checkLinks': void checkMarkdownLinks(); break;
      case 'edit.undo': c?.undo(); break;
      case 'edit.redo': c?.redo(); break;
      case 'edit.find': openFind(false); break;
      case 'edit.replace': openFind(true); break;
      case 'edit.findNext': if (S.findUi.open) findNext(1); else openFind(false); break;
      case 'edit.findPrev': if (S.findUi.open) findNext(-1); else openFind(false); break;
      case 'edit.toggleLineComment': if (c) { if (!c.toggleComment()) notify('当前语言不支持行注释', 'warn', { timeout: 1600 }); } break;
      case 'edit.toggleBlockComment': if (c) { if (!c.toggleBlockComment()) notify('当前语言不支持块注释', 'warn', { timeout: 1600 }); } break;
      case 'edit.formatDocument': void formatActive(false); break;
      case 'edit.formatSelection': void formatActive(true); break;
      case 'edit.minify': void minifyActive(); break;
      case 'edit.transformUpper': c?.transformUpper(); break;
      case 'edit.transformLower': c?.transformLower(); break;
      case 'edit.transformTitle': c?.transformTitle(); break;
      case 'edit.sortAsc': c?.sortLines(false); break;
      case 'edit.sortDesc': c?.sortLines(true); break;
      case 'edit.deleteDuplicateLines': c?.deleteDuplicateLines(); break;
      case 'edit.reverseLines': c?.reverseLines(); break;
      case 'edit.trimTrailing': c?.trimTrailingWhitespace(); break;
      case 'edit.deleteLeading': c?.deleteLeadingWhitespace(); break;
      case 'edit.joinLines': c?.joinLines(); break;
      case 'edit.convertToSpaces': if (c && d) { c.convertIndentation(true, d.tabSize); d.indentManual = true; notify(`已转换为空格缩进（${d.tabSize}）`, 'info', { timeout: 1600 }); } break;
      case 'edit.convertToTabs': if (c && d) { c.convertIndentation(false, d.tabSize); d.indentManual = true; notify('已转换为制表符缩进', 'info', { timeout: 1600 }); } break;
      case 'edit.selectAllMatches': findSelectAll(); break;
      case 'edit.addNextMatch': c?.addNextMatch(); break;
      case 'tool.base64Encode': runTextTool(base64Encode, 'Base64 编码'); break;
      case 'tool.base64Decode': runTextTool(base64Decode, 'Base64 解码'); break;
      case 'tool.urlEncode': runTextTool(urlEncode, 'URL 编码'); break;
      case 'tool.urlDecode': runTextTool(urlDecode, 'URL 解码'); break;
      case 'tool.jsonEscape': runTextTool(jsonEscape, 'JSON 字符串转义'); break;
      case 'tool.jsonUnescape': runTextTool(jsonUnescape, 'JSON 字符串反转义'); break;
      case 'tool.jsonToYaml': void runAsyncTextTool(jsonToYaml, 'JSON 转换为 YAML'); break;
      case 'tool.yamlToJson': void runAsyncTextTool(yamlToJson, 'YAML 转换为 JSON'); break;
      case 'tool.timestampToDate': runTextTool(timestampToDate, '时间戳转换为日期时间'); break;
      case 'tool.dateToTimestamp': runTextTool(dateToTimestamp, '日期时间转换为时间戳'); break;
      case 'tool.insertTimestamp': runInsertTool(() => String(Math.floor(Date.now() / 1000)), '已插入当前 Unix 时间戳'); break;
      case 'tool.insertDateTime': runInsertTool(() => formatLocalDateTime(Date.now()), '已插入当前日期时间'); break;
      case 'tool.insertUuid': runInsertTool(() => makeUuid(), '已插入 UUID'); break;
      case 'tool.hashSha1': void runHashTool('sha1'); break;
      case 'tool.hashSha256': void runHashTool('sha256'); break;
      case 'bookmark.toggle': {
        const r = c?.toggleBookmark();
        if (r) notify(r.added ? `已添加书签（第 ${r.line} 行）` : `已移除书签（第 ${r.line} 行）`, 'info', { timeout: 1400 });
        else notify('没有打开的文件', 'info', { timeout: 1400 });
        break;
      }
      case 'bookmark.next': if (!c || !c.gotoBookmark(1)) notify('没有书签', 'info', { timeout: 1400 }); break;
      case 'bookmark.prev': if (!c || !c.gotoBookmark(-1)) notify('没有书签', 'info', { timeout: 1400 }); break;
      case 'bookmark.clear': {
        if (!c) { notify('没有打开的文件', 'info', { timeout: 1400 }); break; }
        if (c.clearBookmarks()) notify('已清除所有书签', 'info', { timeout: 1400 });
        else notify('没有书签', 'info', { timeout: 1400 });
        break;
      }
      case 'edit.moveLineUp': c?.execKey('Alt-ArrowUp'); break;
      case 'edit.moveLineDown': c?.execKey('Alt-ArrowDown'); break;
      case 'edit.copyLineUp': c?.execKey('Shift-Alt-ArrowUp'); break;
      case 'edit.copyLineDown': c?.execKey('Shift-Alt-ArrowDown'); break;
      case 'edit.deleteLine': c?.execKey('Shift-Ctrl-k'); break;
      case 'edit.insertLineBefore': c?.execKey('Ctrl-Shift-Enter'); break;
      case 'edit.insertLineAfter': c?.execKey('Ctrl-Enter'); break;
      case 'edit.indent': c?.execKey('Ctrl-]'); break;
      case 'edit.outdent': c?.execKey('Ctrl-['); break;
      case 'go.line': openModal({ type: 'gotoLine', groupId: S.activeGroup }); break;
      case 'go.symbol': openModal({ type: 'symbols', groupId: S.activeGroup }); break;
      case 'go.breadcrumb': if (!S.settings.breadcrumbs) notify('面包屑导航已关闭，可在设置 → 外观中开启', 'info', { timeout: 1800 }); else window.dispatchEvent(new CustomEvent('fnpad-focus-breadcrumb')); break;
      case 'go.bracket': c?.execKey('Shift-Ctrl-\\'); break;
      case 'go.back': void navBack(-1); break;
      case 'go.forward': void navBack(1); break;
      case 'go.nextProblem': if (!c || !c.gotoDiagnostic(1)) notify('没有问题', 'info', { timeout: 1400 }); break;
      case 'go.prevProblem': if (!c || !c.gotoDiagnostic(-1)) notify('没有问题', 'info', { timeout: 1400 }); break;
      case 'go.fold': c?.foldAtCursor(); break;
      case 'go.unfold': c?.unfoldAtCursor(); break;
      case 'go.toggleFold': c?.toggleFold(); break;
      case 'go.foldAll': c?.foldAll(); break;
      case 'go.unfoldAll': c?.unfoldAll(); break;
      case 'view.commandPalette': openPalette('commands'); break;
      case 'view.toggleSidebar': toggleSidebar(); break;
      case 'view.explorer': S.sidebarPanel = 'files'; if (S.narrow) S.sidebarOpen = true; else if (!S.sidebarOpen) S.sidebarOpen = true; force(); break;
      case 'view.outline': S.sidebarPanel = 'outline'; S.sidebarOpen = true; force(); break;
      case 'view.todos': S.sidebarPanel = 'todos'; S.sidebarOpen = true; force(); break;
      case 'view.search': openSearchPanel(false); break;
      case 'view.replaceGlobal': openSearchPanel(true); break;
      case 'view.searchDetails': S.search.showDetails = !S.search.showDetails; force(); break;
      case 'view.splitRight': splitEditor(S.activeGroup, 'row'); break;
      case 'view.splitDown': splitEditor(S.activeGroup, 'column'); break;
      case 'view.layoutMenu': openPicker('layout'); break;
      case 'view.mergeGroups': mergeAllGroups(); break;
      case 'view.resetLayout': presetLayout('resetSizes'); S.sidebarWidth = 248; S.previewWidth = 0.4; applyEditorCssVars(); force(); break;
      case 'view.group1': focusGroupByIndex(0); break;
      case 'view.group2': focusGroupByIndex(1); break;
      case 'view.group3': focusGroupByIndex(2); break;
      case 'view.group4': focusGroupByIndex(3); break;
      case 'view.closeTab': void closeTab(g.id, ti); break;
      case 'view.closeAllTabs': void closeAllTabs(g.id); break;
      case 'view.closeOtherGroups': closeOtherGroups(S.activeGroup); break;
      case 'view.restoreClosed': void restoreClosedTab(); break;
      case 'view.nextTab': cycleTab(1); break;
      case 'view.prevTab': cycleTab(-1); break;
      case 'view.previewToggle': togglePreviewPane(); break;
      case 'view.wordWrap': toggleWordWrapForTab(); break;
      case 'view.zoomIn': zoomFont(1); break;
      case 'view.zoomOut': zoomFont(-1); break;
      case 'view.zoomReset': zoomFont(0); break;
      case 'view.notifications': openModal({ type: 'notifications' }); break;
      case 'view.whitespace': applySettings({ showWhitespace: !S.settings.showWhitespace }, { persist: true }); break;
      case 'view.stickyScroll': applySettings({ stickyScroll: !S.settings.stickyScroll }, { persist: true }); break;
      case 'view.wordCount': applySettings({ showWordCount: !S.settings.showWordCount }, { persist: true }); break;
      case 'view.tailFollow': toggleTailFollow(); break;
      case 'view.trash': openModal({ type: 'trash' }); break;
      case 'view.pinTab': pinTab(g.id, ti); break;
      case 'pref.settings': openModal({ type: 'settings' }); break;
      case 'pref.theme': openPicker('theme'); break;
      case 'pref.iconTheme': openPicker('iconTheme'); break;
      case 'pref.language': openPicker('language', S.activeGroup, ti); break;
      case 'pref.encoding': openPicker('encoding', S.activeGroup, ti); break;
      case 'pref.eol': openPicker('eol', S.activeGroup, ti); break;
      case 'pref.indent': openPicker('indent', S.activeGroup, ti); break;
      case 'pref.keyboard': openModal({ type: 'settings', tab: 'keyboard' }); break;
      case 'pref.copyPath': if (d?.path) void copyPath(d.path, 'full'); break;
      case 'snippet.insert': if (!d) notify('没有打开的文本文件', 'info', { timeout: 1600 }); else openPalette('snippets'); break;
      case 'snippet.manage': openModal({ type: 'settings', tab: 'snippets' }); break;
      case 'workbench.focusExplorer': S.sidebarPanel = 'files'; S.sidebarOpen = true; force(); emit('tree-focus'); break;
      case 'workbench.togglePreviewTab': applySettings({ enablePreview: !S.settings.enablePreview }, { persist: true }); break;
      default: break;
    }
  };

  const toggleSidebar = () => { S.sidebarOpen = !S.sidebarOpen; if (!S.sidebarOpen) { /* keep panel */ } scheduleSessionSave(); force(); };

  const zoomFont = (delta: number) => {
    let size = S.settings.fontSize;
    if (delta === 0) size = 14; else size = Math.max(9, Math.min(40, size + delta));
    applySettings({ fontSize: size }, { persist: true });
  };

  const copyPath = async (path: string, kind: 'full' | 'relative' = 'full', silent = false) => {
    let text = path;
    if (kind === 'relative') text = relativePath(path, S.treeRoot || S.root);
    try {
      if (navigator.clipboard && window.isSecureContext) await navigator.clipboard.writeText(text);
      else throw new Error('no clipboard');
    } catch {
      try { const ta = document.createElement('textarea'); ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0'; document.body.appendChild(ta); ta.select(); document.execCommand('copy'); ta.remove(); } catch { /* ignore */ }
    }
    if (!silent) notify(kind === 'relative' ? '已复制相对路径' : '已复制路径', 'success', { detail: text, timeout: 1600 });
  };

  const openEditorContextMenu = (e: MouseEvent, d: DocModel, _c: EditorController) => {
    const isMdDoc = langForDoc(d).id === 'markdown';
    const mdItems: import('./commands').CtxMenuItem[] = isMdDoc ? [{
      label: 'Markdown 工具', submenu: [
        { label: '插入目录（TOC）', onClick: () => runCommand('md.insertToc'), disabled: d.readonly || d.largeMode === 'giant' },
        { label: '格式化文档中的所有表格', onClick: () => runCommand('md.formatTables'), disabled: d.readonly || d.largeMode === 'giant' },
        { separator: true },
        { label: '检查链接与图片引用', onClick: () => runCommand('md.checkLinks') },
      ],
    }] : [];
    const items: import('./commands').CtxMenuItem[] = [
      { label: '剪切', shortcut: 'Ctrl+X', onClick: () => document.execCommand('cut') },
      { label: '复制', shortcut: 'Ctrl+C', onClick: () => document.execCommand('copy') },
      { label: '粘贴', shortcut: 'Ctrl+V', onClick: () => document.execCommand('paste') },
      { separator: true },
      { label: '撤销', shortcut: 'Ctrl+Z', onClick: () => activeController()?.ctrl.undo() },
      { label: '重做', shortcut: 'Ctrl+Y', onClick: () => activeController()?.ctrl.redo() },
      { separator: true },
      { label: '全选', shortcut: 'Ctrl+A', onClick: () => activeController()?.ctrl.selectAll() },
      { separator: true },
      { label: '查找', shortcut: 'Ctrl+F', onClick: () => openFind(false) },
      { label: '替换', shortcut: 'Ctrl+H', onClick: () => openFind(true) },
      { separator: true },
      { label: '切换行注释', shortcut: 'Ctrl+/', onClick: () => runCommand('edit.toggleLineComment') },
      { label: '切换块注释', shortcut: 'Shift+Alt+A', onClick: () => runCommand('edit.toggleBlockComment') },
      { label: '格式化文档', shortcut: 'Shift+Alt+F', onClick: () => void formatActive(false), disabled: !langForDoc(d).format },
      { label: '文本转换', submenu: [
        { label: 'Base64 编码', onClick: () => runCommand('tool.base64Encode') },
        { label: 'Base64 解码', onClick: () => runCommand('tool.base64Decode') },
        { label: 'URL 编码', onClick: () => runCommand('tool.urlEncode') },
        { label: 'URL 解码', onClick: () => runCommand('tool.urlDecode') },
        { separator: true },
        { label: '转义为 JSON 字符串', onClick: () => runCommand('tool.jsonEscape') },
        { label: '反转义 JSON 字符串', onClick: () => runCommand('tool.jsonUnescape') },
        { label: 'JSON → YAML', onClick: () => runCommand('tool.jsonToYaml') },
        { label: 'YAML → JSON', onClick: () => runCommand('tool.yamlToJson') },
        { separator: true },
        { label: '时间戳 → 日期时间', onClick: () => runCommand('tool.timestampToDate') },
        { label: '日期时间 → 时间戳', onClick: () => runCommand('tool.dateToTimestamp') },
        { label: '插入当前时间戳', onClick: () => runCommand('tool.insertTimestamp') },
        { label: '插入当前日期时间', onClick: () => runCommand('tool.insertDateTime') },
        { label: '插入 UUID', onClick: () => runCommand('tool.insertUuid') },
        { separator: true },
        { label: '计算 SHA-1 并复制', onClick: () => runCommand('tool.hashSha1') },
        { label: '计算 SHA-256 并复制', onClick: () => runCommand('tool.hashSha256') },
      ] },
      { separator: true },
      { label: '书签', submenu: [
        { label: '切换行书签', shortcut: 'Ctrl+Alt+B', onClick: () => runCommand('bookmark.toggle') },
        { label: '下一个书签', shortcut: 'Ctrl+F2', onClick: () => runCommand('bookmark.next') },
        { label: '上一个书签', shortcut: 'Ctrl+Shift+F2', onClick: () => runCommand('bookmark.prev') },
        { separator: true },
        { label: '清除所有书签', onClick: () => runCommand('bookmark.clear') },
      ] },
      ...mdItems,
      (() => {
        const langId = langForDoc(d).id;
        const applicable = (S.settings.snippets || []).filter((s) => snippetApplies(s, langId));
        const sub: import('./commands').CtxMenuItem[] = applicable.map((s) => ({
          label: s.name,
          shortcut: s.prefix ? `${s.prefix} + Tab` : undefined,
          onClick: () => applySnippet(s.id),
          disabled: d.readonly || d.largeMode === 'giant',
        }));
        if (!sub.length) sub.push({ label: '当前语言没有可用片段', disabled: true });
        sub.push(
          { separator: true },
          { label: '插入代码片段…', onClick: () => openPalette('snippets'), disabled: d.readonly || d.largeMode === 'giant' },
          { label: '管理代码片段…', onClick: () => openModal({ type: 'settings', tab: 'snippets' }) },
        );
        return { label: '代码片段', submenu: sub };
      })(),
      { label: '命令面板…', shortcut: 'Ctrl+Shift+P', onClick: () => openPalette('commands') },
      { label: '转到行/列…', shortcut: 'Ctrl+G', onClick: () => openModal({ type: 'gotoLine', groupId: S.activeGroup }) },
      { separator: true },
      { label: '导出文档（HTML / 纯文本）…', onClick: () => runCommand('file.export'), disabled: d.binary || d.image || d.largeMode === 'giant' },
      { label: '打印 / 导出为 PDF…', onClick: () => runCommand('file.print'), disabled: d.binary || d.image || d.largeMode === 'giant' },
      { label: '在新页面中打开（全页显示）', onClick: () => runCommand('file.openInNewPage') },
      { separator: true },
      { label: '复制路径', onClick: () => d.path && void copyPath(d.path, 'full') },
      { label: '历史版本…', onClick: () => d.path && openHistory(d.path), disabled: !d.path },
    ];
    showContextMenu(e.clientX, e.clientY, items);
  };

  /* ======================= exported command surface ======================= */

  const api = {
    // state
    S, force, notify, updateToast, closeToast, openModal, closeModal, showContextMenu, closeContextMenu,
    applySettings, setTheme, activeTheme, persistSettings, saveSessionNow, scheduleSessionSave, rebuildKeymap, setKeyOverride,
    // files
    openDoc, newUntitled, closeTab, closeTabs, closeOtherTabs, closeTabsToRight, closeAllTabs, restoreClosedTab, activateTab, cycleTab, pinTab,
    splitEditor, closeGroup, closeOtherGroups, mergeAllGroups, presetLayout, moveTab, moveTabToNewGroup, focusGroup, focusGroupByIndex,
    saveDoc, saveAll, openSaveAsForDoc, reloadTabFromDisk, reloadTabFromDiskAny, replaceDocText, compareWithDisk, compareWithDiskForDoc, compareFiles, openFolderCompare, compareWithClipboard, openDiffModal, confirmLargeDiff, restoreVersionToEditor,
    printActiveDoc, insertMarkdownToc, formatMarkdownTablesCmd, checkMarkdownLinks, revealLocation,
    setEncodingForTab, setBomForTab, setEolForTab, setIndentForTab, setLanguageForTab, toggleWordWrapForTab, togglePreviewPane, closePreviewPane, openHistory, openModalRef: openModal,
    // explorer
    refreshDir, refreshTree, toggleDir, openFolderAsRoot, locateInTree, createEntry, submitInlineEdit, cancelInlineEdit, renameEntry, openBatchRename, openBatchConvert, batchRename, batchConvertFiles, deleteEntries, copyEntries, pasteInto, moveEntriesTo,
    pickAndUpload, uploadFiles, downloadPath, toggleFavorite, showFileInfo, currentExplorerDir, updateTrashCount, updatePathsAfterMove, sortEntries,
    // find / search
    openFind, changeFindParams, findNext, findReplaceOne, findReplaceAll, findSelectAll, closeFind, syncFindUiFromController, findStateFor,
    openSearchPanel, setSearchMode, scheduleGlobalSearch, runGlobalSearch, stopGlobalSearch, openSearchHit, promptReplaceAll, performGlobalReplace, addFindHistory,
    // misc
    openPalette, closePalette, openPicker, runCommand, applySnippet, toggleSidebar, zoomFont, copyPath, formatActive, minifyActive, toggleTailFollow, stopTailFollow,
    // giant file paged viewer
    giantNextPage, giantPrevPage, giantFirstPage, giantLastPage, giantGotoLine, giantReload, giantSetEncoding, giantSetSearchOpen,
    giantUpdateSearchOpts, giantRunSearch, giantStopSearch, giantGotoHit, giantSearchNext, giantHitIndex, giantReplaceDisallowed,
    pushHistory, navBack, setSidebarWidth, pendingView, getActiveController: () => controllers.get(activeDoc()?.key || '')?.ctrl || null,
    getController: (key: string) => controllers.get(key)?.ctrl || null, diffHosts, activeDoc, activeController, activeGroup, activeTabOf, docKeyOfTab, groupById, isKeyReferenced, makeDocShell,
    langForDoc, validateAndDiagnose, recomputeDirty, convertPreviewTab,
    onEditorContextMenu: openEditorContextMenu,
    // lifecycle
    mountController, destroyController,
  };
  // expose S for components via returned object
  (api as any).state = S;
  return api;
}

export type AppApi = ReturnType<typeof useApp>;

let toastSeq = 0;
