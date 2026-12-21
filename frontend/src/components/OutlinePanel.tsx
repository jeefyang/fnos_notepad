import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import type { AppApi } from '../state';
import { FileIcon, Icon } from '../icons';
import { buildOutline, outlineModeFor, type OutlineItem, type OutlineMode, type OutlineResult } from '../outline';

const MAX_ROWS = 900;
const MODE_LABEL: Record<OutlineMode, string> = {
  markdown: 'Markdown', json: 'JSON', yaml: 'YAML', log: '日志', code: '代码', plain: '纯文本',
};
const MODE_PLACEHOLDER: Record<Exclude<OutlineMode, 'plain'>, string> = {
  markdown: '输入 # 标题 生成大纲',
  json: '对象键与数组项将显示为层级大纲',
  yaml: '对象键与数组项将显示为层级大纲',
  log: '按日志级别或时间戳分组',
  code: '函数、类、类型与常量符号',
};

function kindBadge(kind: string): string {
  if (/^h[1-6]$/.test(kind)) return kind.toUpperCase();
  switch (kind) {
    case 'object': return '{}';
    case 'array': return '[]';
    case 'string': return 'S';
    case 'number': return '#';
    case 'boolean': return 'B';
    case 'null': return '∅';
    case 'alias': return '@';
    case 'unknown': return '?';
    case 'error': return 'E';
    case 'warn': return 'W';
    case 'info': return 'I';
    case 'debug': return 'D';
    case 'other': return '·';
    case 'function': return 'ƒ';
    case 'method': return 'm';
    case 'class': return 'C';
    case 'type': return 'T';
    case 'constant': return 'K';
    case 'property': return 'P';
    default: return kind.slice(0, 1).toUpperCase() || '·';
  }
}

function collectContainerIds(items: OutlineItem[], out: string[] = []): string[] {
  for (const it of items) {
    if (it.children && it.children.length) {
      out.push(it.id);
      collectContainerIds(it.children, out);
    }
  }
  return out;
}

function defaultCollapsed(res: OutlineResult): Set<string> {
  const out = new Set<string>();
  const walk = (items: OutlineItem[], depth: number) => {
    for (const it of items) {
      if (!it.children || !it.children.length) continue;
      if (res.mode === 'log') {
        if (it.kind === 'info' || it.kind === 'debug') out.add(it.id);
      } else if (res.mode === 'json' || res.mode === 'yaml') {
        if (depth >= 1) out.add(it.id);
      }
      walk(it.children, depth + 1);
    }
  };
  walk(res.items, 0);
  return out;
}

function flatten(items: OutlineItem[], collapsed: Set<string>): { rows: { item: OutlineItem; depth: number }[]; cut: boolean } {
  const rows: { item: OutlineItem; depth: number }[] = [];
  let cut = false;
  const walk = (list: OutlineItem[], depth: number) => {
    for (const it of list) {
      if (rows.length >= MAX_ROWS) { cut = true; return; }
      rows.push({ item: it, depth });
      if (it.children && it.children.length && !collapsed.has(it.id)) walk(it.children, depth + 1);
      if (cut) return;
    }
  };
  walk(items, 0);
  return { rows, cut };
}

