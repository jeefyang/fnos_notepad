import { EditorState, EditorSelection, Text, Transaction, type Extension } from '@codemirror/state';
import { EditorView, keymap, runScopeHandlers, type ViewUpdate } from '@codemirror/view';
import {
  undo, redo, toggleLineComment, toggleBlockComment, selectParentSyntax, indentMore, indentLess, insertTab,
  cursorMatchingBracket, addCursorAbove, addCursorBelow,
} from '@codemirror/commands';
import { foldEffect, foldedRanges, foldAll, unfoldAll, foldCode, unfoldCode, type LanguageSupport } from '@codemirror/language';
import { selectNextOccurrence, selectSelectionMatches } from '@codemirror/search';
import { buildEditorExtensions, createCompartments, setSearchHighlight, buildThemeCompartment, buildEditorAttrs, buildMouseCompartment, buildWrapCompartment, buildGutterCompartment, buildIndentCompartment, buildBracketsCompartment, buildWhitespaceCompartment, buildUnicodeCompartment, buildLanguageCompartment, buildCommentCompartment, type Compartments } from './setup';
import { loadLanguageSupport, type LangInfo, getLang } from './languages';
import { logFilterField, setLogFilterEffect, stepLogFilterEffect, type LogFilterConfig, type LogFilterState } from './log';
import { bookmarkField, toggleBookmarkEffect, clearBookmarksEffect } from './bookmarks';
import { clipboardImageFiles, droppedImageFiles } from './pasteImage';
import { compileSearch, findMatchesInText, expandReplacement, applyPreserveCase, type SearchMatch, type SearchOptions } from './search';
import type { DocModel } from '../model/doc';
import type { Settings, SnippetDef } from '../types';
import type { ThemeDefinition } from '../themes';
import { findSnippetTrigger, renderSnippet, type SnippetStop } from '../snippets';

interface SnippetSession {
  stops: SnippetStop[];
  final: number;
  current: number;
}

export interface ControllerCallbacks {
  onDocChanged: (c: EditorController) => void;
  onSelection: (c: EditorController) => void;
  onScroll: (c: EditorController) => void;
  onFocus: (c: EditorController) => void;
  onContextMenu: (e: MouseEvent, c: EditorController) => void;
  onSave: (c: EditorController) => void;
  onFind: (c: EditorController, replace: boolean) => void;
  onGotoLine: (c: EditorController) => void;
  onOpenPalette: (c: EditorController, kind: 'files' | 'commands') => void;
  onToggleCommentFailed?: (c: EditorController) => void;
  /** Markdown image paste/drop: upload files and insert links (from/to is the target range in the document). */
  onPasteImages?: (c: EditorController, files: File[], from: number, to: number) => boolean;
  /** Text was pasted into the document (used for formatOnPaste). */
  onPaste?: (c: EditorController) => void;
}

export interface FindState {
  query: string;
  opts: SearchOptions;
  matches: SearchMatch[];
  current: number; // index in matches, -1 if none
  error: string | null;
  truncated: boolean;
}

export interface EditorCallbacksPartial extends Partial<ControllerCallbacks> {}

export class EditorController {
  readonly view: EditorView;
  docKey: string;
  readonly comps: Compartments;
  private cb: ControllerCallbacks;
  doc: DocModel;
  private settings: Settings;
  private theme: ThemeDefinition;
  private lang: LangInfo | undefined;
  private langSupport: LanguageSupport | null = null;
  private langToken = 0;
  private savedDoc: Text;
  private ctrlKeymap: Extension;
  findState: FindState = { query: '', opts: { caseSensitive: false, wholeWord: false, regex: false }, matches: [], current: -1, error: null, truncated: false };
  private snippetSession: SnippetSession | null = null;
  private scrollHandler: () => void;
  private findRefreshTimer: number | undefined;
  private lineBase = 0;
  destroyed = false;

  constructor(parent: HTMLElement | null, init: {
    doc: DocModel; settings: Settings; theme: ThemeDefinition; lang: LangInfo | undefined; callbacks: EditorCallbacksPartial;
  }) {
    this.docKey = init.doc.key;
    this.doc = init.doc;
    this.settings = init.settings;
    this.theme = init.theme;
    this.lang = init.lang;
    this.lineBase = init.doc.giant ? Math.max(0, init.doc.giant.firstLine - 1) : 0;
    this.comps = createCompartments();
    // baseline = last on-disk text (differs from doc.text when a recovered draft is shown, so the tab starts dirty)
    this.savedDoc = Text.of(init.doc.savedText.split('\n'));
    const cb: ControllerCallbacks = {
      onDocChanged: () => {}, onSelection: () => {}, onScroll: () => {}, onFocus: () => {}, onContextMenu: () => {},
      onSave: () => {}, onFind: () => {}, onGotoLine: () => {}, onOpenPalette: () => {},
      ...init.callbacks,
    };
    this.cb = cb;
    this.ctrlKeymap = keymap.of([
      { key: 'Mod-s', preventDefault: true, run: () => { cb.onSave(this); return true; } },
      { key: 'Mod-f', preventDefault: true, run: () => { cb.onFind(this, false); return true; } },
      { key: 'Mod-h', preventDefault: true, run: () => { cb.onFind(this, true); return true; } },
      { key: 'Mod-g', preventDefault: true, run: () => { cb.onGotoLine(this); return true; } },
      { key: 'Mod-p', preventDefault: true, run: () => { cb.onOpenPalette(this, 'files'); return true; } },
      { key: 'Shift-Mod-p', preventDefault: true, run: () => { cb.onOpenPalette(this, 'commands'); return true; } },
      { key: 'Mod-d', run: selectNextOccurrence, preventDefault: true },
      { key: 'Shift-Mod-l', run: selectSelectionMatches },
      { key: 'Mod-/', run: toggleLineComment },
      { key: 'Shift-Alt-a', run: toggleBlockComment },
      { key: 'Shift-Alt-i', run: addCursorBelow },
      { key: 'Mod-]', run: indentMore },
      { key: 'Mod-[', run: indentLess },
      { key: 'Tab', run: (v) => {
        const { state } = v;
        if (state.readOnly) return false;
        if (this.trySnippetTab(v)) return true;
        if (this.trySnippetTrigger(v)) return true;
        const hasMultiLine = state.selection.ranges.some((r) => r.from !== r.to && state.doc.lineAt(r.from).number !== state.doc.lineAt(r.to).number);
        if (state.selection.ranges.length > 1 || hasMultiLine) return indentMore(v);
        return insertTab(v);
      }, shift: indentLess },
      { key: 'Shift-Mod-\\', run: cursorMatchingBracket },
      { key: 'Mod-Alt-ArrowUp', run: addCursorAbove },
      { key: 'Mod-Alt-ArrowDown', run: addCursorBelow },
      { key: 'Shift-Alt-.', run: selectParentSyntax },
      { key: 'Home', preventDefault: true, run: (v) => this.smartHome(v, false), shift: (v) => this.smartHome(v, true) },
    ]);

    const state = this.makeState(init.doc.text);
    this.view = new EditorView({ state, parent: parent || undefined, dispatchTransactions: (trs, view) => {
      view.update(trs);
    } });
    this.view.dom.style.height = '100%';
    this.scrollHandler = () => { if (!this.destroyed) this.cb.onScroll(this); };
    this.view.scrollDOM.addEventListener('scroll', this.scrollHandler, { passive: true });
    this.loadLanguage(this.lang);
  }

