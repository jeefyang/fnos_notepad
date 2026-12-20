import { Facet, type Line, type Text } from '@codemirror/state';
import { EditorView, ViewPlugin, type ViewUpdate } from '@codemirror/view';
import {
  ensureSyntaxTree, foldNodeProp, foldState, foldedRanges, language, syntaxTree, type HighlightStyle,
} from '@codemirror/language';
import { highlightTree } from '@lezer/highlight';
import type { SyntaxNode, Tree } from '@lezer/common';

/** The HighlightStyle currently mounted on the editor, so sticky rows share its generated classes. */
export const stickyHighlightStyle = Facet.define<HighlightStyle, HighlightStyle | null>({
  combine: (values) => (values.length ? values[0] : null),
});

const MAX_ROWS = 5;

interface StickySeg { from: number; to: number; cls: string }
interface StickyRow { pos: number; text: string; segs: StickySeg[] }
interface StickyMeasure {
  top: number; left: number; width: number;
  gutter: number; shift: number; tabSize: number;
  rows: StickyRow[];
}
interface StickyMeasureRequest {
  key: unknown;
  read(view: EditorView): StickyMeasure | null;
  write(measured: StickyMeasure | null, view: EditorView): void;
}

// foldNodeProp on these nodes only folds literals / argument lists; not meaningful sticky headers.
const NOISE_NODES = new Set([
  'ObjectExpression', 'ArrayExpression', 'DictionaryExpression', 'SetExpression', 'TupleExpression',
  'ListExpression', 'RecordExpression', 'ArrayInitializer', 'InitializerList', 'LiteralValue', 'ValueList',
  'FormatString', 'TemplateString', 'Interpolation', 'String', 'BracketedTokens', 'ParamList', 'Arguments',
  'ArgumentList', 'ArrayPattern', 'TypeArguments', 'TypeParameters', 'JSXOpenTag', 'JSXSelfClosingTag',
  'Comment', 'BlockComment', 'UseList', 'ParenthesizedExpression',
]);

function isUnfinished(node: SyntaxNode): boolean {
  const last = node.lastChild;
  return !!last && last.to === node.to && last.type.isError;
}

function isHidden(folded: ReturnType<typeof foldedRanges>, pos: number): boolean {
  if (folded.size === 0) return false;
  let hidden = false;
  folded.between(pos, pos, (from, to) => {
    if (from < pos && pos < to) { hidden = true; return false; }
    return undefined;
  });
  return hidden;
}

function indentCols(text: string, tabSize: number): number {
  let cols = 0;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch === ' ') cols++;
    else if (ch === '\t') cols += tabSize - (cols % tabSize);
    else break;
  }
  return cols;
}

function makeRow(tree: Tree | null, style: HighlightStyle | null, line: Line): StickyRow {
  const text = line.text;
  const segs: StickySeg[] = [];
  if (style && tree && tree.length > 0 && line.to <= tree.length && text.length > 0) {
    try {
      highlightTree(tree, style, (from, to, cls) => {
        const a = Math.max(0, from - line.from);
        const b = Math.min(text.length, to - line.from);
        if (b > a) segs.push({ from: a, to: b, cls });
      }, line.from, line.to);
    } catch { /* ignore highlight errors */ }
  }
  return { pos: line.from, text, segs };
}

function findHeaderLine(doc: Text, line: Line): Line {
  if (!/^[\s{}\[\]();,]*$/.test(line.text)) return line;
  for (let n = line.number - 1, steps = 0; n >= 1 && steps < 4; n--, steps++) {
    const l = doc.line(n);
    if (!l.text.trim()) continue;
    if (!/^[\s{}\[\]();,]*$/.test(l.text)) return l;
  }
  return line;
}

function markdownRows(view: EditorView, topHeight: number, topLine: Line): StickyRow[] {
  const state = view.state;
  const doc = state.doc;
  const probe = Math.min(doc.length, topLine.to);
  let tree: Tree = syntaxTree(state);
  if (tree.length < probe) {
    const more = ensureSyntaxTree(state, probe, 15);
    if (more) tree = more;
  }
  if (tree.length === 0) return [];
  const folded = foldedRanges(state);
  const style = state.facet(stickyHighlightStyle);
  const stack: { level: number; from: number }[] = [];
  for (let child = tree.topNode.firstChild; child; child = child.nextSibling) {
    if (child.from > probe) break;
    const m = /^(?:ATX|Setext)Heading(\d)$/.exec(child.type.name);
    if (!m) continue;
    const level = Number(m[1]);
    while (stack.length && stack[stack.length - 1].level >= level) stack.pop();
    stack.push({ level, from: child.from });
  }
  const lines: Line[] = [];
  for (const h of stack) {
    const line = doc.lineAt(h.from);
    if (line.from > topLine.to) continue;
    if (isHidden(folded, line.from)) continue;
    if (view.lineBlockAt(line.from).top >= topHeight - 0.5) continue;
    if (!line.text.trim()) continue;
    lines.push(line);
  }
  return lines.slice(-MAX_ROWS).map((line) => makeRow(tree, style, line));
}

