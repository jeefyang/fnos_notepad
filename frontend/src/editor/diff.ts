import { EditorState, StateEffect, type Extension } from '@codemirror/state';
import { EditorView, lineNumbers, highlightActiveLine, keymap, drawSelection } from '@codemirror/view';
import { syntaxHighlighting, HighlightStyle, indentUnit } from '@codemirror/language';
import { tags as t } from '@lezer/highlight';
import { defaultKeymap, history, historyKeymap } from '@codemirror/commands';
import { buildEditorTheme } from './setup';
import type { ThemeDefinition } from '../themes';
import type { Settings } from '../types';

export interface DiffSide {
  title: string;
  text: string;
  lang?: string;
}

function diffHighlight(theme: ThemeDefinition): HighlightStyle {
  const s = theme.syntax;
  return HighlightStyle.define([
    { tag: t.keyword, color: s.keyword }, { tag: t.string, color: s.string }, { tag: t.number, color: s.number },
    { tag: t.comment, color: s.comment, fontStyle: 'italic' }, { tag: t.variableName, color: theme.text },
    { tag: t.propertyName, color: s.property }, { tag: t.tagName, color: s.tag }, { tag: t.attributeName, color: s.attribute },
  ]);
}

function sideExtensions(theme: ThemeDefinition, settings: Settings, readOnly: boolean): Extension[] {
  return [
    history(),
    drawSelection(),
    lineNumbers(),
    highlightActiveLine(),
    keymap.of([...defaultKeymap, ...historyKeymap]),
    buildEditorTheme(theme, settings.fontSize, settings.lineHeight, settings.fontFamily),
    syntaxHighlighting(diffHighlight(theme)),
    indentUnit.of(' '.repeat(settings.tabSize)),
    ...(readOnly ? [EditorState.readOnly.of(true)] : []),
  ];
}

export interface DiffController {
  destroy: () => void;
  applyTheme: (theme: ThemeDefinition, settings: Settings) => void;
  setStats: (added: number, removed: number) => void;
  nextChunk: () => void;
  prevChunk: () => void;
  getRightText: () => string;
  getLeftText: () => string;
  isModified: () => boolean;
  markClean: () => void;
}

export interface DiffStats { added: number; removed: number; }