  private isLarge(): boolean {
    return this.doc.largeMode === 'large' || this.doc.largeMode === 'huge' || this.doc.largeMode === 'giant';
  }

  private isLog(): boolean {
    return this.effectiveLangId() === 'log' || this.doc.name.toLowerCase().endsWith('.log');
  }

  private logEnhanceEnabled(): boolean {
    return this.isLog() && this.doc.largeMode !== 'giant';
  }

  effectiveLangId(): string {
    return this.doc.languageOverride || this.lang?.id || 'plaintext';
  }

  private imagePasteAllowed(): boolean {
    return this.effectiveLangId() === 'markdown' && this.doc.largeMode === 'normal' && !this.doc.readonly && !this.doc.truncated &&
      !!this.cb.onPasteImages;
  }

  private handlePaste(e: ClipboardEvent): boolean {
    if (this.imagePasteAllowed()) {
      const files = clipboardImageFiles(e.clipboardData);
      if (files.length) {
        const sel = this.view.state.selection.main;
        this.cb.onPasteImages!(this, files, sel.from, sel.to);
        return true;
      }
    }
    if (this.markdownPasteAutoLink(e)) return true;
    return this.handleMultiCursorPaste(e);
  }

  /** In Markdown files, pasting a bare URL wraps the selection as [text](url) or inserts a link with a selected placeholder. */
  private markdownPasteAutoLink(e: ClipboardEvent): boolean {
    if (this.effectiveLangId() !== 'markdown' || this.doc.readonly || this.doc.largeMode !== 'normal' || this.doc.truncated) return false;
    const state = this.view.state;
    if (state.selection.ranges.length !== 1) return false;
    const text = (e.clipboardData?.getData('text/plain') || '').trim();
    if (!text || /\s/.test(text)) return false;
    let url = text;
    if (/^www\./i.test(text)) url = 'https://' + text;
    else if (!/^(?:https?:\/\/|mailto:)[^\s]+$/i.test(text)) return false;
    if (!/^(?:https?:\/\/|mailto:)[^\s]+$/i.test(url)) return false;
    const r = state.selection.main;
    const selected = state.sliceDoc(r.from, r.to);
    let insert: string;
    let selFrom: number;
    let selTo: number;
    if (r.from !== r.to) {
      const label = selected.replace(/\r?\n/g, ' ').replace(/([\[\]])/g, '\\$1');
      insert = `[${label}](${url})`;
      selFrom = r.from + insert.length;
      selTo = selFrom;
    } else {
      const placeholder = '链接文字';
      insert = `[${placeholder}](${url})`;
      selFrom = r.from + 1;
      selTo = r.from + 1 + placeholder.length;
    }
    this.view.dispatch({
      changes: { from: r.from, to: r.to, insert },
      selection: EditorSelection.range(selFrom, selTo),
      userEvent: 'input.paste',
      scrollIntoView: true,
    });
    return true;
  }

  /** Multi-cursor text paste: "spread" distributes lines one per cursor (remaining cursors share the last line); "full" pastes the whole text at every cursor. */
  private handleMultiCursorPaste(e: ClipboardEvent): boolean {
    if (this.doc.readonly) return false;
    const state = this.view.state;
    const ranges = state.selection.ranges;
    if (ranges.length < 2) return false;
    const text = e.clipboardData?.getData('text/plain') || '';
    if (!text) return false;
    let body = text.replace(/\r\n?/g, '\n');
    if (body.endsWith('\n')) body = body.slice(0, -1);
    const lines = body.split('\n');
    if (lines.length < 2) return false;
    if (this.settings.multiCursorPaste === 'full') {
      const changes = ranges.map((r) => ({ from: r.from, to: r.to, insert: text }));
      const selection = EditorSelection.create(ranges.map((r) => EditorSelection.cursor(r.from + text.length)), state.selection.mainIndex);
      this.view.dispatch({ changes, selection, userEvent: 'input.paste', scrollIntoView: true });
      return true;
    }
    if (lines.length > ranges.length) return false;
    const assigned = ranges.map((_, i) => lines[Math.min(i, lines.length - 1)]);
    const changes = ranges.map((r, i) => ({ from: r.from, to: r.to, insert: assigned[i] }));
    const selection = EditorSelection.create(ranges.map((r, i) => EditorSelection.cursor(r.from + assigned[i].length)), state.selection.mainIndex);
    this.view.dispatch({ changes, selection, userEvent: 'input.paste', scrollIntoView: true });
    return true;
  }

  /** Smart Home: first non-whitespace character then line start (toggles); plain Home goes to the line/wrap start. */
  private smartHome(v: EditorView, select: boolean): boolean {
    const state = v.state;
    const smart = this.settings.smartHome;
    let changed = false;
    const ranges = state.selection.ranges.map((range) => {
      const line = state.doc.lineAt(range.head);
      let target: number;
      if (smart) {
        const first = line.from + (/^[ \t]*/.exec(line.text)?.[0].length || 0);
        if (range.head === line.from) target = first;
        else if (range.head === first) target = line.from;
        else target = first;
      } else {
        const start = EditorSelection.cursor(range.head);
        let moved = v.moveToLineBoundary(start, false, true);
        if (moved.head === range.head && range.head !== line.from) moved = v.moveToLineBoundary(start, false, false);
        target = moved.head;
      }
      if (select) {
        if (range.head !== target) changed = true;
        return EditorSelection.range(range.anchor, target);
      }
      if (range.empty && range.head === target) return range;
      changed = true;
      return EditorSelection.cursor(target);
    });
    if (!changed) return true;
    v.dispatch({ selection: EditorSelection.create(ranges, state.selection.mainIndex), scrollIntoView: true, userEvent: 'select' });
    return true;
  }

  private handleImageDrop(e: DragEvent): boolean {
    if (!this.imagePasteAllowed()) return false;
    const files = droppedImageFiles(e.dataTransfer);
    if (!files.length) return false;
    const pos = this.view.posAtCoords({ x: e.clientX, y: e.clientY }, false);
    const at = pos === null || pos === undefined ? this.view.state.selection.main.from : pos;
    this.view.focus();
    this.cb.onPasteImages!(this, files, at, at);
    return true;
  }