function codeRows(view: EditorView, topHeight: number, topLine: Line): StickyRow[] {
  const state = view.state;
  const doc = state.doc;
  if (doc.length === 0) return [];
  let probe = topLine.from === topLine.to ? topLine.from : topLine.to - 1;
  probe = Math.max(0, Math.min(doc.length - 1, probe));
  let tree: Tree = syntaxTree(state);
  if (tree.length <= probe) {
    const more = ensureSyntaxTree(state, probe + 1, 15);
    if (more) tree = more;
  }
  if (tree.length === 0) return [];
  const complete = tree.length >= doc.length;
  const folded = foldedRanges(state);
  const style = state.facet(stickyHighlightStyle);
  const picked: Line[] = [];
  const seen = new Set<number>();
  for (let it: ReturnType<Tree['resolveStack']> | null = tree.resolveStack(probe, 1); it; it = it.next) {
    const node = it.node;
    if (NOISE_NODES.has(node.type.name)) continue;
    const prop = node.type.prop(foldNodeProp);
    if (!prop) continue;
    if (!complete && node.to >= tree.length - 50 && isUnfinished(node)) continue;
    let value: { from: number; to: number } | null;
    try { value = prop(node, state); } catch { continue; }
    if (!value) continue;
    const line = findHeaderLine(doc, doc.lineAt(Math.min(node.from, doc.length)));
    if (value.to - value.from < 2) {
      // Go's StructType / InterfaceType wrap the body in a single child, so foldInside yields a 1-char range.
      if (!/^(StructType|InterfaceType)$/.test(node.type.name) || node.to <= line.to) continue;
      value = { from: value.from, to: node.to };
    }
    if (value.from > probe || value.to <= probe) continue;
    if (value.to <= line.to) continue;
    if (seen.has(line.from)) continue;
    seen.add(line.from);
    if (isHidden(folded, line.from)) continue;
    if (view.lineBlockAt(line.from).top >= topHeight - 0.5) continue;
    picked.push(line);
  }
  return picked.reverse().slice(-MAX_ROWS).map((line) => makeRow(tree, style, line));
}

function indentRows(view: EditorView, topHeight: number, topLine: Line): StickyRow[] {
  const state = view.state;
  const doc = state.doc;
  const tabSize = state.tabSize;
  const folded = foldedRanges(state);
  let base: Line | null = null;
  const last = Math.min(doc.lines, topLine.number + 60);
  for (let n = topLine.number; n <= last; n++) {
    const l = doc.line(n);
    if (l.text.trim().length) { base = l; break; }
  }
  if (!base) return [];
  let indent = indentCols(base.text, tabSize);
  if (indent <= 0) return [];
  const found: Line[] = [];
  let scanned = 0;
  for (let n = base.number - 1; n >= 1 && scanned < 4000; n--, scanned++) {
    const l = doc.line(n);
    if (!l.text.trim().length) continue;
    if (isHidden(folded, l.from)) continue;
    const ind = indentCols(l.text, tabSize);
    if (ind >= indent) continue;
    if (/^[}\])]/.test(l.text.trim())) continue;
    if (view.lineBlockAt(l.from).top >= topHeight - 0.5) continue;
    found.push(l);
    indent = ind;
    if (indent <= 0) break;
  }
  if (!found.length) return [];
  const tree = syntaxTree(state);
  const style = state.facet(stickyHighlightStyle);
  return found.reverse().slice(-MAX_ROWS).map((line) => makeRow(tree, style, line));
}

function computeRows(view: EditorView, topHeight: number, topLine: Line): StickyRow[] {
  if (view.state.facet(language)?.name === 'markdown') return markdownRows(view, topHeight, topLine);
  const rows = codeRows(view, topHeight, topLine);
  if (rows.length) return rows;
  return indentRows(view, topHeight, topLine);
}

