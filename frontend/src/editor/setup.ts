import { EditorState, EditorSelection, Compartment, StateEffect, StateField, RangeSetBuilder, type Extension } from '@codemirror/state';
import {
  EditorView, keymap, lineNumbers, highlightActiveLine, highlightActiveLineGutter, drawSelection, dropCursor,
  rectangularSelection, crosshairCursor, highlightSpecialChars, highlightWhitespace, scrollPastEnd,
  Decoration, ViewPlugin, type ViewUpdate, type DecorationSet,
} from '@codemirror/view';
import { forEachDiagnostic } from '@codemirror/lint';
import { bracketGuidesExtension } from './bracketGuides';
import {
  defaultKeymap, history, historyKeymap, undo, redo, toggleLineComment, toggleBlockComment,
} from '@codemirror/commands';
import {
  syntaxHighlighting, HighlightStyle, bracketMatching, indentOnInput, foldGutter, foldKeymap, foldEffect, unfoldEffect,
  indentUnit, type LanguageSupport,
} from '@codemirror/language';
import { tags as t } from '@lezer/highlight';
import { highlightSelectionMatches } from '@codemirror/search';
import { closeBrackets, closeBracketsKeymap } from '@codemirror/autocomplete';
import type { ThemeDefinition } from '../themes';
import { commentTokensFor, type LangInfo } from './languages';
import { stickyHighlightStyle, stickyScrollPlugin } from './sticky';
import type { Settings } from '../types';

/* ---------- highlight style builder from theme ---------- */

export function buildHighlightStyle(theme: ThemeDefinition): HighlightStyle {
  const s = theme.syntax;
  const c = (col: string, opts: Record<string, unknown> = {}) => ({ color: col, ...opts });
  return HighlightStyle.define([
    { tag: [t.comment, t.lineComment, t.blockComment, t.docComment], ...c(s.comment, { fontStyle: 'italic' }) },
    { tag: [t.keyword, t.modifier, t.controlKeyword, t.operatorKeyword, t.definitionKeyword, t.moduleKeyword, t.self], ...c(s.keyword) },
    { tag: [t.string, t.special(t.string), t.docString, t.character, t.attributeValue], ...c(s.string) },
    { tag: [t.number, t.integer, t.float], ...c(s.number) },
    { tag: [t.bool, t.null, t.atom, t.unit], ...c(s.bool) },
    { tag: [t.function(t.variableName), t.function(t.propertyName), t.labelName, t.macroName], ...c(s.function) },
    { tag: [t.typeName, t.className, t.namespace, t.annotation, t.standard(t.typeName), t.standard(t.className)], ...c(s.type) },
    { tag: [t.definition(t.typeName), t.definition(t.className)], ...c(s.type) },
    { tag: [t.variableName, t.definition(t.variableName), t.local(t.variableName)], ...c(s.variable || theme.text) },
    { tag: t.special(t.variableName), ...c(s.constant) },
    { tag: [t.propertyName, t.definition(t.propertyName)], ...c(s.property) },
    { tag: [t.constant(t.variableName), t.constant(t.propertyName)], ...c(s.constant) },
    { tag: t.attributeName, ...c(s.attribute) },
    { tag: [t.tagName, t.angleBracket], ...c(s.tag) },
    { tag: t.operator, ...c(s.operator) },
    { tag: [t.punctuation, t.separator, t.bracket, t.squareBracket, t.paren, t.brace, t.derefOperator], ...c(s.punctuation || theme.text) },
    { tag: [t.meta, t.processingInstruction, t.documentMeta], ...c(s.meta) },
    { tag: t.regexp, ...c(s.regexp) },
    { tag: t.escape, ...c(s.escape) },
    { tag: t.invalid, ...c(s.invalid) },
    { tag: t.link, ...c(s.link, { textDecoration: 'underline' }) },
    { tag: t.url, ...c(s.url) },
    { tag: t.strikethrough, textDecoration: 'line-through' },
    { tag: [t.heading1, t.heading2, t.heading3, t.heading4, t.heading5, t.heading6, t.heading], ...c(s.heading, { fontWeight: 'bold' }) },
    { tag: t.quote, ...c(s.comment, { fontStyle: 'italic' }) },
    { tag: t.list, ...c(s.operator) },
    { tag: t.monospace, ...c(s.string) },
    { tag: t.contentSeparator, ...c(s.comment) },
    { tag: [t.inserted, t.literal], ...c(s.inserted) },
    { tag: t.deleted, ...c(s.deleted) },
    { tag: t.changed, ...c(s.changed) },
    { tag: t.emphasis, fontStyle: 'italic' },
    { tag: t.strong, fontWeight: 'bold' },
    { tag: t.controlOperator, ...c(s.operator) },
    { tag: t.special(t.brace), ...c(s.operator) },
    { tag: t.color, ...c(s.number) },
  ]);
}