  private extensions(): Extension[] {
    return [
      this.ctrlKeymap,
      EditorView.updateListener.of((u) => {
        if (u.docChanged) {
          this.remapSnippetSession(u);
          this.cb.onDocChanged(this);
          if (this.findState.query) this.scheduleRefreshFind();
          if (this.cb.onPaste && u.transactions.some((tr) => tr.isUserEvent('input.paste'))) this.cb.onPaste(this);
        }
        if (u.selectionSet || u.docChanged) this.cb.onSelection(this);
        if (u.focusChanged && u.view.hasFocus) this.cb.onFocus(this);
      }),
      EditorView.domEventHandlers({
        contextmenu: (e) => { this.cb.onContextMenu(e, this); return true; },
        paste: (e) => this.handlePaste(e as ClipboardEvent),
        drop: (e) => this.handleImageDrop(e as DragEvent),
      }),
      EditorView.contentAttributes.of({ autocapitalize: 'off', autocorrect: 'off', spellcheck: 'false', 'aria-label': '文本编辑器' }),
      ...buildEditorExtensions({
        comps: this.comps, theme: this.theme, settings: this.settings as any, large: this.isLarge(), lang: this.lang,
        tabSize: this.doc.tabSize, useSpaces: this.doc.insertSpaces, wrap: this.currentWrap(),
        support: this.langSupport, readOnly: this.doc.readonly, isLog: this.logEnhanceEnabled(), lineBase: this.lineBase,
      }),
    ];
  }

  private makeState(text: string): EditorState {
    let state = EditorState.create({ doc: text, extensions: this.extensions() });
    if (this.doc.logFilter) state = state.update({ effects: setLogFilterEffect.of(this.doc.logFilter) }).state;
    return state;
  }

  /** Replace the whole document content and reset undo history. */
  setText(text: string, opts: { keepHistory?: boolean; markClean?: boolean } = {}): void {
    this.snippetSession = null;
    if (opts.keepHistory) {
      const len = this.view.state.doc.length;
      this.view.dispatch({ changes: { from: 0, to: len, insert: text } });
    } else {
      this.view.setState(this.makeState(text));
      if (opts.markClean !== false) { this.savedDoc = this.view.state.doc; this.doc.dirty = false; }
      this.view.scrollDOM.scrollTop = 0;
    }
    if (this.doc.wrapOverride !== undefined && !this.currentWrap()) { /* handled in reconfigure */ }
    this.reconfigureAll();
    this.loadLanguage(this.lang);
  }

  getText(): string { return this.view.state.doc.toString(); }
  getTextObj(): Text { return this.view.state.doc; }

  /** Run a CodeMirror keymap binding by its key string (e.g. "Alt-ArrowUp", "Shift-Ctrl-k"). */
  execKey(combo: string): boolean {
    const parts = combo.split('-');
    const init: KeyboardEventInit = { bubbles: true, cancelable: true };
    let key = '';
    for (const p of parts) {
      if (p === 'Ctrl' || p === 'Mod') init.ctrlKey = true;
      else if (p === 'Shift') init.shiftKey = true;
      else if (p === 'Alt') init.altKey = true;
      else if (p === 'Meta' || p === 'Cmd') init.metaKey = true;
      else key = p;
    }
    init.key = key;
    const ev = new KeyboardEvent('keydown', init);
    return runScopeHandlers(this.view, ev, 'editor');
  }

  markSaved(): void {
    this.savedDoc = this.view.state.doc;
    // isolate history so subsequent edits don't merge with pre-save group
    try { this.view.dispatch({ annotations: [Transaction.userEvent.of('save')] }); } catch { /* noop */ }
    this.doc.dirty = false;
  }

  isDirtyAgainstSaved(): boolean {
    const cur = this.view.state.doc;
    const saved = this.savedDoc;
    if (cur.length !== saved.length) return true;
    return !cur.eq(saved);
  }

  focus(): void { this.view.focus(); }
  hasFocus(): boolean { return this.view.hasFocus; }

  destroy(): void {
    this.destroyed = true;
    this.view.scrollDOM.removeEventListener('scroll', this.scrollHandler);
    this.view.destroy();
  }

  /* ---------- reconfiguration ---------- */

  private bracketsExtension(): Extension {
    const s = this.settings;
    const large = this.isLarge();
    return buildBracketsCompartment({
      matching: !large,
      colorize: s.bracketPairColorization && !large,
      autoCloseBrackets: large ? 'never' : s.autoClosingBrackets,
      autoCloseQuotes: large ? 'never' : s.autoClosingQuotes,
      autoSurround: s.autoSurround,
    });
  }

  private reconfigureAll(): void {
    if (this.destroyed) return;
    const s = this.settings;
    const large = this.isLarge();
    this.view.dispatch({
      effects: [
        this.comps.theme.reconfigure(buildThemeCompartment(this.theme, s.fontSize, s.lineHeight, s.fontFamily)),
        this.comps.attrs.reconfigure(buildEditorAttrs(s)),
        this.comps.mouse.reconfigure(buildMouseCompartment(s.multiCursorModifier)),
        this.comps.gutter.reconfigure(buildGutterCompartment(s, large, this.lineBase)),
        this.comps.wrap.reconfigure(buildWrapCompartment(this.currentWrap())),
        this.comps.indent.reconfigure(buildIndentCompartment(this.doc.tabSize, this.doc.insertSpaces)),
        this.comps.brackets.reconfigure(this.bracketsExtension()),
        this.comps.whitespace.reconfigure(buildWhitespaceCompartment(s.showWhitespace && !large)),
        this.comps.unicode.reconfigure(buildUnicodeCompartment(s.unicodeHighlight && !large)),
        this.comps.language.reconfigure(buildLanguageCompartment(this.langSupport, this.logEnhanceEnabled())),
        this.comps.comment.reconfigure(buildCommentCompartment(this.lang)),
        this.comps.features.reconfigure(this.buildFeatures()),
        this.comps.readOnly.reconfigure(this.doc.readonly ? [EditorState.readOnly.of(true), EditorView.editable.of(false)] : []),
      ],
    });
  }

  private buildFeatures(): Extension {
    return buildFeaturesExtension(this.settings, this.isLarge());
  }

  applyTheme(theme: ThemeDefinition): void {
    this.theme = theme;
    if (this.destroyed) return;
    this.view.dispatch({ effects: this.comps.theme.reconfigure(buildThemeCompartment(theme, this.settings.fontSize, this.settings.lineHeight, this.settings.fontFamily)) });
  }

  applySettings(settings: Settings): void {
    this.settings = settings;
    if (this.destroyed) return;
    const s = settings;
    const large = this.isLarge();
    const effects = [
      this.comps.theme.reconfigure(buildThemeCompartment(this.theme, s.fontSize, s.lineHeight, s.fontFamily)),
      this.comps.attrs.reconfigure(buildEditorAttrs(s)),
      this.comps.mouse.reconfigure(buildMouseCompartment(s.multiCursorModifier)),
      this.comps.gutter.reconfigure(buildGutterCompartment(s, large, this.lineBase)),
      this.comps.wrap.reconfigure(buildWrapCompartment(this.currentWrap())),
      this.comps.brackets.reconfigure(this.bracketsExtension()),
      this.comps.whitespace.reconfigure(buildWhitespaceCompartment(s.showWhitespace && !large)),
      this.comps.unicode.reconfigure(buildUnicodeCompartment(s.unicodeHighlight && !large)),
      this.comps.language.reconfigure(buildLanguageCompartment(this.langSupport, this.logEnhanceEnabled())),
      this.comps.features.reconfigure(this.buildFeatures()),
    ];
    this.view.dispatch({ effects });
  }