class StickyScroll {
  view: EditorView;
  dom: HTMLDivElement;
  visible = false;
  private destroyed = false;
  private rowsKey = '';
  private layoutKey = '';
  private measureReq: StickyMeasureRequest;
  private resizeObs: ResizeObserver | null = null;

  private onScroll = (): void => {
    if (!this.destroyed) this.view.requestMeasure(this.measureReq);
  };

  private onWheel = (e: WheelEvent): void => {
    const sc = this.view.scrollDOM;
    const unit = e.deltaMode === 1 ? this.view.defaultLineHeight : e.deltaMode === 2 ? sc.clientHeight : 1;
    e.preventDefault();
    if (e.deltaY) sc.scrollTop += e.deltaY * unit;
    if (e.deltaX) sc.scrollLeft += e.deltaX * unit;
    this.onScroll();
  };

  private onMouseDown = (e: MouseEvent): void => {
    const target = e.target as HTMLElement | null;
    if (target && target.closest('.cm-sticky-row')) e.preventDefault();
  };

  private onClick = (e: MouseEvent): void => {
    const targetEl = e.target as HTMLElement | null;
    const rowEl = targetEl ? targetEl.closest('.cm-sticky-row') as HTMLElement | null : null;
    if (!rowEl) return;
    const pos = Number(rowEl.dataset.pos);
    if (!Number.isFinite(pos)) return;
    const view = this.view;
    const doc = view.state.doc;
    const target = Math.max(0, Math.min(doc.length, pos));
    view.dispatch({ selection: { anchor: target } });
    try {
      const sc = view.scrollDOM;
      const padTop = view.documentPadding.top;
      const block = view.lineBlockAt(target);
      const targetTop = padTop + block.top;
      const firstRow = this.dom.querySelector('.cm-sticky-row') as HTMLElement | null;
      const lineH = (firstRow && firstRow.getBoundingClientRect().height) || view.defaultLineHeight;
      // Sticky rows that remain pinned once the target line sits at the top of the viewport.
      const above = computeRows(view, block.top, doc.lineAt(target)).length;
      const max = Math.max(0, sc.scrollHeight - sc.clientHeight);
      sc.scrollTop = Math.max(0, Math.min(max, targetTop - above * lineH));
      view.requestMeasure(this.measureReq);
    } catch { /* ignore */ }
    view.focus();
  };