export function buildEditorTheme(theme: ThemeDefinition, fontSize: number, lineHeightPx: number, fontFamily: string): Extension {
  return EditorView.theme({
    '&': { color: theme.text, backgroundColor: theme.bg, height: '100%', fontSize: `${fontSize}px` },
    '.cm-scroller': { fontFamily, lineHeight: `${lineHeightPx}px`, overflow: 'auto' },
    '.cm-content': { caretColor: theme.cursor, padding: '6px 0', minHeight: '100%' },
    '.cm-line': { padding: '0 10px 0 8px' },
    '.cm-cursor, .cm-dropCursor': { borderLeftColor: theme.cursor, borderLeftWidth: '2px' },
    '&.cm-focused > .cm-scroller > .cm-selectionLayer .cm-selectionBackground, .cm-selectionBackground, .cm-content ::selection': {
      backgroundColor: theme.selection,
    },
    '.cm-selectionMatch': { backgroundColor: theme.type === 'dark' ? 'rgba(255,255,255,.09)' : 'rgba(0,0,0,.07)' },
    '.cm-searchMatch': { backgroundColor: theme.selectionMatch, borderRadius: '2px', outline: `1px solid ${theme.selectionMatchSelected}` },
    '.cm-searchMatch.cm-searchMatch-selected': { backgroundColor: theme.selectionMatchSelected },
    '.cm-activeLine': { backgroundColor: theme.activeLine },
    '.cm-activeLineGutter': { backgroundColor: 'transparent', color: theme.text },
    '.cm-gutters': { backgroundColor: theme.bg, color: theme.gutterFg, border: 'none', paddingLeft: '4px' },
    '.cm-lineNumbers .cm-gutterElement': { padding: '0 12px 0 8px', minWidth: '36px', opacity: '.72', fontSize: '0.92em' },
    '.cm-foldGutter .cm-gutterElement': { padding: '0 4px', cursor: 'pointer', color: theme.muted },
    '.cm-foldPlaceholder': { backgroundColor: theme.panel2, border: `1px solid ${theme.line}`, color: theme.muted, borderRadius: '4px', padding: '0 6px', margin: '0 2px' },
    '.cm-matchingBracket, &.cm-focused .cm-matchingBracket': { backgroundColor: theme.type === 'dark' ? 'rgba(255,255,255,.10)' : 'rgba(0,0,0,.08)', outline: `1px solid ${theme.accent}55`, borderRadius: '2px' },
    '.cm-nonmatchingBracket, &.cm-focused .cm-nonmatchingBracket': { backgroundColor: 'transparent' },
    '.cm-whitespace': { color: theme.type === 'dark' ? 'rgba(255,255,255,.16)' : 'rgba(0,0,0,.20)' },
    '.cm-placeholder': { color: theme.muted },
    '.cm-tooltip': { backgroundColor: theme.panel, border: `1px solid ${theme.line}`, color: theme.text },
    '.cm-trailingSpace': { backgroundColor: 'rgba(255,80,80,.18)' },
    '&.cm-focused': { outline: 'none' },
    '.cm-content[contenteditable="false"]': { cursor: 'default' },
  }, { dark: theme.type === 'dark' });
}

/* ---------- indent guides ---------- */