export async function createDiffView(host: HTMLElement, opts: {
  left: DiffSide;
  right: DiffSide;
  mode: 'split' | 'unified';
  collapseUnchanged: boolean;
  theme: ThemeDefinition;
  settings: Settings;
  readOnly: boolean;
  onStats?: (s: DiffStats) => void;
  onRightChange?: () => void;
}): Promise<DiffController> {
  const merge: any = await import('@codemirror/merge');
  const { MergeView, unifiedMergeView, goToNextChunk, goToPreviousChunk } = merge;
  host.innerHTML = '';
  const statsEl = document.createElement('span');
  void statsEl;
  let leftView: EditorView | null = null;
  let rightView: EditorView | null = null;
  let mv: any = null;
  let rightText = opts.right.text;
  let leftText = opts.left.text;

  const computeStats = () => {
    try {
      let added = 0, removed = 0;
      const a = leftView ? leftView.state.doc : EditorState.create({ doc: leftText }).doc;
      const b = rightView ? rightView.state.doc : EditorState.create({ doc: rightText }).doc;
      const chunks = merge.presentableDiff(a.toString(), b.toString(), { timeout: 800 });
      for (const c of chunks) {
        if (c.toB > c.fromB) added += b.lineAt(Math.min(c.toB, b.length)).number - b.lineAt(Math.min(c.fromB, b.length)).number + 1;
        if (c.toA > c.fromA) removed += a.lineAt(Math.min(c.toA, a.length)).number - a.lineAt(Math.min(c.fromA, a.length)).number + 1;
      }
      // more accurate line-count using chunk ranges
      added = 0; removed = 0;
      for (const c of chunks) {
        const linesA = countLines(a.sliceString(Math.min(c.fromA, a.length), Math.min(c.toA, a.length)));
        const linesB = countLines(b.sliceString(Math.min(c.fromB, b.length), Math.min(c.toB, b.length)));
        if (linesB > linesA) added += linesB - linesA; else if (linesA > linesB) removed += linesA - linesB;
        if (linesA === 0 && linesB > 0) added += linesB;
        if (linesB === 0 && linesA > 0) removed += linesA;
      }
      opts.onStats?.({ added, removed });
    } catch { /* ignore */ }
  };

  if (opts.mode === 'unified') {
    const state = EditorState.create({
      doc: opts.right.text,
      extensions: [
        ...sideExtensions(opts.theme, opts.settings, opts.readOnly),
        unifiedMergeView({
          original: opts.left.text,
          mergeControls: !opts.readOnly,
          collapseUnchanged: opts.collapseUnchanged ? { margin: 3, minSize: 4 } : undefined,
        }),
        EditorView.updateListener.of((u) => {
          if (u.docChanged) { rightText = u.state.doc.toString(); opts.onRightChange?.(); }
        }),
      ],
    });
    rightView = new EditorView({ state, parent: host });
    rightView.dom.style.height = '100%';
    computeStats();
  } else {
    mv = new MergeView({
      a: { doc: opts.left.text, extensions: [...sideExtensions(opts.theme, opts.settings, true), EditorView.editable.of(false)] },
      b: {
        doc: opts.right.text,
        extensions: [
          ...sideExtensions(opts.theme, opts.settings, opts.readOnly),
          EditorView.updateListener.of((u) => {
            if (u.docChanged) { rightText = u.state.doc.toString(); opts.onRightChange?.(); }
          }),
        ],
      },
      parent: host,
      highlightChanges: true,
      gutter: true,
      collapseUnchanged: opts.collapseUnchanged ? { margin: 3, minSize: 4 } : undefined,
      diffConfig: { timeout: 1000 },
    });
    leftView = mv.a;
    rightView = mv.b;
    mv.dom.style.height = '100%';
    leftView!.dom.style.height = '100%';
    rightView!.dom.style.height = '100%';
    computeStats();
  }

  return {
    destroy: () => {
      try { if (mv) mv.destroy(); else rightView?.destroy(); } catch { /* ignore */ }
      host.innerHTML = '';
    },
    applyTheme: (theme, settings) => {
      const ext = [...sideExtensions(theme, settings, opts.readOnly)];
      try {
        if (opts.mode === 'unified') rightView?.dispatch({ effects: StateEffect.reconfigure.of(ext as any) });
        else { leftView?.dispatch({ effects: StateEffect.reconfigure.of(ext as any) }); rightView?.dispatch({ effects: StateEffect.reconfigure.of(ext as any) }); }
      } catch { /* ignore */ }
    },
    setStats: () => computeStats(),
    nextChunk: () => {
      const v = opts.mode === 'unified' ? rightView : rightView;
      if (v) { try { goToNextChunk({ state: v.state, dispatch: (tr: any) => v.dispatch(tr) } as any); } catch { /* ignore */ } }
    },
    prevChunk: () => {
      const v = opts.mode === 'unified' ? rightView : rightView;
      if (v) { try { goToPreviousChunk({ state: v.state, dispatch: (tr: any) => v.dispatch(tr) } as any); } catch { /* ignore */ } }
    },
    getRightText: () => (rightView ? rightView.state.doc.toString() : rightText),
    getLeftText: () => (leftView ? leftView.state.doc.toString() : leftText),
    isModified: () => (rightView ? rightView.state.doc.toString() !== opts.right.text : false),
    markClean: () => { opts.right.text = rightView ? rightView.state.doc.toString() : rightText; },
  };
}

function countLines(s: string): number {
  if (!s) return 0;
  return s.split('\n').length;
}