  constructor(view: EditorView) {
    this.view = view;
    this.dom = document.createElement('div');
    this.dom.className = 'cm-sticky';
    this.dom.setAttribute('aria-hidden', 'true');
    this.dom.style.display = 'none';
    this.measureReq = { key: this, read: (v) => this.read(v), write: (m, v) => this.write(m, v) };
    view.dom.appendChild(this.dom);
    view.scrollDOM.addEventListener('scroll', this.onScroll, { passive: true });
    this.dom.addEventListener('wheel', this.onWheel, { passive: false });
    this.dom.addEventListener('mousedown', this.onMouseDown);
    this.dom.addEventListener('click', this.onClick);
    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObs = new ResizeObserver(() => {
        if (!this.destroyed) view.requestMeasure(this.measureReq);
      });
      this.resizeObs.observe(view.scrollDOM);
    }
    view.requestMeasure(this.measureReq);
  }

  private read(view: EditorView): StickyMeasure | null {
    if (this.destroyed) return null;
    const scroller = view.scrollDOM;
    if (scroller.clientWidth <= 0 || scroller.clientHeight <= 0) return null;
    const scrollerRect = scroller.getBoundingClientRect();
    const editorRect = view.dom.getBoundingClientRect();
    const scrollLeft = scroller.scrollLeft;
    const contentRect = view.contentDOM.getBoundingClientRect();
    // contentRect shifts left with horizontal scroll; adding scrollLeft recovers the sticky gutter width.
    const gutterWidth = Math.max(0, Math.min(scroller.clientWidth, contentRect.left - scrollerRect.left + scrollLeft));
    let rows: StickyRow[] = [];
    if (scroller.scrollTop > 0.5 && view.viewportLineBlocks.length > 0) {
      try {
        const topHeight = Math.max(0, scrollerRect.top - view.documentTop);
        const topBlock = view.lineBlockAtHeight(topHeight + 0.5);
        const topLine = view.state.doc.lineAt(topBlock.from);
        rows = computeRows(view, topHeight, topLine);
      } catch { rows = []; }
    }
    return {
      top: scrollerRect.top - editorRect.top,
      left: scrollerRect.left - editorRect.left,
      width: scroller.clientWidth,
      gutter: gutterWidth,
      shift: scrollLeft,
      tabSize: view.state.tabSize,
      rows,
    };
  }

  private write(m: StickyMeasure | null, _view: EditorView): void {
    if (this.destroyed) return;
    if (!m) { this.hide(); return; }
    const rows = m.rows;
    if (!rows.length) { this.hide(); return; }
    const s = this.dom.style;
    const layoutKey = `${m.top}|${m.left}|${m.width}|${m.gutter}|${m.shift}|${m.tabSize}`;
    if (layoutKey !== this.layoutKey) {
      this.layoutKey = layoutKey;
      s.top = `${m.top}px`;
      s.left = `${m.left}px`;
      s.width = `${m.width}px`;
      s.setProperty('--sticky-gutter', `${m.gutter}px`);
      s.setProperty('--sticky-shift', `${-m.shift}px`);
      s.setProperty('--sticky-tab', String(m.tabSize));
    }
    let key = '';
    for (const r of rows) {
      key += `${r.pos}\u0001${r.text}`;
      for (const seg of r.segs) key += `\u0003${seg.from},${seg.to},${seg.cls}`;
      key += '\u0002';
    }
    if (key !== this.rowsKey) {
      this.rowsKey = key;
      const frag = document.createDocumentFragment();
      for (const r of rows) {
        const rowEl = document.createElement('div');
        rowEl.className = 'cm-sticky-row';
        rowEl.dataset.pos = String(r.pos);
        const clipEl = document.createElement('div');
        clipEl.className = 'cm-sticky-clip';
        const textEl = document.createElement('span');
        textEl.className = 'cm-sticky-text';
        let cursor = 0;
        for (const seg of r.segs) {
          if (seg.from > cursor) textEl.append(document.createTextNode(r.text.slice(cursor, seg.from)));
          if (seg.to > seg.from) {
            const sp = document.createElement('span');
            sp.className = seg.cls;
            sp.textContent = r.text.slice(seg.from, seg.to);
            textEl.append(sp);
          }
          cursor = Math.max(cursor, seg.to);
        }
        if (cursor < r.text.length) textEl.append(document.createTextNode(r.text.slice(cursor)));
        clipEl.append(textEl);
        rowEl.append(clipEl);
        frag.append(rowEl);
      }
      this.dom.replaceChildren(frag);
    }
    if (!this.visible) {
      this.visible = true;
      this.dom.style.display = 'block';
    }
  }

  private hide(): void {
    if (this.visible) {
      this.visible = false;
      this.dom.style.display = 'none';
    }
    if (this.rowsKey) {
      this.rowsKey = '';
      this.dom.replaceChildren();
    }
  }

  update(u: ViewUpdate): void {
    if (
      u.docChanged || u.viewportChanged || u.geometryChanged || u.heightChanged ||
      u.startState.facet(language) !== u.state.facet(language) ||
      u.startState.facet(stickyHighlightStyle) !== u.state.facet(stickyHighlightStyle) ||
      syntaxTree(u.startState) !== syntaxTree(u.state) ||
      u.startState.field(foldState, false) !== u.state.field(foldState, false) ||
      u.startState.tabSize !== u.state.tabSize ||
      u.transactions.some((tr) => tr.reconfigured)
    ) {
      u.view.requestMeasure(this.measureReq);
    }
  }

  destroy(): void {
    this.destroyed = true;
    this.view.scrollDOM.removeEventListener('scroll', this.onScroll);
    this.dom.removeEventListener('wheel', this.onWheel);
    this.dom.removeEventListener('mousedown', this.onMouseDown);
    this.dom.removeEventListener('click', this.onClick);
    if (this.resizeObs) { this.resizeObs.disconnect(); this.resizeObs = null; }
    this.dom.remove();
    this.visible = false;
  }
}

export const stickyScrollPlugin = ViewPlugin.fromClass(StickyScroll, {
  provide: (plugin) => EditorView.coveredMargins.of((view) => {
    const p = view.plugin(plugin);
    if (!p || !p.visible || !p.dom.isConnected) return null;
    const r = p.dom.getBoundingClientRect();
    if (r.height < 1) return null;
    return { top: r.bottom, elt: p.dom };
  }),
});