const indentGuidesPlugin = ViewPlugin.fromClass(class {
  decorations: DecorationSet;
  constructor(view: EditorView) { this.decorations = this.build(view); }
  update(u: ViewUpdate) {
    if (u.docChanged || u.viewportChanged || u.geometryChanged) this.decorations = this.build(u.view);
  }
  build(view: EditorView): DecorationSet {
    const builder = new RangeSetBuilder<Decoration>();
    const { state } = view;
    const tabSize = state.tabSize;
    for (const { from, to } of view.visibleRanges) {
      let pos = from;
      while (pos <= to) {
        const line = state.doc.lineAt(pos);
        const text = line.text;
        let cols = 0;
        for (let i = 0; i < text.length; i++) {
          const ch = text[i];
          if (ch === ' ') cols++;
          else if (ch === '\t') cols += tabSize - (cols % tabSize);
          else break;
        }
        const levels = Math.floor(cols / tabSize);
        if (levels > 0) {
          const deco = Decoration.line({
            attributes: { class: 'cm-ig-line', style: `--ig-step:${tabSize}ch;--ig-width:${cols}ch` },
          });
          builder.add(line.from, line.from, deco);
        }
        if (line.to >= state.doc.length) break;
        pos = line.to + 1;
      }
    }
    return builder.finish();
  }
}, { decorations: (v) => v.decorations });

const indentGuidesTheme = EditorView.baseTheme({
  '.cm-line.cm-ig-line': {
    backgroundImage: 'repeating-linear-gradient(to right, transparent 0, transparent calc(var(--ig-step) - 1px), var(--indent-guide) calc(var(--ig-step) - 1px), var(--indent-guide) var(--ig-step))',
    backgroundRepeat: 'no-repeat',
    backgroundPosition: '8px 0',
    backgroundSize: 'var(--ig-width) 100%',
  },
});

/* ---------- bracket pair colorization ---------- */

const OPEN: Record<string, string> = { '(': ')', '[': ']', '{': '}' };
const CLOSE: Record<string, string> = { ')': '(', ']': '[', '}': '{' };

const bracketColorPlugin = ViewPlugin.fromClass(class {
  decorations: DecorationSet;
  constructor(view: EditorView) { this.decorations = this.build(view); }
  update(u: ViewUpdate) {
    if (u.docChanged || u.viewportChanged) this.decorations = this.build(u.view);
  }
  build(view: EditorView): DecorationSet {
    const builder = new RangeSetBuilder<Decoration>();
    const { state } = view;
    const doc = state.doc;
    const marks: { from: number; cls: string }[] = [];
    const stack: { ch: string; pos: number }[] = [];
    const viewStart = view.viewport.from;
    const viewEnd = view.viewport.to;
    const scanEnd = Math.min(doc.length, viewEnd + 2000);
    let lineNo = 1;
    while (lineNo <= doc.lines) {
      const line = doc.line(lineNo);
      if (line.from > scanEnd) break;
      const text = line.text;
      for (let i = 0; i < text.length; i++) {
        const ch = text[i];
        if (OPEN[ch]) {
          stack.push({ ch, pos: line.from + i });
        } else if (CLOSE[ch]) {
          if (stack.length && stack[stack.length - 1].ch === CLOSE[ch]) {
            const top = stack.pop()!;
            const depth = stack.length % 3;
            if (top.pos >= viewStart - 3000 && top.pos < viewEnd + 3000) {
              marks.push({ from: top.pos, cls: `cm-bc-${depth}` });
              marks.push({ from: line.from + i, cls: `cm-bc-${depth}` });
            }
          }
        }
      }
      lineNo++;
    }
    marks.sort((a, b) => a.from - b.from);
    for (const m of marks) {
      if (m.from >= viewStart - 5000 && m.from <= viewEnd + 5000) {
        builder.add(m.from, m.from + 1, Decoration.mark({ class: m.cls }));
      }
    }
    return builder.finish();
  }
}, { decorations: (v) => v.decorations });

const bracketColorTheme = EditorView.baseTheme({
  '.cm-bc-0': { color: 'var(--bracket-0)' },
  '.cm-bc-1': { color: 'var(--bracket-1)' },
  '.cm-bc-2': { color: 'var(--bracket-2)' },
});

