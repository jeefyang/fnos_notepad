import { useRef } from 'preact/hooks';
import type { AppApi } from '../state';
import type { LayoutNode } from '../types';
import { GroupView } from './GroupView';
import { Sash } from './common';

const MIN = 0.1;

/** Apply an incremental pixel delta to the boundary between child i and i+1 while preserving their sum. */
function adjustSizes(sizes: number[], i: number, deltaFrac: number): number[] {
  const out = [...sizes];
  const a = out[i]; const b = out[i + 1];
  if (a === undefined || b === undefined) return out;
  const total = a + b;
  const na = Math.max(MIN, Math.min(total - MIN, a + deltaFrac));
  out[i] = na; out[i + 1] = total - na;
  return out;
}

function SplitView({ app, node }: { app: AppApi; node: Extract<LayoutNode, { type: 'split' }> }) {
  const ref = useRef<HTMLDivElement>(null);
  const isRow = node.dir === 'row';
  const children = node.children;
  if (!node.sizes || node.sizes.length !== children.length) node.sizes = children.map(() => 1 / children.length);
  const sizes = node.sizes!;
  return (
    <div ref={ref} class={`split split-${node.dir}`}>
      {children.map((child, i) => (
        <div class="split-cell" key={i} style={{ display: 'contents' }}>
          <div class="split-child" style={{ flex: `${Math.max(0.05, sizes[i] ?? 1 / children.length)} 1 0px` }}>
            <LayoutView app={app} node={child} />
          </div>
          {i < children.length - 1 && (
            <Sash dir={isRow ? 'h' : 'v'} className="layout-sash"
              onDrag={(delta) => {
                const el = ref.current;
                if (!el) return;
                const total = isRow ? el.clientWidth : el.clientHeight;
                if (total <= 0) return;
                node.sizes = adjustSizes(node.sizes || sizes, i, delta / total);
                app.force();
              }}
              onDragEnd={() => app.scheduleSessionSave()}
              onReset={() => { node.sizes = children.map(() => 1 / children.length); app.scheduleSessionSave(); app.force(); }} />
          )}
        </div>
      ))}
    </div>
  );
}

export function LayoutView({ app, node }: { app: AppApi; node: LayoutNode }) {
  if (node.type === 'leaf') {
    const g = app.groupById(node.groupId);
    if (!g) return <div class="group-view empty-group" />;
    return <GroupView app={app} group={g} />;
  }
  return <SplitView app={app} node={node} />;
}
