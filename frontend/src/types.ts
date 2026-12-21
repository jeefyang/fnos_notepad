export type Eol = 'lf' | 'crlf' | 'cr';

export interface Health {
  ok: boolean;
  name: string;
  version: string;
  pid: number;
  rssBytes: number;
  rssMb: number;
  uptimeMs: number;
  base: string;
  gatewayPrefix: string;
  listen: string;
}

export interface Sysinfo {
  name: string;
  app: string;
  version: string;
  platform: string;
  arch: string;
  pid: number;
  base: string;
  gatewayPrefix: string;
  listen: string;
  accessMode: 'root' | 'authorized' | string;
  roots: string[];
  accessiblePaths: string[];
  dataSharePaths: string[];
  defaultRoot?: string;
  volumes?: { name: string; path: string }[];
  runUser?: string;
  logFile: string;
  stateDir?: string;
  maxFullReadBytes: number;
  uploadMaxBytes?: number;
  searchMaxFileBytes?: number;
  defaultThresholds: { largeBytes: number; hugeBytes: number };
}

export interface Entry {
  name: string;
  path: string;
  kind: 'file' | 'dir' | 'image';
  size: number;
  mtimeMs: number;
  readable: boolean;
  image: boolean;
}

export interface StatInfo {
  path: string;
  exists: boolean;
  isDir: boolean;
  size: number;
  mtimeMs: number;
  image: boolean;
  readonly: boolean;
}

export interface ReadTextResult {
  binary: boolean;
  image: boolean;
  pdf?: boolean;
  mime: string;
  text: string | null;
  path?: string;
  name?: string;
  size?: number;
  mtimeMs?: number;
  encoding?: string;
  encodingName?: string;
  bom?: boolean;
  eol?: Eol;
  replacementCount?: number;
  readonly?: boolean;
}

export interface WriteResult {
  path: string;
  size: number;
  mtimeMs: number;
  versionId: string | null;
  versionSaved: boolean;
  encoding: string;
  eol: Eol;
}

export interface ReadRangeResult {
  path: string;
  offset: number;
  end: number;
  size: number;
  mtimeMs: number;
  text: string;
  encoding: string;
  bom?: boolean;
  eol?: Eol;
  firstLine: number;
  lastLine?: number;
  totalLines: number;
  eof: boolean;
  truncatedLine: boolean;
  partialStart?: boolean;
}

export interface TailResult {
  offset: number;
  size: number;
  mtimeMs: number;
  text: string;
  reset?: boolean;
}

export interface VersionItem {
  id: string;
  createdAt: number;
  size: number;
  mtimeMs: number;
}

export interface TrashItem {
  id: string;
  name: string;
  originalPath: string;
  deletedAt: number;
  isDir: boolean;
  size: number;
}

export interface SearchHit {
  line: number;
  column: number;
  endColumn: number;
  lineText: string;
  matchText: string;
  endLine?: number;
  endLineText?: string;
}

export interface SearchFileResult {
  path: string;
  name: string;
  hits: SearchHit[];
  count: number;
}

export interface ReplaceResultItem {
  path: string;
  changed: boolean;
  replacements: number;
  mtimeMs: number;
  size: number;
  versionId: string | null;
}

export interface ReplaceResult {
  filesChanged: number;
  replacements: number;
  skipped: string[];
  failed: string[];
  results: ReplaceResultItem[];
  dryRun: boolean;
}

export interface StateInfo {
  stateDir: string;
  drafts: number;
  trash: number;
  versionsCount: number;
  versionsBytes: number;
}

export interface DraftItem {
  id: string;
  path: string;
  savedAt: number;
  size: number;
  baseMtimeMs?: number;
}

export interface ApiErrorShape {
  status: number;
  code: string;
  message: string;
  detail?: unknown;
  current?: { mtimeMs: number; size: number };
}

/* ---------------- settings ---------------- */
export type Appearance = 'dark' | 'light' | 'system';
export type FileIconThemeId = string;