/* ---------- unicode invisible char highlight ---------- */

const unicodePlugin = ViewPlugin.fromClass(class {
  decorations: DecorationSet;
  constructor(view: EditorView) { this.decorations = this.build(view); }
  update(u: ViewUpdate) {
    if (u.docChanged || u.viewportChanged) this.decorations = this.build(u.view);
  }
  build(view: EditorView): DecorationSet {
    const builder = new RangeSetBuilder<Decoration>();
    const re = /[\u200b-\u200f\u202a-\u202e\u2060-\u2064\ufeff\u00ad]/g;
    for (const { from, to } of view.visibleRanges) {
      const text = view.state.doc.sliceString(from, to);
      let m: RegExpExecArray | null;
      re.lastIndex = 0;
      while ((m = re.exec(text)) !== null) {
        const pos = from + m.index;
        const cp = m[0].codePointAt(0)!.toString(16).toUpperCase().padStart(4, '0');
        builder.add(pos, pos + m[0].length, Decoration.mark({ class: 'cm-invisible-char', attributes: { title: `不可见字符 U+${cp}` } }));
      }
    }
    return builder.finish();
  }
}, { decorations: (v) => v.decorations });

const unicodeTheme = EditorView.baseTheme({
  '.cm-invisible-char': { backgroundColor: 'rgba(255,80,80,.22)', borderRadius: '2px', outline: '1px dashed rgba(255,80,80,.55)' },
});

/* ---------- log level decorator ---------- */

const logPlugin = ViewPlugin.fromClass(class {
  decorations: DecorationSet;
  constructor(view: EditorView) { this.decorations = this.build(view); }
  update(u: ViewUpdate) {
    if (u.docChanged || u.viewportChanged) this.decorations = this.build(u.view);
  }
  build(view: EditorView): DecorationSet {
    const builder = new RangeSetBuilder<Decoration>();
    const re = /(^|[\s\[])(ERROR|FATAL|CRITICAL|Error|Exception|Traceback|WARN|WARNING|Warn|INFO|Info|DEBUG|Debug|TRACE|Trace)(?=[\s:\])]|$)/g;
    for (const { from, to } of view.visibleRanges) {
      const text = view.state.doc.sliceString(from, to);
      let m: RegExpExecArray | null;
      re.lastIndex = 0;
      while ((m = re.exec(text)) !== null) {
        const word = m[2];
        const start = from + m.index + m[1].length;
        const cls = /^(ERROR|FATAL|CRITICAL|Error|Exception|Traceback)/.test(word) ? 'cm-log-error'
          : /^(WARN|WARNING|Warn)/.test(word) ? 'cm-log-warn'
            : /^(INFO|Info)/.test(word) ? 'cm-log-info' : 'cm-log-debug';
        builder.add(start, start + word.length, Decoration.mark({ class: cls }));
      }
    }
    return builder.finish();
  }
}, { decorations: (v) => v.decorations });

const logTheme = EditorView.baseTheme({
  '.cm-log-error': { color: '#f2707a', fontWeight: '600' },
  '.cm-log-warn': { color: '#e5b567', fontWeight: '600' },
  '.cm-log-info': { color: '#6cc4c4' },
  '.cm-log-debug': { color: 'var(--muted)' },
});

/* ---------- search highlight state ---------- */

export interface SearchHighlight {
  matches: { from: number; to: number }[];
  current: number;
}
const setSearchHighlightEffect = StateEffect.define<SearchHighlight | null>();
const searchHighlightField = StateField.define<SearchHighlight | null>({
  create: () => null,
  update: (value, tr) => {
    for (const e of tr.effects) if (e.is(setSearchHighlightEffect)) return e.value;
    if (value && tr.docChanged) {
      // map old positions through changes; invalidate when structure changed a lot
      return value;
    }
    return value;
  },
});