  async loadLanguage(info: LangInfo | undefined): Promise<void> {
    this.lang = info;
    const token = ++this.langToken;
    const support = await loadLanguageSupport(info);
    if (this.destroyed || token !== this.langToken) return;
    this.langSupport = support;
    this.view.dispatch({
      effects: [
        this.comps.language.reconfigure(buildLanguageCompartment(support, this.logEnhanceEnabled())),
        this.comps.comment.reconfigure(buildCommentCompartment(info)),
        this.comps.features.reconfigure(this.buildFeatures()),
      ],
    });
  }

  setTabSize(tabSize: number, insertSpaces: boolean): void {
    this.doc.tabSize = tabSize;
    this.doc.insertSpaces = insertSpaces;
    this.view.dispatch({ effects: this.comps.indent.reconfigure(buildIndentCompartment(tabSize, insertSpaces)) });
  }

  setWrapOverride(v: 'on' | 'off' | null): void {
    this.doc.wrapOverride = v;
    this.view.dispatch({ effects: this.comps.wrap.reconfigure(buildWrapCompartment(this.currentWrap())) });
  }

  setReadOnly(ro: boolean): void {
    this.doc.readonly = ro;
    this.view.dispatch({ effects: this.comps.readOnly.reconfigure(ro ? [EditorState.readOnly.of(true), EditorView.editable.of(false)] : []) });
  }

  /** Offset added to displayed line numbers (used by giant-file paged windows). */
  setLineBase(base: number): void {
    const b = Math.max(0, Math.floor(base || 0));
    if (b === this.lineBase) return;
    this.lineBase = b;
    if (this.destroyed) return;
    this.view.dispatch({ effects: this.comps.gutter.reconfigure(buildGutterCompartment(this.settings, this.isLarge(), this.lineBase)) });
  }

  /** Select and scroll to a line/column without focusing the editor (giant page navigation). */
  revealLine(line: number, ch = 1, matchLen = 0): void {
    if (this.destroyed) return;
    const s = this.view.state;
    const ln = Math.max(1, Math.min(s.doc.lines, line));
    const info = s.doc.line(ln);
    const from = Math.min(info.to, info.from + Math.max(0, ch - 1));
    const to = matchLen > 0 ? Math.min(info.to, from + matchLen) : from;
    this.view.dispatch({
      selection: to > from ? { anchor: from, head: to } : { anchor: from },
      effects: EditorView.scrollIntoView(from, { y: 'center' }),
    });
  }

  currentWrap(): boolean {
    if (this.doc.wrapOverride) return this.doc.wrapOverride === 'on';
    if (this.isLarge()) return false;
    const w = this.settings.wordWrap;
    if (w === 'on') return true;
    if (w === 'off') return false;
    const id = this.effectiveLangId();
    return ['plaintext', 'markdown', 'log', 'csv', 'tsv', 'text', 'properties', 'dotenv', 'latex'].includes(id) || this.isLog();
  }

  /** Re-apply word-wrap default after language/settings changes. */
  setWrappedByLanguage(_langId: string): void {
    if (this.destroyed) return;
    this.view.dispatch({ effects: this.comps.wrap.reconfigure(buildWrapCompartment(this.currentWrap())) });
  }

  /* ---------- log filter ---------- */

  setLogFilter(config: LogFilterConfig | null): void {
    if (this.destroyed) return;
    this.view.dispatch({ effects: setLogFilterEffect.of(config) });
  }

  getLogFilter(): LogFilterState | null {
    return this.view.state.field(logFilterField, false) ?? null;
  }

  stepLogFilter(delta: number): boolean {
    if (this.destroyed) return false;
    const st = this.view.state.field(logFilterField, false);
    if (!st || !st.lines.length) return false;
    const cur = st.current < 0 ? 0 : (st.current + delta + st.lines.length) % st.lines.length;
    const lineNo = st.lines[cur];
    const doc = this.view.state.doc;
    const pos = doc.line(Math.max(1, Math.min(lineNo, doc.lines))).from;
    this.view.dispatch({ effects: [stepLogFilterEffect.of(delta), EditorView.scrollIntoView(pos, { y: 'center' })] });
    return true;
  }

  /* ---------- bookmarks ---------- */

  toggleBookmark(): { added: boolean; line: number } | null {
    if (this.destroyed) return null;
    const { state } = this.view;
    const line = state.doc.lineAt(state.selection.main.head);
    const before = (state.field(bookmarkField, false) || []).includes(line.from);
    this.view.dispatch({ effects: toggleBookmarkEffect.of(line.from) });
    return { added: !before, line: line.number + this.lineBase };
  }

  getBookmarks(): { line: number; text: string }[] {
    const marks = this.view.state.field(bookmarkField, false) || [];
    const doc = this.view.state.doc;
    return marks.map((p) => {
      const ln = doc.lineAt(Math.min(p, doc.length));
      return { line: ln.number + this.lineBase, text: ln.text.slice(0, 140) };
    });
  }

  clearBookmarks(): boolean {
    if (this.destroyed) return false;
    const marks = this.view.state.field(bookmarkField, false) || [];
    if (!marks.length) return false;
    this.view.dispatch({ effects: clearBookmarksEffect.of(null) });
    return true;
  }

  gotoBookmark(dir: 1 | -1): boolean {
    if (this.destroyed) return false;
    const marks = this.view.state.field(bookmarkField, false) || [];
    if (!marks.length) return false;
    const doc = this.view.state.doc;
    const curLine = doc.lineAt(this.view.state.selection.main.head).number;
    const lines: number[] = [];
    for (const p of marks) {
      const n = doc.lineAt(Math.min(p, doc.length)).number;
      if (!lines.includes(n)) lines.push(n);
    }
    lines.sort((a, b) => a - b);
    let target: number | undefined;
    if (dir > 0) target = lines.find((n) => n > curLine) ?? lines[0];
    else target = [...lines].reverse().find((n) => n < curLine) ?? lines[lines.length - 1];
    if (target === undefined) return false;
    const line = doc.line(target);
    this.view.dispatch({ selection: { anchor: line.from }, effects: EditorView.scrollIntoView(line.from, { y: 'center' }) });
    this.view.focus();
    return true;
  }

  /* ---------- cursor & scroll ---------- */

  getCursor(): { line: number; ch: number; selLength: number; selLines: number; cursors: number; head: number } {
    const s = this.view.state;
    const main = s.selection.main;
    const line = s.doc.lineAt(main.head);
    let selLength = 0;
    let minLine = Infinity, maxLine = -Infinity;
    for (const r of s.selection.ranges) {
      const a = Math.min(r.from, r.to), b = Math.max(r.from, r.to);
      selLength += b - a;
      const la = s.doc.lineAt(a).number, lb = s.doc.lineAt(b).number;
      minLine = Math.min(minLine, la); maxLine = Math.max(maxLine, lb);
    }
    return {
      line: line.number + this.lineBase, ch: main.head - line.from + 1, selLength,
      selLines: selLength > 0 ? maxLine - minLine + 1 : 0,
      cursors: s.selection.ranges.length, head: main.head,
    };
  }

