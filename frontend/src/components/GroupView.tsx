import { useEffect, useRef, useState } from 'preact/hooks';
import type { AppApi } from '../state';
import type { GroupState } from '../model/groups';
import type { DocModel, GiantSearchHit } from '../model/doc';
import { canPreviewDocument } from '../model/doc';
import type { TabSession } from '../types';
import type { ThemeDefinition } from '../themes';
import type { EditorController } from '../editor/controller';
import { createDiffView, type DiffController } from '../editor/diff';
import { Icon } from '../icons';
import { TabsBar } from './TabsBar';
import { Breadcrumb } from './Breadcrumb';
import { FindWidget } from './FindWidget';
import { LogToolbar } from './LogToolbar';
import { encodingLabel } from './StatusBar';
import { fmtBytes } from '../util';
import { makeScrollSync } from '../previewBus';
import { StructuredPreview } from './StructuredPreview';
import { openTabDrag } from './tabDrag';

const loadPreviews = () => import('./previews');

function LazyPreview({ name, props }: { name: string; props: Record<string, any> }) {
  const [Comp, setComp] = useState<any>(null);
  useEffect(() => {
    let alive = true;
    loadPreviews().then((m) => { if (alive) setComp(() => (m as any)[name]); }).catch(() => {});
    return () => { alive = false; };
  }, [name]);
  return Comp ? <Comp {...props} /> : <div class="preview-loading"><span class="spinner sm" /> 正在加载预览…</div>;
}