const searchHighlightPlugin = ViewPlugin.fromClass(class {
  decorations: DecorationSet;
  constructor(view: EditorView) { this.decorations = this.build(view); }
  update(u: ViewUpdate) {
    const oldVal = u.startState.field(searchHighlightField, false);
    const newVal = u.state.field(searchHighlightField, false);
    if (oldVal !== newVal || u.docChanged || u.viewportChanged) this.decorations = this.build(u.view);
  }
  build(view: EditorView): DecorationSet {
    const info = view.state.field(searchHighlightField, false);
    if (!info || !info.matches.length) return Decoration.none;
    const builder = new RangeSetBuilder<Decoration>();
    const { from: vFrom, to: vTo } = view.viewport;
    const ms = info.matches;
    for (let i = 0; i < ms.length; i++) {
      const m = ms[i];
      if (m.to < vFrom - 200) continue;
      if (m.from > vTo + 200) break;
      const cls = i === info.current ? 'cm-searchMatch cm-searchMatch-selected' : 'cm-searchMatch';
      const len = Math.max(m.to - m.from, 1);
      builder.add(m.from, Math.min(view.state.doc.length, m.from + len), Decoration.mark({ class: cls }));
    }
    return builder.finish();
  }
}, { decorations: (v) => v.decorations });

export function setSearchHighlight(view: EditorView, info: SearchHighlight | null): void {
  view.dispatch({ effects: setSearchHighlightEffect.of(info) });
}

/* ---------- overview ruler ---------- */

class OverviewRuler {
  private dom: HTMLDivElement;
  private marks: HTMLDivElement;
  private thumb: HTMLDivElement;
  private view: EditorView;
  private onScroll: () => void;
  constructor(view: EditorView) {
    this.view = view;
    this.dom = document.createElement('div');
    this.dom.className = 'cm-overview-ruler';
    this.dom.setAttribute('aria-hidden', 'true');
    this.thumb = document.createElement('div');
    this.thumb.className = 'cm-or-thumb';
    this.marks = document.createElement('div');
    this.marks.className = 'cm-or-marks';
    this.dom.append(this.thumb, this.marks);
    view.dom.appendChild(this.dom);
    this.onScroll = () => this.updateThumb();
    view.scrollDOM.addEventListener('scroll', this.onScroll, { passive: true });
    this.render();
    this.updateThumb();
    view.requestMeasure({ read: () => { this.updateThumb(); } });
  }
  update(u: ViewUpdate) {
    const oldHi = u.startState.field(searchHighlightField, false);
    const newHi = u.state.field(searchHighlightField, false);
    if (u.docChanged || oldHi !== newHi || u.transactions.some((tr) => tr.effects.length)) this.render();
    if (u.geometryChanged || u.docChanged || u.viewportChanged) this.view.requestMeasure({ read: () => { this.updateThumb(); } });
  }
  private render(): void {
    const state = this.view.state;
    const len = Math.max(1, state.doc.length);
    const frag = document.createDocumentFragment();
    const hi = state.field(searchHighlightField, false);
    if (hi && hi.matches.length) {
      const total = hi.matches.length;
      const step = Math.max(1, Math.ceil(total / 400));
      for (let i = 0; i < total; i += step) {
        const el = document.createElement('div');
        el.className = 'cm-or-mark cm-or-match' + (i === hi.current ? ' cm-or-current' : '');
        el.style.top = `${(Math.min(hi.matches[i].from, len) / len) * 100}%`;
        frag.appendChild(el);
      }
    }
    forEachDiagnostic(state, (d, from) => {
      const el = document.createElement('div');
      el.className = 'cm-or-mark ' + (d.severity === 'error' ? 'cm-or-error' : d.severity === 'warning' ? 'cm-or-warning' : 'cm-or-info');
      el.style.top = `${(Math.min(from, len) / len) * 100}%`;
      frag.appendChild(el);
    });
    this.marks.replaceChildren(frag);
  }
  private updateThumb(): void {
    const sc = this.view.scrollDOM;
    const h = this.dom.clientHeight;
    const total = sc.scrollHeight, vis = sc.clientHeight;
    if (h <= 0 || vis <= 0) return;
    if (total <= vis + 1) { this.thumb.style.display = 'none'; return; }
    this.thumb.style.display = 'block';
    const th = Math.max(18, Math.min(h, (vis / total) * h));
    const top = Math.max(0, Math.min(h - th, (sc.scrollTop / total) * h));
    this.thumb.style.height = `${th}px`;
    this.thumb.style.top = `${top}px`;
  }
  destroy(): void {
    this.view.scrollDOM.removeEventListener('scroll', this.onScroll);
    this.dom.remove();
  }
}

