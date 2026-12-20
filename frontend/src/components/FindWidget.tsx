import { useEffect, useRef, useState } from 'preact/hooks';
import type { AppApi } from '../state';
import { Icon } from '../icons';
import { on as busOn } from '../bus';
import { naturalCompare } from '../util';

export function FindWidget({ app }: { app: AppApi }) {
  const S = app.S;
  const ui = S.findUi;
  const doc = app.activeDoc();
  const giant = !!(doc?.giant && doc.largeMode === 'giant');
  const gs = giant ? doc!.giant! : null;
  const gSearch = gs?.search ?? null;
  const gRunning = !!gSearch?.running;
  const gStale = !!gSearch && !!gs && (gSearch.query !== gs.searchOpts.query || gSearch.caseSensitive !== gs.searchOpts.caseSensitive || gSearch.wholeWord !== gs.searchOpts.wholeWord || gSearch.regex !== gs.searchOpts.regex);
  const gTotal = gSearch && !gStale ? gSearch.total : 0;
  const gIndex = gSearch && !gStale && gSearch.hits.length ? app.giantHitIndex(doc!) : -1;
  const [dragPos, setDragPos] = useState<{ x: number; y: number } | null>(() => {
    try { const raw = sessionStorage.getItem('fnpad.findPos'); return raw ? JSON.parse(raw) : null; } catch { return null; }
  });
  const [histOpen, setHistOpen] = useState<'q' | 'r' | null>(null);
  const [selOnly, setSelOnly] = useState(false);
  const qRef = useRef<HTMLInputElement>(null);
  const rRef = useRef<HTMLInputElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const un = busOn('find-focus', (p: { replace?: boolean; selectAll?: boolean }) => {
      window.setTimeout(() => {
        const el = p?.replace ? rRef.current : qRef.current;
        if (el && S.findUi.open) {
          if (!p?.selectAll) el.focus();
          el.select();
          if (p?.selectAll && qRef.current) { qRef.current.focus(); qRef.current.select(); }
        }
      }, 10);
    });
    return un;
  }, []);

  // seed query when UI opens
  useEffect(() => {
    if (!ui.open) return;
    if (giant) return;
    const c = app.activeController()?.ctrl;
    if (c && ui.query !== c.findState.query) {
      app.changeFindParams({ query: ui.query }, 'select');
    } else if (ui.query) {
      // already set by openFind
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ui.open]);

  const onQ = (v: string) => {
    setHistOpen(null);
    app.changeFindParams({ query: v }, 'select');
  };
  const onR = (v: string) => {
    setHistOpen(null);
    app.changeFindParams({ replacement: v }, 'keep');
  };
  const toggle = (key: 'caseSensitive' | 'wholeWord' | 'regex') => {
    app.changeFindParams({ [key]: !ui[key] } as any, 'select');
  };
  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'Enter') {
      if (e.altKey && !e.ctrlKey) { e.preventDefault(); app.findSelectAll(); return; }
      e.preventDefault();
      if (e.shiftKey) app.findNext(-1); else app.findNext(1);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      setHistOpen(null);
      app.closeFind();
    } else if (e.key === 'F3') {
      e.preventDefault();
      app.findNext(e.shiftKey ? -1 : 1);
    }
  };
  const onRKey = (e: KeyboardEvent) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      if (e.ctrlKey && e.altKey) app.findReplaceAll();
      else if (e.ctrlKey) app.findReplaceAll();
      else app.findReplaceOne();
    } else if (e.key === 'Escape') { e.preventDefault(); app.closeFind(); }
  };

  const onDragStart = (e: PointerEvent) => {
    if ((e.target as HTMLElement).closest('button, input')) return;
    e.preventDefault();
    const el = wrapRef.current; if (!el) return;
    const r = el.getBoundingClientRect();
    const ox = e.clientX - r.left; const oy = e.clientY - r.top;
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    const move = (ev: PointerEvent) => {
      const nx = Math.max(4, Math.min(window.innerWidth - r.width - 4, ev.clientX - ox));
      const ny = Math.max(4, Math.min(window.innerHeight - r.height - 4, ev.clientY - oy));
      setDragPos({ x: nx - r.left + r.left, y: ny });
    };
    const up = () => {
      (e.currentTarget as HTMLElement).removeEventListener('pointermove', move);
      (e.currentTarget as HTMLElement).removeEventListener('pointerup', up);
    };
    (e.currentTarget as HTMLElement).addEventListener('pointermove', move);
    (e.currentTarget as HTMLElement).addEventListener('pointerup', up);
  };
  useEffect(() => { if (dragPos) try { sessionStorage.setItem('fnpad.findPos', JSON.stringify(dragPos)); } catch { /* ignore */ } }, [dragPos]);

  /** Count "in selection" matches locally on demand */
  const countInSelection = () => {
    const c = app.activeController()?.ctrl; if (!c) return;
    try {
      const sel = c.view.state.selection.main;
      if (sel.empty) return;
      const text = c.view.state.sliceDoc(sel.from, sel.to);
      let q = ui.query; if (!q) return;
      let re: RegExp;
      try { re = new RegExp(ui.regex ? q : q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), ui.caseSensitive ? 'g' : 'gi'); } catch { return; }
      const m = text.match(re); setSelOnly(!!(m && m.length));
    } catch { /* ignore */ }
  };
  useEffect(() => { if (ui.open) countInSelection(); }, [ui.query, ui.caseSensitive, ui.regex, ui.wholeWord]);

  const hist = histOpen === 'q' ? (S.settings.searchHistory || []) : histOpen === 'r' ? (S.settings.replaceHistory || []) : [];
  const posStyle = dragPos ? { left: `${dragPos.x}px`, top: `${dragPos.y}px`, right: 'auto' } : undefined;
  const countText = giant
    ? ui.error || gSearch?.error ? '' : !ui.query ? '' : gRunning ? `${gTotal ? `${Math.max(0, gIndex) + 1} / ` : ''}${gTotal || '…'}` : gSearch?.stopped ? `${gTotal ? `${gIndex >= 0 ? gIndex + 1 : '?'} / ` : ''}${gTotal}（已停止）` : gTotal === 0 ? '无结果' : `${gIndex >= 0 ? gIndex + 1 : '?'} / ${gTotal}${gSearch?.truncated ? '+' : ''}`
    : ui.error ? '' : ui.query ? (ui.total === 0 ? '无结果' : `${ui.index >= 0 ? ui.index + 1 : '?'} / ${ui.total}${ui.truncated ? '+' : ''}`) : '';
  const noMatchInput = giant
    ? !!ui.query && !ui.error && !gSearch?.error && !gRunning && !gSearch?.stopped && !!gSearch && gTotal === 0
    : !!ui.query && !ui.error && ui.total === 0;
  const shownTotal = giant ? gTotal : ui.total;
  const shownError = giant ? (ui.error || gSearch?.error || null) : ui.error;
  const replaceMode = !giant && ui.replace;

  return (
    <div ref={wrapRef} class={`find-widget${replaceMode ? ' with-replace' : ''}`} style={posStyle} role="dialog" aria-label="查找和替换">
      <div class="find-row" onPointerDown={onDragStart as any}>
        <button class="find-expand" title={replaceMode ? '隐藏替换 (Ctrl+H)' : '显示替换 (Ctrl+H)'} onClick={() => app.changeFindParams({ replace: !replaceMode }, 'keep')}>
          <Icon name={replaceMode ? 'chevronD' : 'chevronR'} size={13} />
        </button>
        <div class={`find-field${shownError ? ' has-error' : ''}`}>
          <input ref={qRef} class="find-input" placeholder={selOnly ? '在选区中查找' : giant ? '查找（全文，只读分页）' : '查找'} spellcheck={false} value={ui.query} autocomplete="off"
            onInput={(e) => onQ((e.target as HTMLInputElement).value)} onKeyDown={(e) => onKey(e as KeyboardEvent)}
            onFocus={() => setHistOpen(null)} />
          <div class="find-opts">
            <button class={`sr-opt${ui.caseSensitive ? ' on' : ''}`} title="区分大小写 (Alt+C)" onClick={() => toggle('caseSensitive')}>Aa</button>
            <button class={`sr-opt${ui.wholeWord ? ' on' : ''}`} title="全字匹配 (Alt+W)" onClick={() => toggle('wholeWord')}>ab</button>
            <button class={`sr-opt${ui.regex ? ' on' : ''}`} title="使用正则表达式 (Alt+R)" onClick={() => toggle('regex')}>.*</button>
          </div>
        </div>
        <span class={`find-count${noMatchInput ? ' none' : ''}`} title={giant ? (gSearch?.truncated ? `仅列出前 ${gTotal} 个匹配` : '全文匹配数') : (ui.truncated ? `仅显示前 ${ui.total} 个匹配` : '')}>{countText}</span>
        <button class="ibtn" title="查找上一个 (Shift+Enter)" disabled={!shownTotal} onClick={() => app.findNext(-1)}><Icon name="arrowUp" size={14} /></button>
        <button class="ibtn" title="查找下一个 (Enter / F3)" disabled={!shownTotal} onClick={() => app.findNext(1)}><Icon name="arrowDown" size={14} /></button>
        {giant ? (
          gRunning
            ? <button class="ibtn" title="停止搜索" onClick={() => app.giantStopSearch(doc!)}><Icon name="stop" size={13} /></button>
            : <button class="ibtn" title="重新搜索整个文件" disabled={!ui.query} onClick={() => app.giantRunSearch(doc!)}><Icon name="refresh" size={14} /></button>
        ) : (
          <button class="ibtn" title="在选区中查找 (Alt+Enter)" onClick={() => { app.findSelectAll(); app.notify(`已选中 ${ui.total} 处匹配`, 'info', { timeout: 1400 }); }}><Icon name="list" size={14} /></button>
        )}
        <button class="ibtn" title="关闭 (Esc)" onClick={() => app.closeFind()}><Icon name="close" size={13} /></button>
      </div>
      {shownError && <div class="find-error" role="alert">{shownError}</div>}
      {giant && (
        <div class="find-note giant-find-note">
          只读分页（当前页）· 搜索覆盖整个文件{gRunning ? '，正在扫描…' : gSearch?.done && gSearch.elapsedMs !== undefined ? `，用时 ${gSearch.elapsedMs} ms` : ''} · 不提供替换
        </div>
      )}
      {giant && gSearch && gSearch.truncated && <div class="find-note">匹配过多，仅列出前 {gSearch.hits.length} 处，请缩小范围</div>}
      {replaceMode && (
        <div class="find-row second">
          <button class="find-expand" title="替换全部 (Ctrl+Alt+Enter)" disabled={!ui.total} onClick={() => app.findReplaceAll()}><Icon name="replace" size={13} /></button>
          <div class="find-field">
            <input ref={rRef} class="find-input" placeholder="替换" spellcheck={false} value={ui.replacement} autocomplete="off"
              onInput={(e) => onR((e.target as HTMLInputElement).value)} onKeyDown={(e) => onRKey(e as KeyboardEvent)} />
            <div class="find-opts">
              <button class={`sr-opt${ui.preserveCase ? ' on' : ''}`} title="保留大小写 (Alt+P)" onClick={() => app.changeFindParams({ preserveCase: !ui.preserveCase }, 'keep')}>AB</button>
            </div>
          </div>
          <button class="ibtn" title="替换 (Enter)" disabled={!ui.total} onClick={() => app.findReplaceOne()}><span class="find-rep-ic">↪</span></button>
          <button class="ibtn" title="替换全部 (Ctrl+Alt+Enter)" disabled={!ui.total} onClick={() => app.findReplaceAll()}><span class="find-rep-ic">⇉</span></button>
          <button class="ibtn" title="全部选中匹配项" disabled={!ui.total} onClick={() => app.findSelectAll()}><Icon name="check" size={14} /></button>
          <button class="ibtn" title="关闭 (Esc)" onClick={() => app.closeFind()}><Icon name="close" size={13} /></button>
        </div>
      )}
      {histOpen && hist.length > 0 && (
        <div class="find-hist">
          {hist.map((h, i) => (
            <button key={i} class="find-hist-item" onClick={() => { if (histOpen === 'q') onQ(h); else onR(h); setHistOpen(null); }}>{h || '(空)'}</button>
          ))}
        </div>
      )}
      {!giant && ui.truncated && <div class="find-note">匹配过多，仅高亮前 {ui.total} 处，请缩小范围</div>}
    </div>
  );
}

/** Datalist-free helper for natural sort used by quick pickers. */
export function sortPickerItems<T extends { name: string }>(items: T[]): T[] { return [...items].sort((a, b) => naturalCompare(a.name, b.name)); }