  setCursor(line: number, ch = 1): void {
    const s = this.view.state;
    const ln = Math.max(1, Math.min(s.doc.lines, line));
    const info = s.doc.line(ln);
    const pos = Math.min(info.to, info.from + Math.max(0, ch - 1));
    this.view.dispatch({ selection: { anchor: pos }, effects: EditorView.scrollIntoView(pos, { y: 'center' }) });
    this.view.focus();
  }

  gotoOffset(pos: number, selectEnd?: number): void {
    const len = this.view.state.doc.length;
    const from = Math.max(0, Math.min(len, pos));
    const to = selectEnd === undefined ? from : Math.max(0, Math.min(len, selectEnd));
    this.view.dispatch({
      selection: selectEnd === undefined ? { anchor: from } : { anchor: from, head: to },
      effects: EditorView.scrollIntoView(from, { y: 'center' }),
    });
  }

  getScrollTop(): number { return this.view.scrollDOM.scrollTop; }
  setScrollTop(v: number): void { this.view.scrollDOM.scrollTop = v; }

  getFolded(): [number, number][] {
    const out: [number, number][] = [];
    try {
      const set = foldedRanges(this.view.state);
      const len = this.view.state.doc.length;
      set.between(0, len, (from, to) => { out.push([from, to]); });
    } catch { /* ignore */ }
    return out;
  }
  restoreFolded(ranges: [number, number][] | undefined): void {
    if (!ranges || !ranges.length) return;
    const len = this.view.state.doc.length;
    const effects = ranges.filter(([f, t]) => f >= 0 && t <= len && f < t).map(([from, to]) => foldEffect.of({ from, to }));
    if (effects.length) this.view.dispatch({ effects });
  }

  foldAtCursor(): void { foldCode(this.view); }
  unfoldAtCursor(): void { unfoldCode(this.view); }
  foldAll(): void { foldAll(this.view); }
  unfoldAll(): void { unfoldAll(this.view); }
  toggleFold(): void {
    const state = this.view.state;
    const line = state.doc.lineAt(state.selection.main.head);
    let folded = false;
    foldedRanges(state).between(line.from, line.to, () => { folded = true; });
    if (folded) unfoldCode(this.view); else foldCode(this.view);
  }

  /* ---------- clipboard & editing commands ---------- */

  cut(): void { document.execCommand('cut'); }
  copy(): void { document.execCommand('copy'); }
  paste(): void { void navigator.clipboard?.readText?.().then((t) => { if (t) this.insertText(t); }).catch(() => {}); }
  selectAll(): void {
    const len = this.view.state.doc.length;
    this.view.dispatch({ selection: { anchor: 0, head: len } });
  }
  insertText(text: string): void {
    if (this.doc.readonly) return;
    this.view.dispatch(this.view.state.replaceSelection(text));
  }
  undo(): void { undo(this.view); }
  redo(): void { redo(this.view); }

  private mapSelections(fn: (sel: string) => string): void {
    const { state } = this.view;
    const changes: { from: number; to: number; insert: string }[] = [];
    for (const r of state.selection.ranges) {
      if (r.from === r.to) continue;
      const sel = state.sliceDoc(r.from, r.to);
      const next = fn(sel);
      if (next !== sel) changes.push({ from: r.from, to: r.to, insert: next });
    }
    if (changes.length) this.view.dispatch({ changes });
  }
  transformUpper(): void { this.mapSelections((s) => s.toUpperCase()); }
  transformLower(): void { this.mapSelections((s) => s.toLowerCase()); }
  transformTitle(): void { this.mapSelections((s) => s.replace(/\b\w/g, (c) => c.toUpperCase())); }

  /** Apply a text transform to every non-empty selection, or to the whole document when nothing is selected. */
  replaceSelectionsOrAll(fn: (text: string) => string): { ok: boolean; error?: string; changed: boolean } {
    if (this.doc.readonly) return { ok: false, error: '当前文件为只读', changed: false };
    const { state } = this.view;
    try {
      const nonEmpty = state.selection.ranges.filter((r) => r.from !== r.to);
      if (nonEmpty.length) {
        const changes: { from: number; to: number; insert: string }[] = [];
        let changed = false;
        for (const r of nonEmpty) {
          const sel = state.sliceDoc(r.from, r.to);
          const next = fn(sel);
          if (next !== sel) { changes.push({ from: r.from, to: r.to, insert: next }); changed = true; }
        }
        if (changes.length) this.view.dispatch({ changes, userEvent: 'input' });
        return { ok: true, changed };
      }
      const all = state.doc.toString();
      const next = fn(all);
      if (next === all) return { ok: true, changed: false };
      this.view.dispatch({ changes: { from: 0, to: state.doc.length, insert: next }, userEvent: 'input' });
      return { ok: true, changed: true };
    } catch (e) {
      return { ok: false, error: e instanceof Error ? e.message : String(e), changed: false };
    }
  }

  async replaceSelectionsOrAllAsync(fn: (text: string) => Promise<string>): Promise<{ ok: boolean; error?: string; changed: boolean }> {
    if (this.doc.readonly) return { ok: false, error: '当前文件为只读', changed: false };
    const state = this.view.state;
    const docBefore = state.doc;
    try {
      const nonEmpty = state.selection.ranges.filter((r) => r.from !== r.to);
      if (nonEmpty.length) {
        const changes: { from: number; to: number; insert: string }[] = [];
        let changed = false;
        for (const r of nonEmpty) {
          const sel = state.sliceDoc(r.from, r.to);
          const next = await fn(sel);
          if (next !== sel) { changes.push({ from: r.from, to: r.to, insert: next }); changed = true; }
        }
        if (this.destroyed) return { ok: false, error: '编辑器已关闭', changed: false };
        if (this.view.state.doc !== docBefore) return { ok: false, error: '文档在转换期间发生变化，请重试', changed: false };
        if (changes.length) this.view.dispatch({ changes, userEvent: 'input' });
        return { ok: true, changed };
      }
      const all = state.doc.toString();
      const next = await fn(all);
      if (this.destroyed) return { ok: false, error: '编辑器已关闭', changed: false };
      if (this.view.state.doc !== docBefore) return { ok: false, error: '文档在转换期间发生变化，请重试', changed: false };
      if (next === all) return { ok: true, changed: false };
      this.view.dispatch({ changes: { from: 0, to: state.doc.length, insert: next }, userEvent: 'input' });
      return { ok: true, changed: true };
    } catch (e) {
      return { ok: false, error: e instanceof Error ? e.message : String(e), changed: false };
    }
  }

  selectedOrAllText(): { text: string; selected: boolean } {
    const { state } = this.view;
    const nonEmpty = state.selection.ranges.filter((r) => r.from !== r.to);
    if (nonEmpty.length) return { text: nonEmpty.map((r) => state.sliceDoc(r.from, r.to)).join(''), selected: true };
    return { text: state.doc.toString(), selected: false };
  }