const overviewRulerPlugin = ViewPlugin.fromClass(OverviewRuler);

/* ---------- compartments ---------- */

export interface Compartments {
  theme: Compartment;
  highlight: Compartment;
  language: Compartment;
  wrap: Compartment;
  gutter: Compartment;
  indent: Compartment;
  brackets: Compartment;
  whitespace: Compartment;
  unicode: Compartment;
  comment: Compartment;
  readOnly: Compartment;
  features: Compartment;
  attrs: Compartment;
  mouse: Compartment;
}

export function createCompartments(): Compartments {
  return {
    theme: new Compartment(), highlight: new Compartment(), language: new Compartment(), wrap: new Compartment(),
    gutter: new Compartment(), indent: new Compartment(), brackets: new Compartment(), whitespace: new Compartment(),
    unicode: new Compartment(), comment: new Compartment(), readOnly: new Compartment(), features: new Compartment(),
    attrs: new Compartment(), mouse: new Compartment(),
  };
}

export function buildEditorAttrs(settings: Pick<Settings, 'cursorStyle' | 'cursorBlinking' | 'smoothScrolling'>): Extension {
  const cls: string[] = [];
  if (settings.cursorStyle === 'block') cls.push('fn-cursor-block');
  else if (settings.cursorStyle === 'underline') cls.push('fn-cursor-underline');
  if (settings.cursorBlinking === 'solid') cls.push('fn-cursor-solid');
  else if (settings.cursorBlinking === 'smooth') cls.push('fn-cursor-smooth');
  else if (settings.cursorBlinking === 'phase') cls.push('fn-cursor-phase');
  if (settings.smoothScrolling) cls.push('fn-smooth-scroll');
  return EditorView.editorAttributes.of(cls.length ? { class: cls.join(' ') } : {});
}

/** Mouse modifier for adding cursors / rectangular column selection (Alt+click vs Ctrl+click). */
export function buildMouseCompartment(modifier: Settings['multiCursorModifier']): Extension {
  const isAlt = modifier !== 'ctrlCmd';
  const uses = (e: MouseEvent) => (isAlt ? e.altKey : e.ctrlKey || e.metaKey);
  return [
    EditorView.clickAddsSelectionRange.of(uses),
    rectangularSelection({ eventFilter: (e) => e.button === 0 && uses(e) }),
    crosshairCursor({ key: isAlt ? 'Alt' : 'Control' }),
  ];
}

export function buildThemeCompartment(theme: ThemeDefinition, fontSize: number, lineHeight: number, fontFamily: string): Extension {
  const style = buildHighlightStyle(theme);
  return [
    buildEditorTheme(theme, fontSize, lineHeight, fontFamily),
    syntaxHighlighting(style),
    stickyHighlightStyle.of(style),
  ];
}

export function buildGutterCompartment(settings: Pick<Settings, 'lineNumbers'>, large: boolean, lineBase = 0): Extension {
  if (settings.lineNumbers === 'off' && !large) return [];
  return [
    lineNumbers({ formatNumber: (n) => String(n + lineBase) }),
    ...(large ? [] : [foldGutter({ openText: '▾', closedText: '▸' })]),
  ];
}

export function buildWrapCompartment(wrap: boolean): Extension {
  return wrap ? EditorView.lineWrapping : [];
}

export function buildIndentCompartment(tabSize: number, useSpaces: boolean): Extension {
  return [EditorState.tabSize.of(tabSize), indentUnit.of(useSpaces ? ' '.repeat(tabSize) : '\t')];
}

const OPEN_TO_CLOSE: Record<string, string> = { '(': ')', '[': ']', '{': '}' };
const QUOTE_CHARS = new Set(["'", '"', '`']);

export interface BracketOptions {
  matching: boolean;
  colorize: boolean;
  autoCloseBrackets: Settings['autoClosingBrackets'];
  autoCloseQuotes: Settings['autoClosingQuotes'];
  autoSurround: Settings['autoSurround'];
}

