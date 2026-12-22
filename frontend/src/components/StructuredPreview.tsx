import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import type { DocModel } from '../model/doc';
import { Icon } from '../icons';

type NodeKind = 'object' | 'array' | 'string' | 'number' | 'boolean' | 'null' | 'unknown';

interface StructuredNode {
  id: string;
  label: string | null;
  isIndex: boolean;
  isDocRoot?: boolean;
  kind: NodeKind;
  display: string;
  full?: string;
  line: number;
  children?: StructuredNode[];
  childCount: number;
}

interface StructuredParse {
  ok: boolean;
  error?: string;
  format: 'json' | 'yaml';
  rootSummary: string;
  topNodes: StructuredNode[];
  total: number;
  truncated: boolean;
}

const TYPE_LABEL: Record<NodeKind, string> = {
  object: '对象', array: '数组', string: '字符串', number: '数字', boolean: '布尔', null: 'null', unknown: '值',
};
const MAX_PARSE_NODES = 20000;
const MAX_VISIBLE_ROWS = 2000;

function parseStructured(text: string, kind: 'json' | 'yaml', Y: any): StructuredParse {
  const fail = (error: string): StructuredParse => ({ ok: false, error, format: kind, rootSummary: '', topNodes: [], total: 0, truncated: false });
  const lc = new Y.LineCounter();
  let docs: any[] = [];
  if (kind === 'json') {
    try { JSON.parse(text); } catch (e) { return fail((e as Error).message); }
    let doc: any;
    try { doc = Y.parseDocument(text, { lineCounter: lc, prettyErrors: true, uniqueKeys: false }); }
    catch (e) { return fail((e as Error).message); }
    if (doc?.errors?.length) return fail(doc.errors[0].message);
    docs = [doc];
  } else {
    try { docs = Y.parseAllDocuments(text, { lineCounter: lc, prettyErrors: true, uniqueKeys: false }); }
    catch (e) { return fail((e as Error).message); }
    if (!Array.isArray(docs)) docs = [];
    const errDoc = docs.find((d: any) => d?.errors?.length);
    if (errDoc) return fail(errDoc.errors[0].message);
  }
  if (!docs.length) return { ok: true, format: kind, rootSummary: '空文档', topNodes: [], total: 0, truncated: false };

  const lineOf = (node: any): number => {
    const off = node?.range?.[0];
    if (typeof off !== 'number') return 1;
    try { return lc.linePos(Math.max(0, Math.min(off, text.length))).line || 1; } catch { return 1; }
  };

  let total = 0;
  let truncated = false;

  const scalarValue = (node: any): { kind: NodeKind; display: string; full?: string } => {
    const raw = node && typeof node === 'object' && 'value' in node ? node.value : node;
    if (raw === null || raw === undefined) return { kind: 'null', display: 'null' };
    if (typeof raw === 'string') {
      const json = JSON.stringify(raw);
      if (json.length > 220) return { kind: 'string', display: json.slice(0, 219) + '…"', full: raw.length > 3000 ? raw.slice(0, 3000) + '…' : raw };
      return { kind: 'string', display: json, full: raw };
    }
    if (typeof raw === 'number') return { kind: 'number', display: String(raw) };
    if (typeof raw === 'boolean') return { kind: 'boolean', display: raw ? 'true' : 'false' };
    if (raw instanceof Date) { const iso = raw.toISOString(); return { kind: 'string', display: JSON.stringify(iso), full: iso }; }
    if (typeof raw === 'bigint') return { kind: 'number', display: raw.toString() };
    return { kind: 'unknown', display: String(raw) };
  };

  const build = (node: any, doc: any, label: string | null, isIndex: boolean, id: string, depth: number, lineOverride?: number): StructuredNode => {
    total++;
    if (depth > 100) {
      truncated = true;
      return { id, label, isIndex, kind: 'unknown', display: '…（嵌套过深）', line: lineOverride ?? lineOf(node), childCount: 0 };
    }
    let n = node;
    if (Y.isAlias?.(n)) {
      try { const target = n.resolve(doc); if (target) n = target; } catch { /* ignore */ }
    }
    const line = lineOverride ?? lineOf(n);
    if (Y.isMap?.(n)) {
      const items: any[] = Array.isArray(n.items) ? n.items : [];
      const children: StructuredNode[] = [];
      for (let i = 0; i < items.length; i++) {
        if (total >= MAX_PARSE_NODES) { truncated = true; break; }
        const pair = items[i];
        const kNode = pair?.key;
        let keyText = '';
        if (kNode && Y.isScalar?.(kNode)) keyText = kNode.value === null || kNode.value === undefined ? '' : String(kNode.value);
        else if (kNode) { try { keyText = String(kNode); } catch { keyText = '?'; } }
        const keyLine = lineOf(kNode) || line;
        const childId = `${id}/${i}`;
        const valNode = pair?.value;
        if (valNode === null || valNode === undefined) {
          total++;
          children.push({ id: childId, label: keyText, isIndex: false, kind: 'null', display: 'null', line: keyLine, childCount: 0 });
        } else {
          children.push(build(valNode, doc, keyText, false, childId, depth + 1, keyLine));
        }
      }
      return { id, label, isIndex, kind: 'object', display: '', line, children, childCount: items.length };
    }
    if (Y.isSeq?.(n)) {
      const items: any[] = Array.isArray(n.items) ? n.items : [];
      const children: StructuredNode[] = [];
      for (let i = 0; i < items.length; i++) {
        if (total >= MAX_PARSE_NODES) { truncated = true; break; }
        children.push(build(items[i], doc, String(i), true, `${id}/${i}`, depth + 1));
      }
      return { id, label, isIndex, kind: 'array', display: '', line, children, childCount: items.length };
    }
    const v = scalarValue(n);
    return { id, label, isIndex, kind: v.kind, display: v.display, full: v.full, line, childCount: 0 };
  };

  let topNodes: StructuredNode[] = [];
  let rootSummary = '';
  if (docs.length === 1) {
    const doc = docs[0];
    let contents = doc?.contents;
    if (contents === null || contents === undefined) {
      total = 1;
      topNodes = [{ id: 'root', label: null, isIndex: false, kind: 'null', display: 'null', line: 1, childCount: 0 }];
      rootSummary = '空值';
    } else {
      if (Y.isAlias?.(contents)) { try { const t = contents.resolve(doc); if (t) contents = t; } catch { /* ignore */ } }
      const isContainer = !!(Y.isMap?.(contents) || Y.isSeq?.(contents));
      if (isContainer && Array.isArray(contents.items) && contents.items.length === 0) {
        total = 1;
        const kind: NodeKind = Y.isSeq(contents) ? 'array' : 'object';
        topNodes = [{ id: 'root', label: null, isIndex: false, kind, display: '', line: lineOf(contents), children: [], childCount: 0 }];
        rootSummary = `${TYPE_LABEL[kind]} · 0 项`;
      } else if (isContainer) {
        const root = build(contents, doc, null, false, 'root', 0, lineOf(contents));
        if (root.children && root.children.length) {
          topNodes = root.children;
          rootSummary = `${root.kind === 'array' ? '数组' : '对象'} · ${root.childCount} 项`;
        } else {
          topNodes = [root];
          rootSummary = `${root.kind === 'array' ? '数组' : '对象'} · ${root.childCount} 项`;
        }
      } else {
        const node = build(contents, doc, null, false, 'root', 0, lineOf(contents));
        topNodes = [node];
        rootSummary = node.kind === 'string' ? `字符串 · ${(node.full ?? node.display).length} 字符` : `${TYPE_LABEL[node.kind]}值`;
      }
    }
  } else {
    const roots: StructuredNode[] = [];
    for (let di = 0; di < docs.length; di++) {
      const doc = docs[di];
      const contents = doc?.contents;
      const label = `文档 ${di + 1}`;
      if (contents === null || contents === undefined) {
        total++;
        roots.push({ id: `doc:${di}`, label, isIndex: false, isDocRoot: true, kind: 'null', display: 'null', line: 1, childCount: 0 });
      } else {
        const root = build(contents, doc, label, false, `doc:${di}`, 0, lineOf(contents));
        root.isDocRoot = true;
        roots.push(root);
      }
    }
    topNodes = roots;
    rootSummary = `${docs.length} 个 YAML 文档`;
  }
  return { ok: true, format: kind, rootSummary, topNodes, total, truncated };
}