  insertAtSelections(make: (index: number) => string): boolean {
    if (this.doc.readonly) return false;
    const { state } = this.view;
    let i = 0;
    try {
      const tr = state.changeByRange((range) => {
        const insert = make(i++);
        return {
          changes: { from: range.from, to: range.to, insert },
          range: EditorSelection.cursor(range.from + insert.length),
        };
      });
      this.view.dispatch(tr, { userEvent: 'input' });
      return true;
    } catch { return false; }
  }

  private snippetRenderInput(selection: string, now: Date) {
    return { filename: this.doc.name, filepath: this.doc.path || this.doc.name, selection, now };
  }

  private snippetIndentAt(pos: number): string {
    const line = this.view.state.doc.lineAt(pos);
    return /^[ \t]*/.exec(line.text)?.[0] || '';
  }

  /** Insert a snippet at every selection, replacing selected text (available as ${selection}). */
  insertSnippet(snippet: SnippetDef): boolean {
    if (this.destroyed || this.doc.readonly) return false;
    const view = this.view;
    const state = view.state;
    if (state.readOnly) return false;
    const now = new Date();
    const ranges = state.selection.ranges;
    if (ranges.length === 1) {
      const r = ranges[0];
      const rendered = renderSnippet(snippet.body, this.snippetRenderInput(state.sliceDoc(r.from, r.to), now), this.snippetIndentAt(r.from));
      const start = r.from;
      const stops = rendered.stops.map((st) => ({ from: start + st.from, to: start + st.to }));
      const finalPos = start + rendered.final;
      const selection = stops.length
        ? EditorSelection.range(stops[0].from, stops[0].to)
        : EditorSelection.cursor(finalPos);
      view.dispatch({
        changes: { from: r.from, to: r.to, insert: rendered.text },
        selection, userEvent: 'input.snippet', scrollIntoView: true,
      });
      this.snippetSession = stops.length ? { stops, final: finalPos, current: 0 } : null;
      view.focus();
      return true;
    }
    try {
      const tr = state.changeByRange((range) => {
        const rendered = renderSnippet(snippet.body, this.snippetRenderInput(state.sliceDoc(range.from, range.to), now), this.snippetIndentAt(range.from));
        return {
          changes: { from: range.from, to: range.to, insert: rendered.text },
          range: EditorSelection.cursor(range.from + rendered.final),
        };
      });
      this.snippetSession = null;
      view.dispatch(tr, { userEvent: 'input.snippet', scrollIntoView: true });
      view.focus();
      return true;
    } catch { return false; }
  }

  private trySnippetTrigger(view: EditorView): boolean {
    if (this.doc.readonly || view.state.readOnly) return false;
    const state = view.state;
    if (state.selection.ranges.length !== 1) return false;
    const sel = state.selection.main;
    if (!sel.empty) return false;
    const line = state.doc.lineAt(sel.head);
    const before = state.sliceDoc(line.from, sel.head);
    const hit = findSnippetTrigger(this.settings.snippets || [], this.effectiveLangId(), before);
    if (!hit) return false;
    const start = sel.head - hit.prefix.length;
    const indent = /^[ \t]*/.exec(line.text)?.[0] || '';
    const rendered = renderSnippet(hit.snippet.body, this.snippetRenderInput('', new Date()), indent);
    const stops = rendered.stops.map((st) => ({ from: start + st.from, to: start + st.to }));
    const finalPos = start + rendered.final;
    const selection = stops.length
      ? EditorSelection.range(stops[0].from, stops[0].to)
      : EditorSelection.cursor(finalPos);
    view.dispatch({
      changes: { from: start, to: sel.head, insert: rendered.text },
      selection, userEvent: 'input.snippet', scrollIntoView: true,
    });
    this.snippetSession = stops.length ? { stops, final: finalPos, current: 0 } : null;
    return true;
  }

  private trySnippetTab(view: EditorView): boolean {
    const s = this.snippetSession;
    if (!s) return false;
    const cur = s.stops[s.current];
    if (!cur) { this.snippetSession = null; return false; }
    const state = view.state;
    const sel = state.selection.main;
    if (state.selection.ranges.length !== 1 || sel.from < cur.from || sel.to > cur.to) {
      this.snippetSession = null;
      return false;
    }
    const next = s.current + 1;
    if (next < s.stops.length) {
      s.current = next;
      const st = s.stops[next];
      view.dispatch({ selection: EditorSelection.range(st.from, st.to), scrollIntoView: true, userEvent: 'select' });
      return true;
    }
    const fin = Math.max(0, Math.min(state.doc.length, s.final));
    this.snippetSession = null;
    view.dispatch({ selection: EditorSelection.cursor(fin), scrollIntoView: true, userEvent: 'select' });
    return true;
  }

  private remapSnippetSession(u: ViewUpdate): void {
    const s = this.snippetSession;
    if (!s) return;
    if (u.transactions.some((tr) => tr.isUserEvent('undo') || tr.isUserEvent('redo'))) {
      this.snippetSession = null;
      return;
    }
    s.stops = s.stops.map((st) => {
      const from = u.changes.mapPos(st.from, -1);
      const to = Math.max(from, u.changes.mapPos(st.to, 1));
      return { from, to };
    });
    s.final = u.changes.mapPos(s.final, 1);
  }