export interface Settings {
  appearance: Appearance;
  darkTheme: string;
  lightTheme: string;
  fileIconTheme: FileIconThemeId;
  fontSize: number;
  lineHeight: number;
  fontFamily: string;
  tabSize: number;
  wordWrap: 'auto' | 'on' | 'off';
  showWhitespace: boolean;
  showWordCount: boolean;
  lineNumbers: 'on' | 'off' | 'relative' | 'interval';
  cursorBlinking: 'blink' | 'smooth' | 'solid' | 'phase';
  cursorStyle: 'line' | 'block' | 'underline';
  smoothScrolling: boolean;
  indentGuides: boolean;
  stickyScroll: boolean;
  bracketPairColorization: boolean;
  bracketPairGuides: 'active' | 'all' | 'off';
  occurrencesHighlight: boolean;
  unicodeHighlight: boolean;
  autoClosingBrackets: 'always' | 'languageDefined' | 'beforeWhitespace' | 'never';
  autoClosingQuotes: 'always' | 'languageDefined' | 'beforeWhitespace' | 'never';
  autoSurround: 'languageDefined' | 'always' | 'never';
  multiCursorPaste: 'spread' | 'full';
  multiCursorModifier: 'alt' | 'ctrlCmd';
  smartHome: boolean;
  scrollBeyondLastLine: boolean;
  autoSave: 'off' | 'afterDelay' | 'onFocusChange' | 'onWindowChange';
  autoSaveDelay: number;
  formatOnSave: boolean;
  formatOnPaste: boolean;
  detectIndentation: boolean;
  trimTrailingWhitespace: boolean;
  insertFinalNewline: boolean;
  trimFinalNewlines: boolean;
  filesEol: 'auto' | 'lf' | 'crlf';
  filesEncoding: string;
  breadcrumbs: boolean;
  search: {
    caseSensitive: boolean;
    wholeWord: boolean;
    regex: boolean;
    preserveCase: boolean;
    exclude: string[];
    useIgnoreFiles: boolean;
    maxResults: number;
    maxFileBytes: number;
  };
  searchHistory: string[];
  replaceHistory: string[];
  tabOverflow: 'scroll';
  enablePreview: boolean;
  maxGroups: number;
  restoreSession: boolean;
  externalOpenReuse: boolean;
  favorites: string[];
  treeSort: 'name' | 'mtime' | 'size';
  foldersFirst: boolean;
  languageOverrides: Record<string, string>;
  autoReloadOnExternalChange: boolean;
  historyKeep: number;
  historyMaxBytes: number;
  trashEnabled: boolean;
  trashRetentionDays: number;
  largeThresholdBytes: number;
  hugeThresholdBytes: number;
  editableLimitBytes: number;
  keymap: { overrides: Record<string, string[]> };
  customThemes: unknown[];
  recent: string[];
  showHidden: boolean;
  showOverviewRuler: boolean;
  seedFindFromSelection: boolean;
  markdownMath: boolean;
  markdownMermaid: boolean;
  uiDensity: 'comfortable' | 'compact';
  reduceMotion: boolean;
  editorLetterSpacing: number;
  snippets: SnippetDef[];
}

export interface SnippetDef {
  id: string;
  name: string;
  prefix: string;
  scope: string;
  body: string;
  description?: string;
}

