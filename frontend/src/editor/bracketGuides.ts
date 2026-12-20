import { RectangleMarker, layer, type EditorView, type ViewUpdate } from '@codemirror/view';
import { matchBrackets } from '@codemirror/language';
import type { EditorState } from '@codemirror/state';

const OPEN: Record<string, string> = { '(': ')', '[': ']', '{': '}' };
const CLOSE: Record<string, string> = { ')': '(', ']': '[', '}': '{' };
const MAX_MARKERS = 500;
const ALL_SCAN_LIMIT = 800_000;
const DEPTH_SCAN_LIMIT = 200_000;

export type BracketGuideMode = 'active' | 'all';

interface Pair { open: number; close: number; depth: number; }

/** Nesting depth (mod 3) of the bracket at `pos`, approximated by a plain text scan. */
function depthAt(state: EditorState, pos: number): number {
  if (pos <= 0) return 0;
  const text = state.sliceDoc(0, Math.min(pos, DEPTH_SCAN_LIMIT));
  let depth = 0;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (OPEN[ch]) depth++;
    else if (CLOSE[ch] && depth > 0) depth--;
  }
  return Math.max(0, depth) % 3;
}

/** Matched bracket pair around empty cursors (same probe order as bracketMatching). */
function activePairs(state: EditorState): Pair[] {
  const out: Pair[] = [];
  const len = state.doc.length;
  if (!len) return out;
  const seen = new Set<string>();
  for (const range of state.selection.ranges) {
    if (!range.empty) continue;
    const head = range.head;
    const m = matchBrackets(state, head, -1)
      || (head > 0 && matchBrackets(state, head - 1, 1))
      || matchBrackets(state, head, 1)
      || (head < len && matchBrackets(state, head + 1, -1));
    if (!m || !m.matched || !m.end) continue;
    const open = Math.min(m.start.from, m.end.from);
    const close = Math.max(m.start.from, m.end.from);
    if (close - open <= 1) continue;
    const key = open + ':' + close;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ open, close, depth: depthAt(state, open) });
  }
  return out;
}

/** All bracket pairs whose opening bracket is inside the viewport. */
function allPairs(view: EditorView): Pair[] {
  const state = view.state, doc = state.doc;
  if (!doc.length || doc.length > ALL_SCAN_LIMIT) return [];
  const vp = view.viewport;
  const scanLimit = Math.min(doc.length, vp.to + 6000);
  const stack: { ch: string; pos: number }[] = [];
  const out: Pair[] = [];
  let lineNo = 1;
  while (lineNo <= doc.lines) {
    const line = doc.line(lineNo);
    if (line.from > scanLimit) break;
    const text = line.text;
    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      if (OPEN[ch]) {
        stack.push({ ch, pos: line.from + i });
      } else if (CLOSE[ch]) {
        const top = stack[stack.length - 1];
        if (top && top.ch === CLOSE[ch]) {
          stack.pop();
          const depth = stack.length % 3;
          const close = line.from + i;
          if (top.pos >= vp.from && top.pos < vp.to && close - top.pos > 1) {
            out.push({ open: top.pos, close, depth });
            if (out.length >= MAX_MARKERS) return out;
          }
        }
      }
    }
    lineNo++;
  }
  return out;
}

function guideMarkers(view: EditorView, mode: BracketGuideMode): RectangleMarker[] {
  const pairs = mode === 'active' ? activePairs(view.state) : allPairs(view);
  if (!pairs.length) return [];
  const sc = view.scrollDOM;
  const rect = sc.getBoundingClientRect();
  const baseLeft = rect.left - sc.scrollLeft * view.scaleX;
  const baseTop = rect.top - sc.scrollTop * view.scaleY;
  const doc = view.state.doc;
  const vp = view.viewport;
  let vpBottom: number | null = null;
  const renderedBottom = (): number => {
    if (vpBottom === null) {
      const c = view.coordsAtPos(Math.max(vp.from, vp.to - 1), 1);
      vpBottom = c ? c.bottom - baseTop : rect.bottom - baseTop;
    }
    return vpBottom;
  };
  const out: RectangleMarker[] = [];
  for (const p of pairs) {
    const oc = view.coordsAtPos(p.open, 1);
    if (!oc) continue;
    const openLine = doc.lineAt(p.open).number;
    const closeLine = doc.lineAt(p.close).number;
    if (openLine === closeLine) {
      const cc = view.coordsAtPos(p.close, -1);
      if (!cc) continue;
      const x1 = oc.right - 0.5;
      const x2 = cc.left + 0.5;
      if (x2 - x1 < 2) continue;
      out.push(new RectangleMarker(`cm-bpg cm-bpg-h cm-bpg-${p.depth}`, x1 - baseLeft, oc.bottom - 3 - baseTop, x2 - x1, 1.5));
    } else {
      const cc = view.coordsAtPos(p.close, -1);
      const bottom = cc ? cc.bottom + 1 : renderedBottom();
      const x = (oc.left + oc.right) / 2;
      const top = oc.top - 1;
      if (bottom - top < 2) continue;
      out.push(new RectangleMarker(`cm-bpg cm-bpg-v cm-bpg-${p.depth}`, x - baseLeft - 0.5, top - baseTop, 1, bottom - top));
    }
  }
  return out;
}

/** Vertical/horizontal guide lines between matched bracket pairs; `active` only follows the cursor's pair. */
export function bracketGuidesExtension(mode: BracketGuideMode) {
  return layer({
    above: false,
    class: 'cm-bpg-layer',
    markers(view) { return guideMarkers(view, mode); },
    update(u: ViewUpdate) { return u.docChanged || u.selectionSet || u.viewportChanged || u.geometryChanged; },
  });
}
