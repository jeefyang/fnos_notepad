import { StateEffect, StateField, RangeSet } from '@codemirror/state';
import { EditorView, Decoration, GutterMarker, gutterLineClass } from '@codemirror/view';

export const toggleBookmarkEffect = StateEffect.define<number>();
export const clearBookmarksEffect = StateEffect.define<null>();

interface LineDoc {
  length: number;
  lineAt(pos: number): { from: number };
}

function normalize(positions: number[], doc: LineDoc): number[] {
  const set = new Set<number>();
  for (const p of positions) {
    const safe = Math.max(0, Math.min(doc.length, p));
    set.add(doc.lineAt(safe).from);
  }
  return [...set].sort((a, b) => a - b);
}

/** Line-start positions of bookmarked lines; mapped through document changes. */
export const bookmarkField = StateField.define<number[]>({
  create: () => [],
  update(marks, tr) {
    let next = marks;
    if (tr.docChanged && marks.length) next = normalize(marks.map((p) => tr.changes.mapPos(p, 1)), tr.newDoc);
    let touched = false;
    for (const e of tr.effects) {
      if (e.is(toggleBookmarkEffect)) {
        const pos = Math.max(0, Math.min(tr.newDoc.length, e.value));
        const lineFrom = tr.newDoc.lineAt(pos).from;
        const list = normalize(next, tr.newDoc);
        const i = list.indexOf(lineFrom);
        if (i >= 0) list.splice(i, 1); else list.push(lineFrom);
        next = list.sort((a, b) => a - b);
        touched = true;
      } else if (e.is(clearBookmarksEffect)) {
        next = [];
        touched = true;
      }
    }
    if (!tr.docChanged && !touched) return marks;
    if (next === marks) return marks;
    if (next.length === marks.length && next.every((v, i) => v === marks[i])) return marks;
    return next;
  },
});

class BookmarkGutterMarker extends GutterMarker {
  elementClass = 'cm-bookmark-gutter';
}
const bookmarkMarker = new BookmarkGutterMarker();

const bookmarkGutter = gutterLineClass.compute([bookmarkField], (state) => {
  const marks = state.field(bookmarkField);
  if (!marks.length) return RangeSet.empty as RangeSet<GutterMarker>;
  return RangeSet.of(marks.map((p) => bookmarkMarker.range(p)), true) as RangeSet<GutterMarker>;
});

const bookmarkDecorations = EditorView.decorations.compute([bookmarkField], (state) => {
  const marks = state.field(bookmarkField);
  if (!marks.length) return Decoration.none;
  const ranges = marks.map((p) => Decoration.line({ class: 'cm-bookmark-line' }).range(Math.max(0, Math.min(state.doc.length, p))));
  return RangeSet.of(ranges, true);
});

export function bookmarkExtensions() {
  return [bookmarkField, bookmarkGutter, bookmarkDecorations];
}