/* ---------------- CodeMirror editor host ---------------- */
function EditorHost({ app, doc, group, previewOn, scrollSync }: { app: AppApi; doc: DocModel; group: GroupState; previewOn: boolean; scrollSync: ReturnType<typeof makeScrollSync> }) {
  const hostRef = useRef<HTMLDivElement>(null);
  const [mountErr, setMountErr] = useState<string | null>(null);
  const [away, setAway] = useState(false);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    let ctrl: EditorController;
    try {
      ctrl = app.mountController(doc, host);
    } catch (e) {
      setMountErr(String((e as Error).message || e));
      return;
    }
    setMountErr(null);
    const parent = ctrl.view.dom.parentElement;
    if (parent !== host) {
      if (app.S.activeGroup === group.id || !parent) {
        host.appendChild(ctrl.view.dom);
        try { ctrl.view.requestMeasure(); } catch { /* ignore */ }
        window.dispatchEvent(new CustomEvent('fnpad-editor-owner', { detail: { key: doc.key } }));
        setAway(false);
      } else {
        setAway(true);
      }
    } else {
      setAway(false);
    }
    // consume pending cursor / scroll
    const pv = app.pendingView.current;
    if (pv && pv.key === doc.key) {
      app.pendingView.current = null;
      window.requestAnimationFrame(() => {
        try {
          if (pv.folded && pv.folded.length) ctrl.restoreFolded(pv.folded);
          if (pv.line) ctrl.setCursor(pv.line, pv.ch ?? 1);
          if (pv.selLen && pv.selLen > 0) {
            const cur = ctrl.getCursor();
            ctrl.gotoOffset(ctrl.view.state.selection.main.from, ctrl.view.state.selection.main.from + pv.selLen);
            void cur;
          } else if (pv.scrollTop !== undefined && !pv.line) {
            ctrl.setScrollTop(pv.scrollTop);
          }
        } catch { /* ignore */ }
      });
    }
    // preview scroll sync: editor -> preview
    const onScroll = () => {
      const dom = ctrl.view.scrollDOM;
      const max = dom.scrollHeight - dom.clientHeight;
      if (max > 0) scrollSync.fromEditor(Math.max(0, Math.min(1, dom.scrollTop / max)));
    };
    ctrl.view.scrollDOM.addEventListener('scroll', onScroll, { passive: true });
    const unsub = scrollSync.subscribe((source, ratio) => {
      if (source !== 'preview') return;
      const dom = ctrl.view.scrollDOM;
      const max = dom.scrollHeight - dom.clientHeight;
      if (max > 0) dom.scrollTop = ratio * max;
    });
    return () => {
      ctrl.view.scrollDOM.removeEventListener('scroll', onScroll);
      unsub();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [doc.key, group.id]);

  // if the same doc is shown in several groups, the active group owns the editor DOM
  useEffect(() => {
    if (app.S.activeGroup !== group.id) return;
    const ctrl = app.getController(doc.key);
    const host = hostRef.current;
    if (ctrl && !ctrl.destroyed && host && ctrl.view.dom.parentElement !== host) {
      host.appendChild(ctrl.view.dom);
      try { ctrl.view.requestMeasure(); } catch { /* ignore */ }
      window.dispatchEvent(new CustomEvent('fnpad-editor-owner', { detail: { key: doc.key } }));
    }
    setAway(false);
  }, [app.S.activeGroup, doc.key, group.id]);

  // another group may take over the shared editor DOM
  useEffect(() => {
    const onOwner = (ev: Event) => {
      if ((ev as CustomEvent).detail?.key !== doc.key) return;
      const host = hostRef.current;
      const ctrl = app.getController(doc.key);
      setAway(!!ctrl && !!host && ctrl.view.dom.parentElement !== host);
    };
    window.addEventListener('fnpad-editor-owner', onOwner);
    return () => window.removeEventListener('fnpad-editor-owner', onOwner);
  }, [doc.key]);

  // focus syncing
  useEffect(() => {
    if (app.S.activeGroup !== group.id) return;
    const ctrl = app.getController(doc.key);
    if (!ctrl || ctrl.destroyed) return;
    const ae = document.activeElement as HTMLElement | null;
    if (ae && ae !== document.body && (ae.closest('.modal-backdrop, .picker-pop, .palette, .ctxmenu, input, textarea, select'))) return;
    if (ae && ae.closest('.cm-editor') && ae.closest('.cm-editor') !== ctrl.view.dom) return;
    ctrl.focus();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [app.S.focusTick]);

  if (mountErr) return <div class="editor-error"><Icon name="error" size={16} /> 编辑器加载失败：{mountErr}</div>;
  return (
    <>
      <div ref={hostRef} class={`editor-host${previewOn ? ' has-preview' : ''}${away ? ' is-away' : ''}`} data-doc-key={doc.key} />
      {away && (
        <div class="editor-away" onClick={() => app.focusGroup(group.id)}>
          <Icon name="splitRight" size={26} />
          <div class="editor-away-title">此文件正在另一个编辑器组中打开</div>
          <button class="vf-btn" onClick={(e) => { e.stopPropagation(); app.focusGroup(group.id); }}>在此组中编辑</button>
        </div>
      )}
      {doc.tailMode && (
        <div class="editor-banner tail">
          <span class="tail-dot" /> 正在实时跟随日志末尾
          <button class="banner-btn" onClick={() => { app.stopTailFollow(doc); app.force(); }}>停止跟随</button>
        </div>
      )}
    </>
  );
}

/* ---------------- Giant file paged viewer (read-only) ---------------- */
function HitText({ h }: { h: GiantSearchHit }) {
  const chars = Array.from(h.lineText || '');
  const c0 = Math.max(0, Math.min(chars.length, h.column));
  const c1 = Math.max(c0, Math.min(chars.length, h.endColumn));
  if (c0 >= chars.length) {
    return <span class="giant-hit-text">{h.lineText}<mark>{h.matchText}</mark></span>;
  }
  const before = chars.slice(0, c0).join('');
  const mid = chars.slice(c0, c1).join('');
  const after = chars.slice(c1).join('');
  return <span class="giant-hit-text">{before}<mark>{mid || h.matchText}</mark>{after}</span>;
}

function GiantHitList({ app, doc }: { app: AppApi; doc: DocModel }) {
  const hits = doc.giant?.search?.hits || [];
  const activeLine = doc.giant?.activeHitLine ?? null;
  const activeIdx = activeLine !== null ? app.giantHitIndex(doc) : -1;
  const listRef = useRef<HTMLDivElement>(null);
  const [scrollTop, setScrollTop] = useState(0);
  const [height, setHeight] = useState(280);
  const ROW = 24;
  useEffect(() => {
    const el = listRef.current; if (!el) return;
    const measure = () => setHeight(Math.max(40, el.clientHeight));
    measure();
    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(measure);
      ro.observe(el);
      return () => ro.disconnect();
    }
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, []);
  useEffect(() => {
    const el = listRef.current; if (!el || activeIdx < 0) return;
    const top = activeIdx * ROW;
    const bottom = top + ROW;
    if (top < el.scrollTop) el.scrollTop = top;
    else if (bottom > el.scrollTop + el.clientHeight) el.scrollTop = bottom - el.clientHeight;
  }, [activeIdx, activeLine, hits.length]);
  const start = Math.max(0, Math.floor(scrollTop / ROW) - 8);
  const end = Math.min(hits.length, Math.ceil((scrollTop + height) / ROW) + 8);
  const visible: { i: number; h: GiantSearchHit }[] = [];
  for (let i = start; i < end; i++) visible.push({ i, h: hits[i] });
  return (
    <div class="giant-results-list" ref={listRef} role="listbox" aria-label="搜索命中结果"
      onScroll={(e) => setScrollTop((e.currentTarget as HTMLElement).scrollTop)}>
      <div class="giant-results-spacer" style={{ height: `${hits.length * ROW}px` }}>
        {visible.map(({ i, h }) => (
          <button key={i} class={`giant-hit${i === activeIdx ? ' on' : ''}`} style={{ top: `${i * ROW}px`, height: `${ROW}px` }}
            role="option" aria-selected={i === activeIdx} title={`第 ${h.line} 行，第 ${h.column + 1} 列`}
            onClick={() => app.giantGotoHit(doc, i)}>
            <span class="giant-hit-ln">{h.line}</span>
            <HitText h={h} />
          </button>
        ))}
      </div>
    </div>
  );
}

function GiantSearchPanel({ app, doc }: { app: AppApi; doc: DocModel }) {
  const gs = doc.giant!;
  const st = gs.search;
  const running = !!st?.running;
  const hits = st?.hits || [];
  const pct = st && st.size > 0 ? Math.min(100, Math.round((st.scanned / st.size) * 100)) : 0;
  return (
    <aside class="giant-results" aria-label="全文搜索结果">
      <div class="giant-results-head">
        <span class="giant-results-title"><Icon name="search" size={13} /> 全文搜索</span>
        <span class="giant-results-count">
          {running
            ? `搜索中… ${pct}%（${hits.length}${st?.truncated ? '+' : ''}）`
            : st?.error
              ? ''
              : st
                ? st.stopped
                  ? `已停止，已列出 ${hits.length} 处匹配`
                  : `${st.total} 处匹配${st.truncated ? '（已达上限）' : ''}${st.elapsedMs !== undefined ? ` · ${st.elapsedMs} ms` : ''}`
                : ''}
        </span>
        {running && <button class="ibtn" title="停止搜索" onClick={() => app.giantStopSearch(doc)}><Icon name="stop" size={13} /></button>}
        <button class="ibtn" title="关闭搜索 (Esc)" onClick={() => app.closeFind()}><Icon name="close" size={13} /></button>
      </div>
      {running && <div class="giant-results-progress"><span style={{ width: `${pct}%` }} /></div>}
      {st?.error && <div class="giant-results-msg err" role="alert">{st.error}</div>}
      {!st?.error && running && hits.length === 0 && <div class="giant-results-msg">正在流式扫描整个文件，命中会陆续显示…</div>}
      {!st?.error && !running && st && hits.length === 0 && !st.running && <div class="giant-results-msg">{st.stopped ? '搜索已停止，可点击“重新搜索整个文件”再次执行' : '未找到匹配内容'}</div>}
      {!st && !running && <div class="giant-results-msg">在查找框输入关键词，按 Enter 或稍候即可搜索整个文件</div>}
      {st && hits.length > 0 && <GiantHitList app={app} doc={doc} />}
      {st?.truncated && hits.length > 0 && <div class="giant-results-foot">匹配过多，仅列出前 {hits.length} 处；点击结果可跳转到对应分页。</div>}
      <div class="giant-results-foot">只读分页 · 搜索覆盖整个文件，不提供替换</div>
    </aside>
  );
}

function GiantBar({ app, doc, group }: { app: AppApi; doc: DocModel; group: GroupState }) {
  const gs = doc.giant!;
  const [jump, setJump] = useState('');
  useEffect(() => { setJump(''); }, [doc.key]);
  const totalLines = gs.totalLines || 0;
  const first = fmtBytes(gs.offset);
  const last = fmtBytes(gs.end);
  const total = fmtBytes(doc.totalBytes || doc.size);
  const doJump = () => {
    const n = parseInt(jump.trim(), 10);
    if (!Number.isFinite(n) || n <= 0) return;
    app.giantGotoLine(doc, n);
    setJump('');
  };
  return (
    <div class="giant-head">
      <div class="giant-banner">
        <Icon name="info" size={13} />
        <span>超出可编辑上限（{total}），只读浏览</span>
        {(gs.partialStart || gs.truncatedLine) && (
          <span class="giant-banner-note" title={gs.truncatedLine ? '本页末尾存在超长单行，显示到页上限处已截断' : '上一行超过 256 KB，本页从行中间开始显示'}>
            {gs.truncatedLine ? '页尾超长行已截断' : '页首从长行中间开始'}
          </span>
        )}
        <div class="sp" />
        <button class="banner-btn" onClick={() => doc.path && app.downloadPath(doc.path)}><Icon name="download" size={12} /> 下载到本地</button>
      </div>
      <div class="giant-bar" role="toolbar" aria-label="分页浏览工具栏">
        <button class="vf-btn sm" title="第一页" disabled={gs.loading || gs.offset <= 0} onClick={() => app.giantFirstPage(doc)}>首页</button>
        <button class="vf-btn sm" title="上一页" disabled={gs.loading || gs.offset <= 0} onClick={() => app.giantPrevPage(doc)}>上一页</button>
        <button class="vf-btn sm" title="下一页" disabled={gs.loading || gs.eof} onClick={() => app.giantNextPage(doc)}>下一页</button>
        <button class="vf-btn sm" title="最后一页" disabled={gs.loading || gs.eof} onClick={() => app.giantLastPage(doc)}>末页</button>
        <form class="giant-jump" onSubmit={(e) => { e.preventDefault(); doJump(); }}>
          <input class="giant-jump-input" type="text" inputmode="numeric" spellcheck={false}
            placeholder={totalLines ? `行号 1–${totalLines}` : '跳转到行'}
            value={jump} onInput={(e) => setJump((e.currentTarget as HTMLInputElement).value)} aria-label="跳转到行" />
          <button class="vf-btn sm" type="submit" disabled={!jump.trim()}>跳转</button>
        </form>
        <span class="giant-range" title={`第 ${gs.firstLine}–${gs.lastLine} 行 / 共 ${totalLines} 行 · 字节 ${gs.offset}–${gs.end} / ${doc.totalBytes || doc.size}`}>
          第 {gs.firstLine.toLocaleString()}–{gs.lastLine.toLocaleString()} 行 / 共 {totalLines.toLocaleString()} 行
        </span>
        <span class="giant-bytes" title="当前分页字节范围 / 文件总大小">{first}–{last} / {total}</span>
        <div class="sp" />
        <button class={`ibtn${gs.searchOpen ? ' on' : ''}`} title="全文搜索 (Ctrl+F)" onClick={() => { if (gs.searchOpen) app.closeFind(); else app.openFind(false); }}><Icon name="search" size={14} /></button>
        <button class="giant-chip" title="切换编码并重新读取当前分页" onClick={() => app.openPicker('encoding', group.id, group.activeTab)}>
          {encodingLabel(doc.encoding, doc.encodingName)}{doc.bom ? ' BOM' : ''}{doc.encodingManual ? ' •' : ''}
        </button>
        <button class="ibtn" title="从磁盘重新读取当前分页" disabled={gs.loading} onClick={() => app.giantReload(doc)}><Icon name="refresh" size={14} /></button>
      </div>
    </div>
  );
}

/* ---------------- Markdown preview pane ---------------- */
function MarkdownPane({ doc, text, scrollSync, width, onWidth, onClose, isMd, structured, theme, math, mermaid, editable, onEditText }: { doc: DocModel; text: string; scrollSync: ReturnType<typeof makeScrollSync>; width: number; onWidth: (w: number) => void; onClose: () => void; isMd: boolean; structured: 'json' | 'yaml' | null; theme: ThemeDefinition; math: boolean; mermaid: boolean; editable: boolean; onEditText: (next: string) => boolean }) {
  const wrapRef = useRef<HTMLDivElement>(null);
  return (
    <section class="vf-preview" ref={wrapRef} style={{ width: width < 1 ? `${Math.round(width * 100)}%` : `${width}px` }}>
      {isMd
        ? <LazyPreview name="MarkdownPreview" props={{ doc, initialText: text, scrollSync, theme, math, mermaid, editable, onEditText, onClose }} />
        : structured
          ? <StructuredPreview doc={doc} text={text} kind={structured} onClose={onClose} onJumpLine={(line) => {
            const ev = new CustomEvent('fnpad-goto-line', { detail: { key: doc.key, line } });
            window.dispatchEvent(ev);
          }} />
          : <LazyPreview name="CsvPreview" props={{ doc, text, editable, onChange: onEditText, onClose, onJumpLine: (line: number) => {
            const ev = new CustomEvent('fnpad-goto-line', { detail: { key: doc.key, line } });
            window.dispatchEvent(ev);
          } }} />}
      <div class="preview-sash" title="拖动调整预览宽度（双击复位）"
        onPointerDown={(e) => {
          e.preventDefault();
          const el = e.currentTarget as HTMLElement;
          el.setPointerCapture(e.pointerId);
          const host = (el.parentElement?.parentElement as HTMLElement) || el.parentElement!;
          const total = host.clientWidth || 1;
          const startX = e.clientX; const startW = wrapRef.current?.getBoundingClientRect().width || total * 0.4;
          const move = (ev: PointerEvent) => {
            const w = Math.max(240, Math.min(total - 240, startW - (ev.clientX - startX)));
            onWidth(Math.max(0.25, Math.min(0.75, w / total)));
          };
          const up = () => { el.removeEventListener('pointermove', move); el.removeEventListener('pointerup', up); };
          el.addEventListener('pointermove', move); el.addEventListener('pointerup', up);
        }}
        onDblClick={() => onWidth(0.4)} />
    </section>
  );
}

/* ---------------- Diff tab pane ---------------- */
function DiffPane({ app, tab, hostKey }: { app: AppApi; tab: TabSession; hostKey: string }) {
  const hostRef = useRef<HTMLDivElement>(null);
  const ctrlRef = useRef<DiffController | null>(null);
  const [stats, setStats] = useState<{ added: number; removed: number }>({ added: 0, removed: 0 });
  const [mode, setMode] = useState<'split' | 'unified'>(tab.diff && (tab.diff as any).mode === 'unified' ? 'unified' : 'split');
  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    let disposed = false;
    const spec = tab.diff || {};
    const left = (spec as any).left ?? (spec as any).leftText ?? '';
    const right = (spec as any).right ?? (spec as any).rightText ?? '';
    void createDiffView(host, {
      left: { title: '原版本', text: left }, right: { title: '新版本', text: right }, mode, collapseUnchanged: false,
      theme: app.S.theme, settings: app.S.settings, readOnly: true,
      onStats: (s) => { if (!disposed) setStats(s); },
    }).then((c) => {
      if (disposed) { c.destroy(); return; }
      ctrlRef.current = c;
      app.diffHosts.set(hostKey, { cleanup: () => c.destroy() });
    }).catch((e) => { if (!disposed) host.innerHTML = `<div class="editor-error">对比视图加载失败：${String(e)}</div>`; });
    return () => { disposed = true; try { ctrlRef.current?.destroy(); } catch { /* ignore */ } ctrlRef.current = null; app.diffHosts.delete(hostKey); };
  }, [hostKey, mode]);
  return (
    <div class="diff-pane">
      <div class="diff-toolbar">
        <span class="diff-title"><Icon name="diff" size={14} /> {tab.diff?.title || '差异对比'}</span>
        <span class="diff-stat add">+{stats.added}</span>
        <span class="diff-stat del">−{stats.removed}</span>
        <div class="sp" />
        <div class="segmented sm">
          <button class={mode === 'split' ? 'on' : ''} onClick={() => setMode('split')}>并排</button>
          <button class={mode === 'unified' ? 'on' : ''} onClick={() => setMode('unified')}>内联</button>
        </div>
        <button class="ibtn" title="上一个差异块" onClick={() => ctrlRef.current?.prevChunk()}><Icon name="arrowUp" size={14} /></button>
        <button class="ibtn" title="下一个差异块" onClick={() => ctrlRef.current?.nextChunk()}><Icon name="arrowDown" size={14} /></button>
      </div>
      <div ref={hostRef} class="diff-host" />
    </div>
  );
}

