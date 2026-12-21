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
  applyAllLeft: () => boolean;
  isMergeEnabled: () => boolean;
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
  mergeControls?: boolean;
  onStats?: (s: DiffStats) => void;
  onRightChange?: () => void;
}): Promise<DiffController> {
  const merge: any = await import('@codemirror/merge');
  const { MergeView, unifiedMergeView, goToNextChunk, goToPreviousChunk } = merge;
  const mergeOn = opts.mergeControls ?? !opts.readOnly;
  host.innerHTML = '';
  host.classList.toggle('diff-merge-enabled', mergeOn);
  host.classList.toggle('diff-unified', opts.mode === 'unified');
  const statsEl = document.createElement('span');
  void statsEl;
  let leftView: EditorView | null = null;
  let rightView: EditorView | null = null;
  let mv: any = null;
  let rightText = opts.right.text;
  let leftText = opts.left.text;
  let statsTimer = 0;
  const scheduleStats = () => {
    if (statsTimer) return;
    statsTimer = window.setTimeout(() => { statsTimer = 0; computeStats(); }, 90);
  };

  const computeStats = () => {
    try {
      let a: any = leftView ? leftView.state.doc : null;
      if (!a && rightView) {
        try { a = merge.getOriginalDoc ? merge.getOriginalDoc(rightView.state) : null; } catch { a = null; }
      }
      if (!a) a = EditorState.create({ doc: leftText }).doc;
      const b: any = rightView ? rightView.state.doc : EditorState.create({ doc: rightText }).doc;
      const chunks = merge.presentableDiff(a.toString(), b.toString(), { timeout: 800 });
      const aLines = new Set<number>();
      const bLines = new Set<number>();
      // presentableDiff 给的是字符级区间：把每个区间覆盖到的行号去重收集；
      // 纯插入且位置正好在行首视为整行新增/删除，不把相邻行算作修改。
      const collect = (doc: any, from: number, to: number, into: Set<number>) => {
        if (from === to) {
          const p = Math.min(from, doc.length);
          const ln = doc.lineAt(p);
          if (ln.from !== p) into.add(ln.number);
          return;
        }
        const start = doc.lineAt(Math.min(from, doc.length)).number;
        const end = doc.lineAt(Math.max(0, Math.min(to - 1, doc.length))).number;
        for (let n = start; n <= end; n++) into.add(n);
      };
      for (const c of chunks) {
        collect(a, Math.min(c.fromA, a.length), Math.min(c.toA, a.length), aLines);
        collect(b, Math.min(c.fromB, b.length), Math.min(c.toB, b.length), bLines);
      }
      opts.onStats?.({ added: bLines.size, removed: aLines.size });
    } catch { /* ignore */ }
  };

  if (opts.mode === 'unified') {
    const state = EditorState.create({
      doc: opts.right.text,
      extensions: [
        ...sideExtensions(opts.theme, opts.settings, opts.readOnly),
        unifiedMergeView({
          original: opts.left.text,
          mergeControls: mergeOn ? (type: 'accept' | 'reject', action: (e: MouseEvent) => void) => {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'diff-merge-btn ' + (type === 'accept' ? 'accept' : 'reject');
            btn.textContent = type === 'accept' ? '采用右侧' : '采用左侧';
            btn.title = type === 'accept' ? '采用右侧内容（保留当前差异块）' : '采用左侧内容（替换当前差异块）';
            btn.addEventListener('mousedown', (e) => action(e));
            return btn;
          } : false,
          collapseUnchanged: opts.collapseUnchanged ? { margin: 3, minSize: 4 } : undefined,
        }),
        EditorView.updateListener.of((u) => {
          if (u.docChanged) { rightText = u.state.doc.toString(); opts.onRightChange?.(); scheduleStats(); }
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
            if (u.docChanged) { rightText = u.state.doc.toString(); opts.onRightChange?.(); scheduleStats(); }
          }),
        ],
      },
      parent: host,
      highlightChanges: true,
      gutter: true,
      revertControls: mergeOn ? 'a-to-b' : undefined,
      renderRevertControl: mergeOn ? () => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'diff-merge-btn';
        btn.textContent = '←';
        btn.title = '采用左侧内容（合并到右侧）';
        btn.setAttribute('aria-label', '采用左侧内容');
        return btn;
      } : undefined,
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

  const applyAllLeft = (): boolean => {
    if (!rightView) return false;
    let chunks: any[] = [];
    try {
      const info = merge.getChunks ? merge.getChunks(rightView.state) : null;
      chunks = info?.chunks || mv?.chunks || [];
    } catch { chunks = mv?.chunks || []; }
    if (!chunks.length) return false;
    let leftDoc: any;
    try {
      leftDoc = leftView ? leftView.state.doc : (merge.getOriginalDoc ? merge.getOriginalDoc(rightView.state) : null);
    } catch { leftDoc = null; }
    if (!leftDoc) {
      const lead = opts.left.text;
      leftDoc = { sliceString: (from: number, to: number) => lead.slice(from, to), length: lead.length };
    }
    const rightDoc = rightView.state.doc;
    const changes: { from: number; to: number; insert: string }[] = [];
    for (const chunk of chunks) {
      const fromA = Math.max(0, Math.min(leftDoc.length, chunk.fromA));
      const toA = Math.max(fromA, Math.min(leftDoc.length, chunk.toA - 1));
      let insert = leftDoc.sliceString(fromA, toA);
      if (chunk.fromA !== chunk.toA && chunk.toB <= rightDoc.length) insert += '\n';
      changes.push({ from: chunk.fromB, to: Math.min(rightDoc.length, chunk.toB), insert });
    }
    if (!changes.length) return false;
    rightView.dispatch({ changes, userEvent: 'revert' });
    return true;
  };

  return {
    destroy: () => {
      if (statsTimer) { window.clearTimeout(statsTimer); statsTimer = 0; }
      try { if (mv) mv.destroy(); else rightView?.destroy(); } catch { /* ignore */ }
      host.classList.remove('diff-merge-enabled', 'diff-unified');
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
    applyAllLeft,
    isMergeEnabled: () => mergeOn && !!rightView && !opts.readOnly,
  };
}

