import { useEffect, useRef, useState } from 'preact/hooks';
import type { AppApi } from '../state';
import { FileIcon, Icon } from '../icons';
import { basename, dirname, relativePath } from '../util';
import { on as busOn } from '../bus';
import { highlightLine } from '../editor/search';

export function SearchPanel({ app }: { app: AppApi }) {
  const S = app.S;
  const st = S.search;
  const qRef = useRef<HTMLInputElement>(null);
  const rRef = useRef<HTMLInputElement>(null);
  const incRef = useRef<HTMLInputElement>(null);
  const [historyIdx, setHistoryIdx] = useState(-1);
  const [showScope, setShowScope] = useState(!!(st.include || st.exclude));

  useEffect(() => {
    const un = busOn('search-focus', (p: { replace?: boolean; filter?: boolean }) => {
      window.setTimeout(() => {
        if (p?.filter) { setShowScope(true); incRef.current?.focus(); incRef.current?.select(); return; }
        const el = p?.replace ? rRef.current : qRef.current;
        el?.focus(); el?.select();
      }, 0);
    });
    return un;
  }, []);

  const rerun = (patch: Partial<typeof st>, delay = 180) => {
    Object.assign(S.search, patch);
    app.force();
    if (S.search.query.trim()) app.scheduleGlobalSearch(delay);
  };

  const toggleOpt = (key: 'caseSensitive' | 'wholeWord' | 'regex' | 'preserveCase') => {
    rerun({ [key]: !st[key] } as any, 10);
  };

  const onQueryInput = (v: string) => {
    S.search.query = v;
    setHistoryIdx(-1);
    app.force();
    app.scheduleGlobalSearch(160);
  };

  const onQueryKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      if (st.query.trim()) { app.addFindHistory(st.query); void app.runGlobalSearch({ confirm: true }); }
      if (!st.running && st.results.length) {
        const first = st.results[0]; if (first?.hits[0]) void app.openSearchHit(first, first.hits[0], { preview: true });
      }
    } else if (e.key === 'ArrowDown' && e.altKey === false && !st.query) {
      // history nav via ArrowUp/Down when input empty or unchanged
    } else if (e.key === 'ArrowUp') {
      const hs = S.settings.searchHistory || [];
      if (!hs.length) return;
      e.preventDefault();
      const ni = Math.min(hs.length - 1, historyIdx + 1);
      setHistoryIdx(ni);
      onQueryInput(hs[ni]);
    } else if (e.key === 'ArrowDown') {
      const hs = S.settings.searchHistory || [];
      if (!hs.length || historyIdx < 0) return;
      e.preventDefault();
      const ni = historyIdx - 1;
      setHistoryIdx(ni);
      onQueryInput(ni >= 0 ? hs[ni] : '');
    } else if (e.key === 'Escape') {
      e.preventDefault();
      app.openFind(false, false);
    }
  };

  const onReplaceKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'Enter') { e.preventDefault(); app.promptReplaceAll(); }
    else if (e.key === 'Escape') { e.preventDefault(); app.openFind(false, false); }
  };

  const openMode = st.mode === 'open';
  const rootLabel = S.treeRoot || S.root || '/';
  const hasFilter = !!(st.include.trim() || st.exclude.trim());
  const scopeOpen = showScope || st.showDetails;
  const rel = (p: string) => { const r = relativePath(p, rootLabel); return r || dirname(p); };
  const showResults = st.query.trim() && (st.running || st.done || st.results.length > 0);
  const maxMB = Math.round((S.settings.search.maxFileBytes || 0) / 1024 / 1024);

  return (
    <>
      <div class="vf-head">
        <span class="vf-title">搜索与替换</span>
        <div class="vf-head-acts">
          {!openMode && <button class={`ibtn${st.showDetails || showScope ? ' on' : ''}`} title="切换搜索详情（包含/排除）" onClick={() => { S.search.showDetails = !S.search.showDetails; app.force(); }}><Icon name="more" size={15} /></button>}
          <button class="ibtn" title="刷新" onClick={() => { if (st.query.trim()) void app.runGlobalSearch({ confirm: true }); }}><Icon name="refresh" size={15} /></button>
          <button class="ibtn side-collapse" title="收起侧栏 (Ctrl+B)" onClick={() => app.toggleSidebar()}><Icon name="sidebar" size={15} /></button>
        </div>
      </div>
      <div class="sr-body">
        <div class="sr-modes" role="tablist" title="搜索范围">
          <button class={openMode ? 'on' : ''} role="tab" aria-selected={openMode} title="只在已打开的文件标签页中搜索（默认，本地匹配，不扫描磁盘）" onClick={() => app.setSearchMode('open')}>已打开标签页</button>
          <button class={!openMode ? 'on' : ''} role="tab" aria-selected={!openMode} title="在当前资源管理器根目录下搜索，可设置包含/排除过滤" onClick={() => app.setSearchMode('root')}>根目录搜索</button>
        </div>
        <div class="sr-field">
          <span class="sr-ic"><Icon name="search" size={13} /></span>
          <input ref={qRef} class="sr-input" placeholder="搜索" aria-label="搜索" spellcheck={false} value={st.query}
            onInput={(e) => onQueryInput((e.target as HTMLInputElement).value)}
            onKeyDown={(e) => onQueryKeyDown(e as KeyboardEvent)} />
          {st.running && <button class="sr-opt" title="停止搜索" onClick={() => app.stopGlobalSearch()}><Icon name="stop" size={11} /></button>}
          <div class="sr-opts" title="区分大小写 / 全字匹配 / 使用正则表达式">
            <button class={`sr-opt${st.caseSensitive ? ' on' : ''}`} title="区分大小写 (Alt+C)" onClick={() => toggleOpt('caseSensitive')}>Aa</button>
            <button class={`sr-opt${st.wholeWord ? ' on' : ''}`} title="全字匹配 (Alt+W)" onClick={() => toggleOpt('wholeWord')}>ab</button>
            <button class={`sr-opt${st.regex ? ' on' : ''}`} title="使用正则表达式 (Alt+R)" onClick={() => toggleOpt('regex')}>.*</button>
          </div>
        </div>
        {st.showReplace && (
          <div class="sr-field">
            <span class="sr-ic"><Icon name="replace" size={13} /></span>
            <input ref={rRef} class="sr-input" placeholder="替换" aria-label="替换" spellcheck={false} value={st.replacement}
              onInput={(e) => { S.search.replacement = (e.target as HTMLInputElement).value; app.force(); }}
              onKeyDown={(e) => onReplaceKeyDown(e as KeyboardEvent)} />
            <div class="sr-opts">
              <button class={`sr-opt${st.preserveCase ? ' on' : ''}`} title="保留大小写 (Alt+P)" onClick={() => toggleOpt('preserveCase')}>AB</button>
            </div>
            <button class="sr-go" title={openMode ? '替换全部已打开文件（仅内存修改，不写盘）' : '替换全部（会先弹出确认）'} disabled={!st.results.length} onClick={() => app.promptReplaceAll()}>全部替换</button>
          </div>
        )}
        {openMode ? (
          <div class="sr-mode-hint"><Icon name="info" size={12} /><span>仅在已打开的文件标签页中搜索（含未保存修改），本地匹配，不扫描磁盘。</span></div>
        ) : (
          <>
            <div class="sr-scope">
              <span class="sr-scope-label">范围</span>
              <button class="sr-chip sr-chip-btn" title={`当前资源管理器根目录：${rootLabel}（点击在资源管理器中查看）`} onClick={() => { S.sidebarPanel = 'files'; app.force(); }}>{rootLabel === '/' ? '/' : basename(rootLabel) || rootLabel}</button>
              <button class="sr-chip sr-chip-add" title="包含 / 排除" onClick={() => { const v = !scopeOpen; setShowScope(v); S.search.showDetails = v; app.force(); }}>+ 包含/排除</button>
              {hasFilter && <span class="sr-chip sr-chip-filter" title={`包含：${st.include || '全部'}；排除：${st.exclude || '无'}`}>已设过滤</span>}
            </div>
            {!hasFilter && (
              <div class="sr-warn" role="alert">
                <Icon name="warn" size={13} />
                <div class="sr-warn-body">
                  <span>未设置包含/排除过滤，将在根目录「{rootLabel === '/' ? '/' : basename(rootLabel) || rootLabel}」下扫描所有文件{rootLabel === '/' ? '（即整个文件系统）' : ''}，可能非常耗时。请先设置过滤范围，或确认后再搜索。</span>
                  <div class="sr-warn-acts">
                    <button class="sr-go" onClick={() => { setShowScope(true); S.search.showDetails = true; app.force(); window.setTimeout(() => { incRef.current?.focus(); }, 0); }}>设置过滤</button>
                    <button class="sr-go sr-go-warn" disabled={!st.query.trim() || st.running} title={st.query.trim() ? '确认并扫描整个根目录' : '先输入搜索内容'} onClick={() => { app.addFindHistory(st.query); void app.runGlobalSearch({ confirm: true }); }}>仍然搜索</button>
                  </div>
                </div>
              </div>
            )}
            {scopeOpen && (
              <>
                <div class="sr-field sr-field-sm">
                  <span class="sr-scope-label" title="包含的文件（逗号分隔，支持 glob，如 *.md, src/**）">包含</span>
                  <input ref={incRef} class="sr-input" placeholder="例如 *.ts,*.md" spellcheck={false} value={st.include}
                    onInput={(e) => { S.search.include = (e.target as HTMLInputElement).value; app.force(); }}
                    onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); void app.runGlobalSearch({ confirm: true }); } }} />
                </div>
                <div class="sr-field sr-field-sm">
                  <span class="sr-scope-label" title="排除的文件/目录（逗号分隔，支持 glob）">排除</span>
                  <input class="sr-input" placeholder="例如 node_modules/**, *.log" spellcheck={false} value={st.exclude}
                    onInput={(e) => { S.search.exclude = (e.target as HTMLInputElement).value; app.force(); }}
                    onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); void app.runGlobalSearch({ confirm: true }); } }} />
                </div>
                <label class="sr-check" title="遵循 .gitignore 与内置排除（node_modules、@eaDir 等）">
                  <input type="checkbox" checked={st.useIgnoreFiles} onChange={(e) => { S.search.useIgnoreFiles = (e.target as HTMLInputElement).checked; app.force(); if (st.query.trim()) void app.runGlobalSearch({ confirm: true }); }} />
                  <span>遵循 .gitignore 与默认排除</span>
                </label>
              </>
            )}
          </>
        )}
        {st.error
          ? <div class="sr-error" role="alert"><Icon name="error" size={13} /><span>{st.error}</span></div>
          : showResults ? (
            <div class="sr-summary">
              <span class="sr-sum-line">
                {st.running ? '正在搜索… ' : ''}{st.filesWithMatches} 个文件中有 {st.totalMatches} 个结果{st.truncated ? '（结果过多，已截断）' : ''}
              </span>
              {openMode
                ? <span>已搜索 {st.filesScanned} 个已打开文件 · 本地匹配，不扫描磁盘</span>
                : <span>已扫描 {st.filesScanned} 个文件 · 根目录 {rootLabel} · 跳过二进制与大于 {maxMB} MB 的文件</span>}
            </div>
          ) : null}
        <div class="sr-results">
          {st.results.map((f) => {
            const collapsed = st.collapsedFiles.has(f.path);
            const isUntitled = !f.path.startsWith('/');
            return (
              <div class="sr-group" key={f.path}>
                <div class="sr-file" title={isUntitled ? f.name : f.path} onClick={() => {
                  if (collapsed) S.search.collapsedFiles.delete(f.path); else S.search.collapsedFiles.add(f.path);
                  app.force();
                }}>
                  <span class="tw"><Icon name={collapsed ? 'chevronR' : 'chevronD'} size={11} /></span>
                  <FileIcon name={f.name} path={f.path} size={14} />
                  <span class="tname">{f.name}</span>
                  <span class="sr-path">{isUntitled ? '未保存' : rel(f.path)}</span>
                  <span class="sr-count">{f.count}</span>
                </div>
                {!collapsed && f.hits.map((h, i) => {
                  const hl = highlightLine(h.lineText, h.column, h.endColumn, false);
                  const isSel = st.selectedHit && st.selectedHit.path === f.path && st.selectedHit.line === h.line && st.selectedHit.column === h.column;
                  return (
                    <div key={i} class={`sr-hit${isSel ? ' selected' : ''}`} title={isUntitled ? `${f.name}:${h.line}:${h.column + 1}` : `${f.path}:${h.line}:${h.column + 1}`}
                      onClick={() => void app.openSearchHit(f, h, { preview: true })}
                      onDblClick={() => void app.openSearchHit(f, h, { preview: false })}>
                      <span class="sr-ln">{h.line}</span>
                      <span class="sr-code">{hl.before}<mark>{hl.match}</mark>{hl.after}</span>
                    </div>
                  );
                })}
              </div>
            );
          })}
          {!st.running && st.done && st.results.length === 0 && st.query.trim() && !st.error && (
            <div class="tree-empty">没有找到结果</div>
          )}
        </div>
      </div>
      <div class="sr-foot">Enter 重新搜索并打开首个结果 · 单击预览、双击固定 · Esc 返回编辑器{st.showReplace ? ' · 全部替换前会弹出确认' : ''}</div>
    </>
  );
}