/* ---------------- Image / binary / CSV / empty panes ---------------- */
function ImagePane({ app, doc }: { app: AppApi; doc: DocModel }) {
  const [info, setInfo] = useState<{ width: number; height: number } | null>(null);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (app.S.activeGroup !== app.S.activeGroup) return;
      if (e.key === 'F5') { e.preventDefault(); app.reloadTabFromDisk(app.S.activeGroup, app.activeGroup().activeTab, true); }
      if (e.key === '0' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  useEffect(() => { app.S.imageInfo = info; void doc; }, [info]);
  return <LazyPreview name="ImageViewer" props={{ doc, onInfo: setInfo }} />;
}

/* ---------------- Editor group ---------------- */
export function GroupView({ app, group }: { app: AppApi; group: GroupState }) {
  const S = app.S;
  const g = group;
  const isActive = S.activeGroup === g.id;
  const tab = g.tabs[g.activeTab];
  const doc = tab && !tab.diff ? S.docs.get(app.docKeyOfTab(tab)) : undefined;
  const scrollSyncRef = useRef(makeScrollSync());
  const [dropZone, setDropZone] = useState<string | null>(null);
  const contentRef = useRef<HTMLDivElement>(null);

  const lang = doc ? app.langForDoc(doc, (doc.text.split('\n', 1)[0] || '')) : null;
  const isMd = !!doc && lang?.id === 'markdown' && !doc.binary && !doc.image;
  const structuredKind: 'json' | 'yaml' | null = !!doc && !doc.binary && !doc.image && lang?.format === 'json' ? 'json' : !!doc && !doc.binary && !doc.image && lang?.format === 'yaml' ? 'yaml' : null;
  const isLogDoc = !!doc && !doc.binary && !doc.image && !doc.missing && doc.largeMode !== 'giant' && (lang?.id === 'log' || doc.name.toLowerCase().endsWith('.log'));
  const canPreview = canPreviewDocument(doc, lang);
  const previewOn = !!doc && g.preview.enabled && canPreview;
  const narrowMode: 'edit' | 'preview' = (S as any).narrowMode === 'preview' ? 'preview' : 'edit';
  const showPreview = previewOn && ((S.narrow && narrowMode === 'preview') || !S.narrow);
  const showEditor = !(previewOn && S.narrow && narrowMode === 'preview');

  // push editor text to markdown preview
  useEffect(() => {
    if (!doc || !previewOn) return;
    const ctrl = app.getController(doc.key);
    const text = ctrl && !ctrl.destroyed ? ctrl.getText() : doc.text;
    const target = window as any;
    const h = target['__mdPreview_' + doc.key];
    if (typeof h === 'function') h(new CustomEvent('md-update', { detail: text }));
  }, [doc?.text, doc?.key, previewOn]);

  // jump to line events from CSV preview
  useEffect(() => {
    const onGoto = (e: Event) => {
      const det = (e as CustomEvent).detail;
      if (!det || !doc || det.key !== doc.key) return;
      const ctrl = app.getController(doc.key);
      if (ctrl && !ctrl.destroyed) { ctrl.setCursor(det.line, 1); }
      if (S.narrow && (S as any).narrowMode === 'preview') { (S as any).narrowMode = 'edit'; app.force(); }
      if (ctrl && !ctrl.destroyed) ctrl.focus();
    };
    window.addEventListener('fnpad-goto-line', onGoto as EventListener);
    return () => window.removeEventListener('fnpad-goto-line', onGoto as EventListener);
  }, [doc?.key]);

  // ---- tab drag: drop zones for splitting / moving between groups ----
  const isTabDrag = (e: DragEvent) => !!openTabDrag.value && !!e.dataTransfer?.types?.includes('application/x-fnpad-tab');
  const zoneOf = (e: DragEvent): 'left' | 'right' | 'top' | 'bottom' | 'center' => {
    const el = contentRef.current; if (!el) return 'center';
    const r = el.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width; const y = (e.clientY - r.top) / r.height;
    const edge = 0.22;
    if (x < edge) return 'left';
    if (x > 1 - edge) return 'right';
    if (y < edge && y < x && y < 1 - x) return 'top';
    if (y > 1 - edge && 1 - y < x && 1 - y < 1 - x) return 'bottom';
    return 'center';
  };
  const onContentDragOver = (e: DragEvent) => {
    if (!isTabDrag(e)) return;
    e.preventDefault();
    e.dataTransfer!.dropEffect = 'move';
    const z = zoneOf(e);
    if (dropZone !== z) setDropZone(z);
  };
  const onContentDragLeave = (e: DragEvent) => {
    if (!contentRef.current?.contains(e.relatedTarget as Node)) setDropZone(null);
  };
  const onContentDrop = (e: DragEvent) => {
    if (!isTabDrag(e)) { setDropZone(null); return; }
    e.preventDefault();
    const z = dropZone || 'center';
    setDropZone(null);
    const drag = openTabDrag.value; openTabDrag.value = null;
    if (!drag) return;
    const src = app.groupById(drag.groupId);
    const srcTab = src?.tabs[drag.index];
    if (!src || !srcTab) return;
    if (z === 'center') {
      if (drag.groupId === g.id) return;
      app.moveTab(drag.groupId, drag.index, g.id, g.tabs.length);
      return;
    }
    // drag to edge: drop into existing adjacent group or create a new split
    const dir: 'row' | 'column' = z === 'left' || z === 'right' ? 'row' : 'column';
    const before = z === 'left' || z === 'top';
    app.moveTabToNewGroup(drag.groupId, drag.index, dir, before);
  };

  const renderContent = () => {
    if (!tab) {
      return (
        <div class="empty-editor">
          <img class="empty-logo" src="./app-icon.svg" alt="" onError={(e) => { (e.currentTarget as HTMLImageElement).style.display = 'none'; }} />
          <div class="empty-title">肥牛文本</div>
          <div class="empty-hints">
            <button class="empty-link" onClick={() => app.newUntitled(g.id)}><kbd>Ctrl</kbd>+<kbd>N</kbd> 新建文本文件</button>
            <button class="empty-link" onClick={() => app.openPalette('files')}><kbd>Ctrl</kbd>+<kbd>P</kbd> 快速打开文件</button>
            <button class="empty-link" onClick={() => app.openPalette('commands')}><kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>P</kbd> 命令面板</button>
            <button class="empty-link" onClick={() => app.toggleSidebar()}><kbd>Ctrl</kbd>+<kbd>B</kbd> 切换侧栏</button>
          </div>
        </div>
      );
    }
    if (tab.diff) {
      return <DiffPane app={app} tab={tab} hostKey={`diff:${g.id}:${g.activeTab}:${tab.path}`} />;
    }
    if (!doc) return <div class="empty-editor"><div class="empty-title">正在加载…</div></div>;
    if (doc.loading && !doc.loadedOnce) {
      return <div class="empty-editor"><div class="spinner" /><div class="empty-title">正在打开 {doc.name}…</div></div>;
    }
    if (doc.missing) {
      return (
        <div class="empty-editor error-state">
          <Icon name="warn" size={36} />
          <div class="empty-title">文件不存在或已被删除</div>
          <div class="empty-detail">{doc.path}</div>
          <div class="empty-actions">
            <button class="vf-btn" onClick={() => app.closeTab(g.id, g.activeTab)}>关闭标签页</button>
            <button class="vf-btn primary" onClick={() => void app.reloadTabFromDisk(g.id, g.activeTab, true)}>重试</button>
          </div>
        </div>
      );
    }
    if (doc.binary) {
      return doc.image ? <ImagePane app={app} doc={doc} /> : doc.pdf ? <LazyPreview name="PdfViewer" props={{ doc }} /> : <LazyPreview name="BinaryViewer" props={{ doc }} />;
    }
    const editorEl = showEditor ? (
      <>
        <div class="editor-area">
          {doc.largeMode === 'giant' && doc.giant && <GiantBar app={app} doc={doc} group={g} />}
          {isLogDoc && !doc.logBarHidden && <LogToolbar key={doc.key} app={app} doc={doc} />}
          {doc.giant && doc.giant.error && (
            <div class="giant-error" role="alert">
              <Icon name="warn" size={16} />
              <span>读取分页失败：{doc.giant.error}</span>
              <button class="vf-btn sm" onClick={() => app.giantReload(doc)}>重试</button>
            </div>
          )}
          <div class={`giant-stage${isActive && S.findUi.open ? ' with-results' : ''}`}>
            <div class="giant-editor">
              <EditorHost key={doc.key} app={app} doc={doc} group={g} previewOn={previewOn && !S.narrow} scrollSync={scrollSyncRef.current} />
              {isActive && S.findUi.open && doc.largeMode === 'giant' && <FindWidget app={app} />}
              {doc.largeMode === 'giant' && doc.giant?.loading && (
                <div class="giant-loading" role="status"><span class="spinner sm" /> 正在读取分页…</div>
              )}
            </div>
            {isActive && S.findUi.open && doc.largeMode === 'giant' && doc.giant?.searchOpen && <GiantSearchPanel app={app} doc={doc} />}
          </div>
          {isActive && S.findUi.open && doc.largeMode !== 'giant' && <FindWidget app={app} />}
        </div>
        {(doc.readonly) && !doc.truncated && (
          <div class="editor-banner warn"><Icon name="info" size={13} /><span>当前文件为只读（无写入权限）</span></div>
        )}
      </>
    ) : null;
    const previewEl = showPreview ? (
      <MarkdownPane doc={doc} text={doc.text} scrollSync={scrollSyncRef.current} isMd={isMd} structured={structuredKind} theme={S.theme} math={S.settings.markdownMath !== false} mermaid={S.settings.markdownMermaid !== false} width={g.preview.width || S.previewWidth || 0.4}
        editable={!doc.readonly} onEditText={(next) => app.replaceDocText(doc, next)}
        onClose={() => app.closePreviewPane(g.id)}
        onWidth={(w) => { g.preview.width = w; app.scheduleSessionSave(); app.force(); }} />
    ) : null;
    return <div class={`group-content${previewOn ? ' has-preview' : ''}`}>{editorEl}{previewEl}</div>;
  };

  return (
    <div class={`group-view${isActive ? ' active' : ''}`} data-group={g.id} onMouseDownCapture={() => { if (!isActive) app.focusGroup(g.id); }}>
      <TabsBar app={app} group={g} />
      <Breadcrumb app={app} group={g} doc={doc || null} tab={tab} />
      <div ref={contentRef} class={`group-body${dropZone ? ' drop-' + dropZone : ''}`}
        onDragOver={onContentDragOver} onDragLeave={onContentDragLeave} onDrop={onContentDrop}>
        {renderContent()}
        {dropZone && dropZone !== 'center' && <div class="tab-drop-overlay" />}
      </div>
    </div>
  );
}