/** Typing a bracket/quote: honors auto-closing off, autoSurround (never / languageDefined / always). */
function autoCloseInputHandler(opts: BracketOptions): Extension {
  const bracketsOn = opts.autoCloseBrackets !== 'never';
  const quotesOn = opts.autoCloseQuotes !== 'never';
  const closeEnabled = bracketsOn || quotesOn;
  const handler = EditorView.inputHandler.of((view, _from, _to, text) => {
    if (text.length !== 1 || view.compositionStarted || view.state.readOnly) return false;
    const isOpen = text in OPEN_TO_CLOSE;
    const isQuote = QUOTE_CHARS.has(text);
    if (!isOpen && !isQuote) return false;
    const state = view.state;
    const hasSelection = state.selection.ranges.some((r) => !r.empty);
    const plainInsert = () => {
      const tr = state.changeByRange((range) => ({
        changes: { from: range.from, to: range.to, insert: text },
        range: EditorSelection.cursor(range.from + text.length),
      }));
      view.dispatch(state.update(tr, { scrollIntoView: true, userEvent: 'input.type' }));
      return true;
    };
    const wrapSelections = () => {
      const close = isOpen ? OPEN_TO_CLOSE[text] : text;
      const tr = state.changeByRange((range) => {
        if (range.empty) {
          return {
            changes: { from: range.from, insert: text + close },
            range: EditorSelection.cursor(range.from + text.length),
          };
        }
        return {
          changes: [{ from: range.from, insert: text }, { from: range.to, insert: close }],
          range: EditorSelection.range(range.anchor + text.length, range.head + text.length),
        };
      });
      view.dispatch(state.update(tr, { scrollIntoView: true, userEvent: 'input.type' }));
      return true;
    };
    if (!hasSelection) {
      // Empty cursors: let closeBrackets auto-close only when the matching option allows it.
      if (isOpen ? !bracketsOn : !quotesOn) return plainInsert();
      return false;
    }
    if (opts.autoSurround === 'never') return plainInsert();
    if (opts.autoSurround === 'always') return closeEnabled ? false : wrapSelections();
    // languageDefined
    return closeEnabled ? false : plainInsert();
  });
  return handler;
}

export function buildBracketsCompartment(opts: BracketOptions): Extension {
  const parts: Extension[] = [];
  if (opts.matching) parts.push(bracketMatching());
  if (opts.colorize) parts.push(bracketColorPlugin, bracketColorTheme);
  const bracketsOn = opts.autoCloseBrackets !== 'never';
  const quotesOn = opts.autoCloseQuotes !== 'never';
  if (!bracketsOn || !quotesOn || opts.autoSurround === 'never' || opts.autoSurround === 'always') {
    parts.push(autoCloseInputHandler(opts));
  }
  if (bracketsOn || quotesOn) parts.push(closeBrackets());
  return parts;
}

export function buildWhitespaceCompartment(show: boolean): Extension {
  return show ? highlightWhitespace() : [];
}

export function buildUnicodeCompartment(enabled: boolean): Extension {
  return enabled ? [unicodePlugin, unicodeTheme] : [];
}

export function buildLanguageCompartment(support: LanguageSupport | null, isLog: boolean, large: boolean): Extension {
  const parts: Extension[] = [];
  if (support) parts.push(support);
  if (isLog && !large) parts.push(logPlugin, logTheme);
  return parts;
}

export function buildCommentCompartment(info: LangInfo | undefined, stateTokens?: { line?: string; block?: { open: string; close: string } }): Extension {
  const c = commentTokensFor(info, stateTokens);
  if (!c.line && !c.block) return [];
  const tokens: { line?: string; block?: { open: string; close: string } } = {};
  if (c.line) tokens.line = c.line;
  if (c.block) tokens.block = c.block;
  return EditorState.languageData.of(() => [{ commentTokens: tokens }]);
}