export const DEFAULT_SNIPPETS: SnippetDef[] = [
  {
    id: 'default-meeting', name: '会议记录', prefix: 'meeting', scope: 'markdown',
    description: '包含日期、议题、结论与待办的会议笔记模板',
    body: [
      '# ${1:会议标题}', '', '- 日期：${date} ${time}', '- 参会人：', '- 主题：', '',
      '## 议题', '', '1. ', '', '## 结论', '', '- ', '', '## 待办', '', '- [ ] ',
    ].join('\n'),
  },
  {
    id: 'default-daily', name: '每日笔记', prefix: 'daily', scope: 'markdown',
    description: '当天完成事项、明日计划与备注',
    body: [
      '# ${date} 日记', '', '## 今日完成', '- ', '', '## 明日计划', '- ', '', '## 备注', '',
    ].join('\n'),
  },
  {
    id: 'default-todo', name: '待办事项', prefix: 'todo', scope: 'markdown',
    description: 'Markdown 任务清单项',
    body: '- [ ] ${1:待办事项}',
  },
  {
    id: 'default-now', name: '当前日期时间', prefix: 'now', scope: '',
    description: '插入当前日期与时间（所有语言可用）',
    body: '${date} ${time}',
  },
  {
    id: 'default-frontmatter', name: '文档 Frontmatter', prefix: 'fm', scope: 'markdown',
    description: 'Markdown 元数据头部',
    body: ['---', 'title: ${1:标题}', 'date: ${date}', 'tags: [${2:标签}]', '---', ''].join('\n'),
  },
  {
    id: 'default-codeblock', name: '代码块', prefix: 'code', scope: 'markdown',
    description: '带语言与代码占位符的围栏代码块',
    body: ['```${1:语言}', '${2:代码}', '```'].join('\n'),
  },
  {
    id: 'default-table', name: 'Markdown 表格', prefix: 'table', scope: 'markdown',
    description: '两列表格骨架',
    body: ['| ${1:列 1} | ${2:列 2} |', '| --- | --- |', '| ${3:内容} | ${4:内容} |'].join('\n'),
  },
  {
    id: 'default-fn', name: '函数定义', prefix: 'fn', scope: 'javascript',
    description: 'JavaScript 函数骨架',
    body: ['function ${1:name}(${2:参数}) {', '  ${0}', '}'].join('\n'),
  },
];

export const DEFAULT_SEARCH_EXCLUDE = [
  '**/node_modules/**',
  '**/.git/**',
  '**/@eaDir/**',
  '**/#recycle/**',
  '**/.Trash/**',
  '**/.DS_Store',
];

export const DEFAULT_SETTINGS: Settings = {
  appearance: 'dark',
  darkTheme: 'one-dark',
  lightTheme: 'one-light',
  fileIconTheme: 'material',
  fontSize: 14,
  lineHeight: 25,
  fontFamily: '"JetBrains Mono", "Cascadia Code", "Sarasa Mono SC", "Noto Sans Mono CJK SC", ui-monospace, Consolas, monospace',
  tabSize: 4,
  wordWrap: 'auto',
  showWhitespace: false,
  showWordCount: true,
  lineNumbers: 'on',
  cursorBlinking: 'blink',
  cursorStyle: 'line',
  smoothScrolling: true,
  indentGuides: true,
  stickyScroll: true,
  bracketPairColorization: true,
  bracketPairGuides: 'active',
  occurrencesHighlight: true,
  unicodeHighlight: true,
  autoClosingBrackets: 'languageDefined',
  autoClosingQuotes: 'languageDefined',
  autoSurround: 'languageDefined',
  multiCursorPaste: 'spread',
  multiCursorModifier: 'alt',
  smartHome: true,
  scrollBeyondLastLine: true,
  autoSave: 'off',
  autoSaveDelay: 2000,
  formatOnSave: false,
  formatOnPaste: false,
  detectIndentation: true,
  trimTrailingWhitespace: false,
  insertFinalNewline: false,
  trimFinalNewlines: false,
  filesEol: 'auto',
  filesEncoding: 'utf8',
  breadcrumbs: true,
  search: {
    caseSensitive: false,
    wholeWord: false,
    regex: false,
    preserveCase: false,
    exclude: [...DEFAULT_SEARCH_EXCLUDE],
    useIgnoreFiles: true,
    maxResults: 2000,
    maxFileBytes: 8 * 1024 * 1024,
  },
  searchHistory: [],
  replaceHistory: [],
  tabOverflow: 'scroll',
  enablePreview: true,
  maxGroups: 4,
  restoreSession: true,
  externalOpenReuse: true,
  favorites: [],
  treeSort: 'name',
  foldersFirst: true,
  languageOverrides: {},
  autoReloadOnExternalChange: false,
  historyKeep: 5,
  historyMaxBytes: 8 * 1024 * 1024,
  trashEnabled: true,
  trashRetentionDays: 30,
  largeThresholdBytes: 2 * 1024 * 1024,
  hugeThresholdBytes: 16 * 1024 * 1024,
  editableLimitBytes: 64 * 1024 * 1024,
  keymap: { overrides: {} },
  customThemes: [],
  recent: [],
  showHidden: false,
  showOverviewRuler: true,
  seedFindFromSelection: true,
  markdownMath: true,
  markdownMermaid: true,
  uiDensity: 'comfortable',
  reduceMotion: false,
  editorLetterSpacing: 0,
  snippets: DEFAULT_SNIPPETS.map((s) => ({ ...s })),
};