  sortLines(desc: boolean, caseSensitive = true): void {
    this.transformLines((lines) => {
      const sorted = [...lines].sort((a, b) => a.localeCompare(b, 'en', { sensitivity: caseSensitive ? 'variant' : 'base', numeric: true }));
      if (desc) sorted.reverse();
      return sorted;
    });
  }
  /** Apply fn to the lines covered by each selection (or the whole doc if none). */
  transformLines(fn: (lines: string[]) => string[]): void {
    const { state } = this.view;
    const changes: { from: number; to: number; insert: string }[] = [];
    const seen = new Set<string>();
    for (const r of state.selection.ranges) {
      const a = Math.min(r.from, r.to), b = Math.max(r.from, r.to);
      const startLine = state.doc.lineAt(a).number;
      const endLine = state.doc.lineAt(b).number;
      const key = startLine + ':' + endLine;
      if (seen.has(key)) continue; seen.add(key);
      const lines: string[] = [];
      for (let n = startLine; n <= endLine; n++) lines.push(state.doc.line(n).text);
      const next = fn(lines);
      const from = state.doc.line(startLine).from;
      const to = state.doc.line(endLine).to;
      changes.push({ from, to, insert: next.join('\n') });
    }
    if (changes.length) this.view.dispatch({ changes });
  }
  deleteDuplicateLines(): void {
    this.transformLines((lines) => { const seen = new Set<string>(); return lines.filter((l) => (seen.has(l) ? false : (seen.add(l), true))); });
  }
  reverseLines(): void { this.transformLines((lines) => [...lines].reverse()); }
  trimTrailingWhitespace(): void {
    const { state } = this.view;
    const changes: { from: number; to: number; insert: string }[] = [];
    for (const r of state.selection.ranges) {
      const startLine = state.doc.lineAt(Math.min(r.from, r.to)).number;
      const endLine = state.doc.lineAt(Math.max(r.from, r.to)).number;
      for (let n = startLine; n <= endLine; n++) {
        const line = state.doc.line(n);
        const trimmed = line.text.replace(/[ \t]+$/, '');
        if (trimmed.length !== line.text.length) changes.push({ from: line.from + trimmed.length, to: line.to, insert: '' });
      }
    }
    if (changes.length) this.view.dispatch({ changes });
  }
  deleteLeadingWhitespace(): void {
    const { state } = this.view;
    const changes: { from: number; to: number; insert: string }[] = [];
    for (const r of state.selection.ranges) {
      const startLine = state.doc.lineAt(Math.min(r.from, r.to)).number;
      const endLine = state.doc.lineAt(Math.max(r.from, r.to)).number;
      for (let n = startLine; n <= endLine; n++) {
        const line = state.doc.line(n);
        const m = /^[ \t]+/.exec(line.text);
        if (m) changes.push({ from: line.from, to: line.from + m[0].length, insert: '' });
      }
    }
    if (changes.length) this.view.dispatch({ changes });
  }
  joinLines(): void {
    const { state } = this.view;
    const changes: { from: number; to: number; insert: string }[] = [];
    for (const r of state.selection.ranges) {
      const startLine = state.doc.lineAt(Math.min(r.from, r.to)).number;
      let endLine = state.doc.lineAt(Math.max(r.from, r.to)).number;
      if (startLine === endLine && endLine < state.doc.lines) endLine++;
      if (endLine <= startLine) continue;
      for (let n = startLine; n < endLine; n++) {
        const line = state.doc.line(n);
        const next = state.doc.line(n + 1);
        changes.push({ from: line.to, to: next.from, insert: ' ' });
        void line;
      }
    }
    if (changes.length) this.view.dispatch({ changes });
  }
  toggleComment(): boolean {
    const ok = toggleLineComment(this.view);
    if (!ok) this.cb.onToggleCommentFailed?.(this);
    return ok;
  }
  toggleBlockComment(): boolean { return toggleBlockComment(this.view); }
  convertIndentation(toSpaces: boolean, tabSize = this.doc.tabSize): void {
    const doc = this.view.state.doc;
    const changes: { from: number; to: number; insert: string }[] = [];
    for (let n = 1; n <= doc.lines; n++) {
      const line = doc.line(n);
      const m = /^[ \t]+/.exec(line.text);
      if (!m) continue;
      const ws = m[0];
      let next: string;
      if (toSpaces) {
        let cols = 0;
        for (const ch of ws) cols += ch === '\t' ? tabSize - (cols % tabSize) : 1;
        next = ' '.repeat(cols);
      } else {
        let cols = 0;
        for (const ch of ws) cols += ch === '\t' ? tabSize - (cols % tabSize) : 1;
        next = '\t'.repeat(Math.floor(cols / tabSize)) + ' '.repeat(cols % tabSize);
      }
      if (next !== ws) changes.push({ from: line.from, to: line.from + ws.length, insert: next });
    }
    if (changes.length) this.view.dispatch({ changes });
    this.setTabSize(tabSize, toSpaces);
  }

  /* ---------- find / replace ---------- */

  setFind(query: string, opts: SearchOptions, action: 'select' | 'keep' | 'none' = 'select'): { total: number; index: number; error: string | null; truncated: boolean } {
    const st = this.findState;
    st.query = query; st.opts = opts;
    return this.recomputeFind(action);
  }

  private recomputeFind(action: 'select' | 'keep' | 'none'): { total: number; index: number; error: string | null; truncated: boolean } {
    const st = this.findState;
    if (!st.query) {
      st.matches = []; st.current = -1; st.error = null; st.truncated = false;
      setSearchHighlight(this.view, null);
      return { total: 0, index: -1, error: null, truncated: false };
    }
    const text = this.view.state.doc.toString();
    const docLen = text.length;
    const isHuge = docLen > 4 * 1024 * 1024;
    let matches: SearchMatch[] = [];
    let error: string | null = null;
    let truncated = false;
    if (isHuge) {
      // limit search to the visible viewport ± 200 lines for very large docs
      const state = this.view.state;
      const headLine = state.doc.lineAt(state.selection.main.head).number;
      const startLine = Math.max(1, headLine - 400);
      const endLine = Math.min(state.doc.lines, headLine + 400);
      const from = state.doc.line(startLine).from;
      const to = state.doc.line(endLine).to;
      const sub = state.sliceDoc(from, to);
      const r = findMatchesInText(sub, st.query, st.opts, 20000, from);
      matches = r.matches; error = r.error; truncated = true;
    } else {
      const r = findMatchesInText(text, st.query, st.opts, 20000);
      matches = r.matches; error = r.error; truncated = r.truncated;
    }
    st.matches = matches; st.error = error; st.truncated = truncated;
    const sel = this.view.state.selection.main;
    if (action === 'select') {
      let idx = -1;
      // prefer a match at/after cursor head; if cursor is inside a match keep it
      for (let i = 0; i < matches.length; i++) {
        const m = matches[i];
        if (m.from <= sel.head && sel.head <= m.to && m.to > m.from) { idx = i; break; }
        if (m.from >= sel.head) { idx = i; break; }
      }
      if (idx === -1 && matches.length) idx = 0;
      st.current = idx;
      this.applyFindSelection(true);
    } else if (action === 'keep') {
      if (st.current >= matches.length) st.current = matches.length ? 0 : -1;
      if (st.current < 0 && matches.length) st.current = 0;
    } else if (st.current >= matches.length) st.current = matches.length ? 0 : -1;
    this.dispatchHighlight();
    return { total: matches.length, index: st.current, error, truncated };
  }

  private dispatchHighlight(): void {
    const st = this.findState;
    setSearchHighlight(this.view, st.matches.length ? { matches: st.matches.map((m) => ({ from: m.from, to: m.to })), current: st.current } : null);
  }

  private applyFindSelection(scroll = true): void {
    const st = this.findState;
    if (st.current < 0 || !st.matches[st.current]) return;
    const m = st.matches[st.current];
    const len = this.view.state.doc.length;
    const from = Math.min(m.from, len), to = Math.min(Math.max(m.to, m.from), len);
    this.view.dispatch({
      selection: { anchor: from, head: to },
      effects: scroll ? EditorView.scrollIntoView(from, { y: 'center' }) : [],
    });
    this.dispatchHighlight();
  }

  private scheduleRefreshFind(): void {
    if (this.findRefreshTimer) window.clearTimeout(this.findRefreshTimer);
    this.findRefreshTimer = window.setTimeout(() => {
      this.findRefreshTimer = undefined;
      if (this.destroyed) return;
      if (this.findState.matches.length) {
        // keep nearest current position
        const st = this.findState;
        const oldCur = st.current;
        const head = this.view.state.selection.main.head;
        const r = this.recomputeFind('none');
        if (r.total) {
          let idx = r.index;
          if (idx < 0 || idx >= r.total) idx = Math.min(Math.max(0, oldCur), r.total - 1);
          st.current = idx;
          this.dispatchHighlight();
          void head;
        }
      }
    }, 120);
  }