export function buildFeaturesExtension(settings: Pick<Settings, 'indentGuides' | 'occurrencesHighlight' | 'stickyScroll' | 'scrollBeyondLastLine' | 'showOverviewRuler' | 'bracketPairGuides'>, large: boolean): Extension {
  return [
    ...(!large && settings.indentGuides ? [indentGuidesPlugin, indentGuidesTheme] : []),
    ...(settings.occurrencesHighlight && !large ? [highlightSelectionMatches({ highlightWordAroundCursor: true, minSelectionLength: 1 })] : []),
    ...(!large && settings.stickyScroll !== false ? [stickyScrollPlugin] : []),
    ...(!large && settings.bracketPairGuides !== 'off' ? [bracketGuidesExtension(settings.bracketPairGuides === 'all' ? 'all' : 'active')] : []),
    ...(settings.scrollBeyondLastLine !== false ? [scrollPastEnd()] : []),
    ...(settings.showOverviewRuler !== false ? [overviewRulerPlugin] : []),
  ];
}

/** Assemble the full extension list for a fresh editor state. */
export function buildEditorExtensions(p: {
  comps: Compartments;
  theme: ThemeDefinition;
  settings: Pick<Settings, 'fontSize' | 'lineHeight' | 'fontFamily' | 'showWhitespace' | 'indentGuides' | 'bracketPairColorization' | 'bracketPairGuides' | 'occurrencesHighlight' | 'unicodeHighlight' | 'lineNumbers' | 'autoClosingBrackets' | 'autoClosingQuotes' | 'autoSurround' | 'stickyScroll' | 'scrollBeyondLastLine' | 'showOverviewRuler' | 'cursorStyle' | 'cursorBlinking' | 'smoothScrolling' | 'multiCursorModifier'>;
  large: boolean;
  lang: LangInfo | undefined;
  tabSize: number;
  useSpaces: boolean;
  wrap: boolean;
  support: LanguageSupport | null;
  readOnly: boolean;
  isLog: boolean;
  lineBase?: number;
  commentLine?: string;
  commentBlock?: [string, string];
}): Extension[] {
  const { comps, settings, large } = p;
  const exts: Extension[] = [
    EditorState.allowMultipleSelections.of(true),
    history(),
    drawSelection(),
    dropCursor(),
    highlightSpecialChars(),
    highlightActiveLine(),
    highlightActiveLineGutter(),
    indentOnInput(),
    keymap.of([...closeBracketsKeymap, ...defaultKeymap, ...historyKeymap, ...foldKeymap]),
    searchHighlightField,
    searchHighlightPlugin,
    comps.theme.of(buildThemeCompartment(p.theme, settings.fontSize, settings.lineHeight, settings.fontFamily)),
    comps.attrs.of(buildEditorAttrs(settings)),
    comps.mouse.of(buildMouseCompartment(settings.multiCursorModifier)),
    comps.gutter.of(buildGutterCompartment(settings, large, p.lineBase || 0)),
    comps.wrap.of(buildWrapCompartment(p.wrap)),
    comps.indent.of(buildIndentCompartment(p.tabSize, p.useSpaces)),
    comps.brackets.of(buildBracketsCompartment({
      matching: !large,
      colorize: settings.bracketPairColorization && !large,
      autoCloseBrackets: large ? 'never' : settings.autoClosingBrackets,
      autoCloseQuotes: large ? 'never' : settings.autoClosingQuotes,
      autoSurround: settings.autoSurround,
    })),
    comps.whitespace.of(buildWhitespaceCompartment(settings.showWhitespace && !large)),
    comps.unicode.of(buildUnicodeCompartment(settings.unicodeHighlight && !large)),
    comps.language.of(buildLanguageCompartment(p.support, p.isLog, large)),
    comps.comment.of(buildCommentCompartment(p.lang, p.commentLine || p.commentBlock ? { line: p.commentLine, block: p.commentBlock ? { open: p.commentBlock[0], close: p.commentBlock[1] } : undefined } : undefined)),
    comps.features.of(buildFeaturesExtension(settings, large)),
  ];
  if (p.readOnly) exts.push(EditorState.readOnly.of(true), EditorView.editable.of(false));
  return exts;
}

export { undo, redo, toggleLineComment, toggleBlockComment, foldEffect, unfoldEffect };