export function OutlinePanel({ app }: { app: AppApi }) {
  const S = app.S;
  const g = app.activeGroup();
  const tab = g?.tabs[g.activeTab];
  const doc = tab && !tab.diff ? S.docs.get(app.docKeyOfTab(tab)) : undefined;
  const lang = doc ? app.langForDoc(doc, (doc.text.split('\n', 1)[0] || '')) : null;
  const mode: OutlineMode = doc && lang ? outlineModeFor(lang, doc.name) : 'plain';
  const textDoc = !!doc && !doc.binary && !doc.image && !doc.missing;
  const canOutline = textDoc && mode !== 'plain';
  const text = canOutline ? doc!.text : '';
  const lineOffset = doc?.largeMode === 'giant' && doc.giant ? Math.max(0, doc.giant.firstLine - 1) : 0;
  const ctx = doc ? `${doc.key}|${mode}|${doc.largeMode === 'giant' ? lineOffset : 0}` : '';

  const [debouncedState, setDebouncedState] = useState({ ctx, text });
  const [compiled, setCompiled] = useState<{ ctx: string; res: OutlineResult | null }>({ ctx: '', res: null });
  const [busy, setBusy] = useState(false);
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const contextKey = useRef('');
  const listRef = useRef<HTMLDivElement>(null);
  const [reloadTick, setReloadTick] = useState(0);

  useEffect(() => {
    if (debouncedState.ctx !== ctx) { setDebouncedState({ ctx, text }); return; }
    if (debouncedState.text === text) return;
    const t = window.setTimeout(() => setDebouncedState({ ctx, text }), 170);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [text, ctx]);
  const debounced = debouncedState.ctx === ctx ? debouncedState.text : text;

  useEffect(() => {
    if (!doc || !canOutline) {
      setBusy(false);
      setCompiled({ ctx: doc ? ctx : '', res: null });
      return;
    }
    let cancelled = false;
    setBusy(true);
    void (async () => {
      let next: OutlineResult;
      try {
        next = await buildOutline(debounced, mode, { lineOffset });
      } catch (e) {
        next = { mode, ok: false, error: (e as Error)?.message || String(e), summary: '', items: [], total: 0, truncated: false };
      }
      if (cancelled) return;
      setCompiled({ ctx, res: next });
      if (next.ok) {
        const nextContainers = new Set(collectContainerIds(next.items));
        if (contextKey.current !== ctx) {
          contextKey.current = ctx;
          setCollapsed(defaultCollapsed(next));
        } else {
          setCollapsed((prev) => {
            if (!prev.size) return prev;
            let changed = false;
            const out = new Set<string>();
            for (const id of prev) { if (nextContainers.has(id)) out.add(id); else changed = true; }
            return changed ? out : prev;
          });
        }
      }
      setBusy(false);
    })();
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [doc?.key, mode, debounced, lineOffset, canOutline, reloadTick]);

  useEffect(() => {
    if (listRef.current) listRef.current.scrollTop = 0;
  }, [doc?.key]);

  const result = compiled.ctx === ctx ? compiled.res : null;
  const containerIds = useMemo(() => (result?.ok ? collectContainerIds(result.items) : []), [result]);
  const hasContainers = containerIds.length > 0;
  const visible = useMemo(() => {
    if (!result?.ok) return { rows: [], cut: false };
    return flatten(result.items, collapsed);
  }, [result, collapsed]);

  const toggle = (id: string) => {
    setCollapsed((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  };
  const expandAll = () => setCollapsed(new Set());
  const collapseAll = () => setCollapsed(new Set(containerIds));

  const jump = (item: OutlineItem) => {
    if (!doc || !g) return;
    const line = Math.max(1, item.line);
    const col = Math.max(1, item.column ?? 1);
    if (doc.largeMode === 'giant') {
      app.giantGotoLine(doc, line, col - 1);
    } else {
      if (S.activeGroup !== g.id) app.focusGroup(g.id);
      if (S.narrow && (S as any).narrowMode === 'preview') (S as any).narrowMode = 'edit';
      const ctrl = app.getController(doc.key);
      if (ctrl && !ctrl.destroyed) ctrl.setCursor(line, col);
    }
    if (S.width < 1024 && S.sidebarOpen) {
      S.sidebarOpen = false;
      app.scheduleSessionSave();
    }
    app.force();
  };

  let emptyMsg: string | null = null;
  let emptySub = '';
  if (!doc) {
    emptyMsg = '没有打开的文件';
    emptySub = '打开文件后在此查看大纲';
  } else if (!textDoc) {
    emptyMsg = doc.missing ? '文件不存在或已被删除' : '当前文件不支持大纲';
    emptySub = doc.missing ? '' : '二进制或图片文件无法解析';
  } else if (mode === 'plain') {
    emptyMsg = '当前语言不支持大纲';
    emptySub = '支持 Markdown、JSON、YAML、日志与常见代码文件';
  }

  const pending = canOutline && (busy || text !== debounced);

  return (
    <>
      <div class="vf-head">
        <span class="vf-title">大纲</span>
        <div class="vf-head-acts">
          <button class="ibtn" title="全部展开" disabled={!hasContainers} onClick={expandAll}><Icon name="expand" size={14} /></button>
          <button class="ibtn" title="全部折叠" disabled={!hasContainers} onClick={collapseAll}><Icon name="collapse" size={14} /></button>
          <button class="ibtn" title="刷新大纲" disabled={!canOutline} onClick={() => setReloadTick((v) => v + 1)}><Icon name="refresh" size={14} /></button>
          <button class="ibtn side-collapse" title="收起侧栏 (Ctrl+B)" onClick={() => app.toggleSidebar()}><Icon name="sidebar" size={15} /></button>
        </div>
      </div>
      <div class="ol-doc">
        {doc ? <FileIcon name={doc.name} path={doc.path || ''} size={15} /> : <Icon name="outline" size={15} />}
        <span class="ol-docname" title={doc?.path || doc?.name || ''}>{doc ? doc.name : '大纲'}</span>
        {doc && textDoc && <span class="vd-chip">{doc.largeMode === 'giant' ? `当前页 · ${MODE_LABEL[mode]}` : MODE_LABEL[mode]}</span>}
      </div>
      {canOutline && (
        <div class="ol-meta">
          {result?.ok ? (
            <span class="ol-summary" title={result.summary}>
              {result.summary}{result.truncated ? '（已截断）' : ''}
            </span>
          ) : <span class="ol-summary muted">{pending ? '正在解析…' : ''}</span>}
          {pending && <span class="ol-busy"><span class="spinner sm" /></span>}
        </div>
      )}
      <div class="ol-scroll" ref={listRef} role="tree" aria-label="文档大纲">
        {emptyMsg && (
          <div class="tree-empty">
            {emptyMsg}
            {emptySub && <><br /><span class="muted">{emptySub}</span></>}
          </div>
        )}
        {doc && textDoc && canOutline && !result && pending && (
          <div class="tree-empty"><span class="spinner sm" /> 正在解析大纲…</div>
        )}
        {result && !result.ok && (
          <div class="ol-error" role="alert">
            <Icon name="warn" size={16} />
            <div>
              <div class="ol-error-title">无法解析大纲</div>
              <div class="ol-error-msg">{result.error || '未知错误'}</div>
            </div>
          </div>
        )}
        {result?.ok && result.error && (
          <div class="ol-warn" role="status" title={result.error}>
            <Icon name="warn" size={13} />
            <span>解析警告：{result.error}</span>
          </div>
        )}
        {result?.ok && result.items.length === 0 && (
          <div class="tree-empty">
            {result.mode === 'markdown' ? '没有标题' : result.mode === 'json' || result.mode === 'yaml' ? '空文档' : result.mode === 'log' ? '未识别到日志级别或时间戳' : '未识别到符号'}
            <br /><span class="muted">{MODE_PLACEHOLDER[(result.mode === 'plain' ? 'log' : result.mode) as Exclude<OutlineMode, 'plain'>]}</span>
          </div>
        )}
        {result?.ok && visible.rows.map(({ item: it, depth }) => {
          const hasKids = !!(it.children && it.children.length);
          const isCollapsed = collapsed.has(it.id);
          const badge = kindBadge(it.kind);
          const title = `第 ${it.line} 行${it.detail ? ' · ' + it.detail : ''}`;
          return (
            <div key={it.id} class={`ol-row k-${it.kind}${hasKids ? ' container' : ''}`}
              style={{ paddingLeft: `${8 + depth * 14}px` }}
              role="treeitem" aria-expanded={hasKids ? !isCollapsed : undefined}
              tabIndex={0} title={title}
              onClick={() => jump(it)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); jump(it); }
                else if (hasKids && e.key === 'ArrowRight' && isCollapsed) { e.preventDefault(); toggle(it.id); }
                else if (hasKids && e.key === 'ArrowLeft' && !isCollapsed) { e.preventDefault(); toggle(it.id); }
              }}>
              {hasKids ? (
                <button class="ol-tw" title={isCollapsed ? '展开' : '折叠'} tabIndex={-1}
                  onClick={(e) => { e.stopPropagation(); toggle(it.id); }}>
                  <Icon name={isCollapsed ? 'chevronR' : 'chevronD'} size={11} />
                </button>
              ) : <span class="ol-tw-sp" />}
              <span class={`ol-kind kb-${it.kind}`}>{badge}</span>
              <span class="ol-label">{it.label}</span>
              {!hasKids && it.detail && <span class="ol-detail">{it.detail}</span>}
              {hasKids && it.count !== undefined && <span class="ol-count">{it.count}</span>}
              <span class="ol-line">{it.line}</span>
            </div>
          );
        })}
        {result?.ok && visible.cut && (
          <div class="ol-more muted">条目较多，仅显示前 {MAX_ROWS} 行</div>
        )}
      </div>
      <div class="sr-foot">{canOutline ? '点击条目跳到对应源码行 · Ctrl+Shift+U 打开大纲' : '支持 Markdown / JSON / YAML / 日志 / 代码 · Ctrl+Shift+U'}</div>
    </>
  );
}