/* ---------------- session ---------------- */
export interface CursorSession {
  line: number;
  ch: number;
}

export interface TabSession {
  path: string;
  cursor?: CursorSession;
  scrollTop?: number;
  encoding?: string;
  bom?: boolean;
  eol?: Eol;
  encodingManual?: boolean;
  eolManual?: boolean;
  languageOverride?: string | null;
  pinned?: boolean;
  external?: boolean;
  preview?: boolean;
  folded?: [number, number][];
  wordWrap?: 'on' | 'off' | null;
  giantOffset?: number;
  untitled?: boolean;
  untitledName?: string;
  diff?: { left?: string; right?: string; leftText?: string; rightText?: string; title?: string };
}

export interface GroupSession {
  id: string;
  tabs: TabSession[];
  activeTab: number;
  preview?: { enabled: boolean; width?: number };
}

export interface LayoutLeaf {
  type: 'leaf';
  groupId: string;
}
export interface LayoutSplit {
  type: 'split';
  dir: 'row' | 'column';
  sizes: number[];
  children: LayoutNode[];
}
export type LayoutNode = LayoutLeaf | LayoutSplit;

export interface SessionState {
  schema: 2;
  layout: LayoutNode;
  groups: GroupSession[];
  activeGroup: string;
  closedTabs: TabSession[];
  sidebar: {
    open: boolean;
    width: number;
    panel?: string;
    root: string;
    expanded: string[];
    scrollTop: number;
    scrollLeft?: number;
  };
  preview: { width: number; narrowMode: 'edit' | 'preview' };
  recent?: string[];
  keymap?: Record<string, unknown>;
  collapsedSidebar?: boolean;
}

export interface TreeNode {
  entry: Entry;
  depth: number;
  chain?: string[];
  chainPaths?: string[];
}

export interface DirCompareEntry {
  rel: string;
  status: 'added' | 'removed' | 'different' | 'type';
  leftPath?: string | null;
  rightPath?: string | null;
  leftSize?: number | null;
  rightSize?: number | null;
  leftMtimeMs?: number | null;
  rightMtimeMs?: number | null;
  leftIsDir?: boolean | null;
  rightIsDir?: boolean | null;
}

export interface DirCompareResult {
  left: string;
  right: string;
  entries: DirCompareEntry[];
  counts: { same: number; added: number; removed: number; different: number };
  truncated: boolean;
}

export interface TodoItem {
  path: string;
  name: string;
  line: number;
  column: number;
  kind: string;
  text: string;
}

export interface TodoScanResult {
  root: string;
  items: TodoItem[];
  total: number;
  truncated: boolean;
  scannedFiles: number;
  elapsedMs: number;
}

export interface IconPackStoredMeta {
  id: string;
  name: string;
  icons: number;
  createdAt: number;
  size: number;
  previews?: [string, string][];
}