  findNext(dir: 1 | -1): boolean {
    const st = this.findState;
    if (!st.query) return false;
    if (!st.matches.length) { this.recomputeFind('keep'); if (!st.matches.length) return false; }
    else {
      // if matches stale relative to doc, refresh
      const head = this.view.state.selection.main.head;
      const cur = st.matches[st.current];
      if (!cur || (head < cur.from || head > cur.to)) {
        // find match at cursor
        let idx = st.matches.findIndex((m) => m.from <= head && head <= m.to);
        if (idx === -1) idx = dir > 0 ? st.matches.findIndex((m) => m.from >= head) : findLastBefore(st.matches, head);
        if (idx !== -1) st.current = idx;
      }
    }
    const n = st.matches.length;
    if (!n) return false;
    st.current = (st.current + dir + n) % n;
    this.applyFindSelection(true);
    return true;
  }

  findGoto(index: number): void {
    const st = this.findState;
    if (index < 0 || index >= st.matches.length) return;
    st.current = index;
    this.applyFindSelection(true);
  }

  clearFind(): void {
    this.findState.query = '';
    this.findState.matches = [];
    this.findState.current = -1;
    this.findState.error = null;
    setSearchHighlight(this.view, null);
  }

  replaceCurrent(replacement: string, preserveCase: boolean): boolean {
    const st = this.findState;
    if (this.doc.readonly) return false;
    if (st.current < 0 || !st.matches[st.current]) return false;
    const m = st.matches[st.current];
    let rep = expandReplacement(replacement, m, st.opts.regex);
    if (preserveCase) rep = applyPreserveCase(m.text, rep);
    // keep index to advance to the next match after replacement
    const idx = st.current;
    this.view.dispatch({ changes: { from: m.from, to: m.to, insert: rep }, userEvent: 'input.replace', scrollIntoView: true });
    // recompute; try to select the next match after replaced region
    const after = m.from + rep.length;
    const r = this.recomputeFind('none');
    if (r.total) {
      let next = st.matches.findIndex((x) => x.from >= after);
      if (next === -1) next = 0;
      st.current = next;
      this.applyFindSelection(true);
    } else {
      void idx;
    }
    return true;
  }

  /** Replace every match as a single undoable transaction. Returns count. */
  replaceAll(replacement: string, preserveCase: boolean): number {
    if (this.doc.readonly) return 0;
    const st = this.findState;
    if (!st.query) return 0;
    const text = this.view.state.doc.toString();
    const { re, error } = compileSearch(st.query, st.opts);
    if (error || !re) return 0;
    const changes: { from: number; to: number; insert: string }[] = [];
    let m: RegExpExecArray | null;
    let count = 0;
    re.lastIndex = 0;
    let guard = 0;
    while ((m = re.exec(text)) !== null) {
      if (m[0].length === 0) {
        const cp = text.codePointAt(re.lastIndex);
        re.lastIndex += cp !== undefined && cp > 0xffff ? 2 : 1;
      }
      let rep = expandReplacement(replacement, { from: m.index, to: m.index + m[0].length, text: m[0], groups: m.slice(1), named: m.groups ? { ...m.groups } : undefined }, st.opts.regex);
      if (preserveCase) rep = applyPreserveCase(m[0], rep);
      changes.push({ from: m.index, to: m.index + m[0].length, insert: rep });
      count++;
      if (++guard > 200000) break;
    }
    if (!changes.length) return 0;
    this.view.dispatch({ changes, userEvent: 'input.replace.all', scrollIntoView: false });
    this.recomputeFind('select');
    return count;
  }

  selectAllMatches(): number {
    const st = this.findState;
    if (!st.matches.length) return 0;
    const len = this.view.state.doc.length;
    const ranges = st.matches.slice(0, 1000).map((m) => ({ from: Math.min(m.from, len), to: Math.min(m.to, len) }));
    if (!ranges.length) return 0;
    this.view.dispatch({ selection: EditorSelection.create(ranges.map((r) => EditorSelection.range(r.from, r.to))), scrollIntoView: true });
    return ranges.length;
  }

  /** Ctrl+D like "add next match of current selection/word". */
  addNextMatch(): void {
    const { state } = this.view;
    const main = state.selection.main;
    if (main.empty) {
      // select word under cursor
      const line = state.doc.lineAt(main.head);
      const text = line.text;
      let s = main.head - line.from, e = s;
      while (s > 0 && /[\w$]/.test(text[s - 1])) s--;
      while (e < text.length && /[\w$]/.test(text[e])) e++;
      if (s === e) return;
      this.setFind(text.slice(s, e), { caseSensitive: true, wholeWord: true, regex: false }, 'select');
    } else {
      selectNextOccurrence(this.view);
    }
  }

  /** Current selection text (single line only) for seed search string. */
  selectedSingleLine(): string | null {
    const sel = this.view.state.selection.main;
    if (sel.empty) return null;
    const text = this.view.state.sliceDoc(sel.from, sel.to);
    if (text.includes('\n') || text.length > 500) return null;
    return text;
  }

  formatSelectionRange(): { from: number; to: number } {
    const sel = this.view.state.selection.main;
    return { from: sel.from, to: sel.to };
  }

  replaceRange(from: number, to: number, text: string, userEvent = 'input.format'): void {
    if (this.doc.readonly) return;
    this.view.dispatch({ changes: { from, to, insert: text }, userEvent, scrollIntoView: true });
  }

  /** Diagnostics marking for JSON/YAML/XML validation errors. */
  setDiagnostics(diags: { from: number; to: number; severity: 'error' | 'warning'; message: string }[]): void {
    const list = diags.map((d) => ({ from: Math.max(0, Math.min(this.view.state.doc.length, d.from)), to: Math.max(0, Math.min(this.view.state.doc.length, d.to)), severity: d.severity, message: d.message }));
    this.view.dispatch(setDiagnostics(this.view.state, list));
  }

  getDiagnosticCount(): number { return diagnosticCount(this.view.state); }
  gotoDiagnostic(dir: 1 | -1): boolean {
    const diags: { from: number; to: number; message: string }[] = [];
    forEachDiagnostic(this.view.state, (d, from) => { diags.push({ from, to: d.to, message: d.message }); });
    diags.sort((a, b) => a.from - b.from);
    if (!diags.length) return false;
    const head = this.view.state.selection.main.head;
    if (dir > 0) {
      const next = diags.find((d) => d.from > head) || diags[0];
      this.gotoOffset(next.from);
    } else {
      let prev = diags[diags.length - 1];
      for (const d of diags) if (d.from < head) prev = d;
      this.gotoOffset(prev.from);
    }
    return true;
  }
}

import { setDiagnostics, diagnosticCount, forEachDiagnostic } from '@codemirror/lint';
import { buildFeaturesExtension } from './setup';

function findLastBefore(matches: SearchMatch[], pos: number): number {
  for (let i = matches.length - 1; i >= 0; i--) if (matches[i].from <= pos) return i;
  return -1;
}

export { getLang };
