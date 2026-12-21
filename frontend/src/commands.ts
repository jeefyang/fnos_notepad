import type { TabSession, Eol } from './types';

export interface CtxMenuItem {
  label?: string;
  shortcut?: string;
  onClick?: () => void;
  disabled?: boolean;
  danger?: boolean;
  separator?: boolean;
  checked?: boolean;
  submenu?: CtxMenuItem[];
}

export interface ModalBase { type: string; }

export interface ConfirmButton { label: string; value: string; primary?: boolean; danger?: boolean; }

export type ModalState =
  | { type: 'settings'; tab?: string }
  | { type: 'trash' }
  | { type: 'history'; path: string; name: string }
  | { type: 'fileInfo'; path: string }
  | { type: 'saveAs'; docKey: string }
  | { type: 'exportDoc'; docKey: string }
  | { type: 'notifications' }
  | { type: 'diff'; title: string; leftTitle: string; rightTitle: string; left: string; right: string; readOnly?: boolean; path?: string | null; rightPath?: string | null; allowRestore?: boolean; restoreVersionId?: string; allowSaveBack?: boolean; rightIsDisk?: boolean }
  | { type: 'symbols'; groupId?: string }
  | { type: 'gotoLine'; groupId?: string }
  | { type: 'picker'; kind: PickerKind; groupId?: string; tabIndex?: number }
  | {
    type: 'replaceAllConfirm';
    mode: 'open' | 'root';
    files: { path: string; name: string; count: number; openDirty: boolean }[];
    totalMatches: number;
    openCount: number;
    onConfirm: () => void;
    onConfirmOpen?: (files: { path: string; name: string; count: number; openDirty: boolean }[]) => void;
  }
  | { type: 'externalConflict'; path: string; groupId: string; tabIndex: number; currentMtimeMs: number; size: number; editorText: string }
  | { type: 'encodingError'; groupId: string; tabIndex: number; message: string; char?: { char: string; line: number; column: number; codePoint: number } }
  | { type: 'unsaved'; message: string; detail?: string; buttons: ConfirmButton[]; resolve: (v: string) => void }
  | { type: 'confirm'; title: string; message: string; detail?: string; confirmLabel?: string; cancelLabel?: string; danger?: boolean; extra?: { label: string; value: string }[]; resolve: (v: string) => void }
  | { type: 'prompt'; title: string; label?: string; value: string; placeholder?: string; confirmLabel?: string; selectStem?: boolean; validate?: (v: string) => string | null; onConfirm: (v: string) => Promise<void> | void }
  | { type: 'error'; title: string; message: string; detail?: string }
  | { type: 'batchRename'; paths: string[] }
  | { type: 'batchConvert'; paths: string[] }
  | { type: 'folderDiff'; left: string; right: string }
  | { type: 'markdownIssues'; title: string; items: { line: number; column: number; message: string; severity: 'error' | 'warn' | 'info'; text?: string }[] }
  | { type: 'themeEditor' };

export type PickerKind = 'language' | 'encoding' | 'theme' | 'iconTheme' | 'eol' | 'indent' | 'layout' | 'tabOverflow';

export interface FileClipboard { paths: string[]; cut: boolean; }

export interface SearchHitResult {
  line: number; column: number; endColumn: number; lineText: string; matchText: string; endLine?: number; endLineText?: string; endLineColumn?: number;
}
export interface SearchFileResult {
  path: string; name: string; hits: SearchHitResult[]; count: number;
}
export interface SearchState {
  mode: 'open' | 'root';
  query: string;
  replacement: string;
  showReplace: boolean;
  caseSensitive: boolean;
  wholeWord: boolean;
  regex: boolean;
  preserveCase: boolean;
  include: string;
  exclude: string;
  useIgnoreFiles: boolean;
  showDetails: boolean;
  results: SearchFileResult[];
  running: boolean;
  done: boolean;
  totalMatches: number;
  filesScanned: number;
  filesWithMatches: number;
  truncated: boolean;
  error: string | null;
  selectedHit: { path: string; line: number; column: number } | null;
  collapsedFiles: Set<string>;
  abort: AbortController | null;
  historyIndex: number;
  replaceHistoryIndex: number;
  /** Root directory the user confirmed for an unfiltered root-mode search. */
  fullAckKey: string | null;
}

export interface NavEntry { path: string | null; groupId: string; line: number; ch: number; }

export interface ToastItem {
  id: number;
  kind: 'info' | 'success' | 'warn' | 'error';
  message: string;
  detail?: string;
  actionLabel?: string;
  onAction?: () => void | Promise<void>;
  sticky?: boolean;
  progress?: number;
  createdAt: number;
}

export interface DiffSpec {
  title: string;
  leftTitle: string;
  rightTitle: string;
  left: string;
  right: string;
  readOnly?: boolean;
  path?: string | null;
  rightPath?: string | null;
  allowRestore?: boolean;
  restoreVersionId?: string;
  allowSaveBack?: boolean;
  rightIsDisk?: boolean;
}

export interface TabDiff extends TabSession {
  diff?: DiffSpec;
}

export type PanelId = 'files' | 'search' | 'recent' | 'theme' | 'settings';

export interface OpenDocOptions {
  external?: boolean;
  preview?: boolean;
  line?: number;
  column?: number;
  selectLength?: number;
  scrollTop?: number;
  groupId?: string;
  encoding?: string;
  encodingManual?: boolean;
  silent?: boolean;
  focus?: boolean;
  restoreSession?: TabSession;
  discardDraft?: boolean;
  noTreeReveal?: boolean;
}

export type { Eol };