function defaultExpanded(nodes: StructuredNode[]): Set<string> {
  const out = new Set<string>();
  for (const n of nodes) if (n.children && n.children.length) out.add(n.id);
  return out;
}

function collectContainerIds(nodes: StructuredNode[], out: string[] = []): string[] {
  for (const n of nodes) {
    if (n.children && n.children.length) {
      out.push(n.id);
      collectContainerIds(n.children, out);
    }
  }
  return out;
}

function flattenVisible(nodes: StructuredNode[], expanded: Set<string>): { rows: { node: StructuredNode; depth: number }[]; cut: boolean } {
  const rows: { node: StructuredNode; depth: number }[] = [];
  let cut = false;
  const walk = (list: StructuredNode[], depth: number) => {
    for (const n of list) {
      if (rows.length >= MAX_VISIBLE_ROWS) { cut = true; return; }
      rows.push({ node: n, depth });
      if (n.children && n.children.length && expanded.has(n.id)) walk(n.children, depth + 1);
      if (cut) return;
    }
  };
  walk(nodes, 0);
  return { rows, cut };
}

/** Collapsible JSON / YAML tree preview with click-to-source-line. */
export function StructuredPreview({ doc, text, kind, onJumpLine, onClose }: {
  doc: DocModel;
  text: string;
  kind: 'json' | 'yaml';
  onJumpLine: (line: number) => void;
  onClose?: () => void;
}) {
  const [debounced, setDebounced] = useState(text);
  const [parsed, setParsed] = useState<StructuredParse | null>(null);
  const [busy, setBusy] = useState(false);
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const contextKey = useRef('');
  const treeRef = useRef<HTMLDivElement>(null);

  useEffect(() => { setDebounced(text); }, [text]);
  useEffect(() => {
    const t = window.setTimeout(() => setDebounced(text), 140);
    return () => window.clearTimeout(t);
  }, [text]);

  useEffect(() => {
    let cancelled = false;
    setBusy(true);
    void (async () => {
      try {
        const Y: any = await import('yaml');
        if (cancelled) return;
        const next = parseStructured(debounced, kind, Y);
        if (cancelled) return;
        setParsed(next);
        const ck = `${doc.key}|${kind}`;
        if (next.ok) {
          if (contextKey.current !== ck) {
            contextKey.current = ck;
            setExpanded(defaultExpanded(next.topNodes));
          } else {
            setExpanded((prev) => {
              if (!prev.size) return prev;
              // drop stale ids after an edit changed the tree shape
              const valid = new Set(collectContainerIds(next.topNodes));
              let changed = false;
              const filtered = new Set<string>();
              for (const id of prev) { if (valid.has(id)) filtered.add(id); else changed = true; }
              return changed ? filtered : prev;
            });
          }
        }
      } catch (e) {
        if (!cancelled) setParsed({ ok: false, error: String(e), format: kind, rootSummary: '', topNodes: [], total: 0, truncated: false });
      }
      if (!cancelled) setBusy(false);
    })();
    return () => { cancelled = true; };
  }, [debounced, kind, doc.key]);

  useEffect(() => { if (treeRef.current) treeRef.current.scrollTop = 0; }, [doc.key]);

  const visible = useMemo(() => {
    if (!parsed?.ok) return { rows: [], cut: false };
    return flattenVisible(parsed.topNodes, expanded);
  }, [parsed, expanded]);

  const toggle = (id: string) => {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  };
  const expandAll = () => {
    if (!parsed?.ok) return;
    setExpanded(new Set(collectContainerIds(parsed.topNodes)));
  };
  const collapseAll = () => setExpanded(new Set());

  return (
    <div class="tree-view">
      <div class="vf-prev-head">
        <span class="pv-title">预览</span>
        <span class="vd-chip">{kind === 'yaml' ? 'YAML 树' : 'JSON 树'}</span>
        {parsed?.ok && <span class="tree-root-summary" title={`共解析 ${parsed.total} 个节点`}>{parsed.rootSummary}{parsed.truncated ? '（节点过多已截断）' : ''}</span>}
        {busy && <span class="tree-busy"><span class="spinner sm" /> 解析中…</span>}
        <div class="sp" />
        <button class="vf-btn sm" disabled={!parsed?.ok} onClick={expandAll} title="展开所有对象与数组">全部展开</button>
        <button class="vf-btn sm" disabled={!parsed?.ok} onClick={collapseAll} title="折叠所有对象与数组">全部折叠</button>
        {onClose && <button class="ibtn preview-close" title="关闭预览 (Ctrl+Shift+V)" aria-label="关闭预览" onClick={onClose}><Icon name="close" size={14} /></button>}
      </div>
      <div class="tree-scroll" ref={treeRef}>
        {parsed && !parsed.ok && (
          <div class="tree-error" role="alert">
            <Icon name="warn" size={18} />
            <div>
              <div class="tree-error-title">无法解析为 {kind === 'yaml' ? 'YAML' : 'JSON'}</div>
              <div class="tree-error-msg">{parsed.error}</div>
            </div>
          </div>
        )}
        {parsed?.ok && parsed.topNodes.length === 0 && <div class="sm-empty">空文档</div>}
        {parsed?.ok && visible.rows.map(({ node: n, depth }) => {
          const isContainer = n.kind === 'object' || n.kind === 'array';
          const hasChildren = !!n.children && n.children.length > 0;
          const isExp = expanded.has(n.id);
          return (
            <div key={n.id} class={`tree-row k-${n.kind}${isContainer ? ' container' : ''}`}
              style={{ paddingLeft: `${10 + depth * 16}px` }}
              onClick={() => onJumpLine(n.line)}
              title={`点击跳到第 ${n.line} 行`} role="treeitem" aria-expanded={isContainer && hasChildren ? isExp : undefined}>
              {isContainer && hasChildren ? (
                <button class="tree-tw" title={isExp ? '折叠' : '展开'}
                  onClick={(e) => { e.stopPropagation(); toggle(n.id); }}>
                  <Icon name={isExp ? 'chevronD' : 'chevronR'} size={11} />
                </button>
              ) : <span class="tree-tw-sp" />}
              {n.label !== null && <span class={`tree-key${n.isIndex ? ' is-index' : ''}${n.isDocRoot ? ' is-doc' : ''}`}>{n.label}</span>}
              {n.label !== null && <span class="tree-colon">:</span>}
              {isContainer ? (
                <>
                  <span class="tree-brace">{n.kind === 'array' ? (isExp ? '[' : '[…]') : (isExp ? '{' : '{…}')}</span>
                  <span class="tree-count">{n.childCount} 项</span>
                </>
              ) : (
                <>
                  <span class={`tree-val v-${n.kind}`} title={n.full ?? n.display}>{n.display}</span>
                  <span class={`tree-type t-${n.kind}`}>{TYPE_LABEL[n.kind]}</span>
                </>
              )}
              <span class="tree-line">L{n.line}</span>
            </div>
          );
        })}
        {parsed?.ok && (visible.cut || parsed.total > MAX_VISIBLE_ROWS) && (
          <div class="tree-more muted">节点较多，仅显示前 {MAX_VISIBLE_ROWS} 行{parsed.truncated ? '（文件过大，解析结果已截断）' : ''}</div>
        )}
      </div>
    </div>
  );
}
