import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';
import type { AppApi } from '../state';
import type { GroupState } from '../model/groups';
import type { DocModel } from '../model/doc';
import type { TabSession } from '../types';
import { Icon } from '../icons';
import { basename, dirname, isInside, placeFloatingByAnchor } from '../util';
import { symbolPathAt, type SymbolCrumb } from '../symbolPath';

export function Breadcrumb({ app, group, doc, tab }: { app: AppApi; group: GroupState; doc: DocModel | null; tab: TabSession | undefined }) {
  const S = app.S;
  const [popOpen, setPopOpen] = useState(false);
  const [popPos, setPopPos] = useState<{ x: number; y: number; flipX: boolean; flipY: boolean } | null>(null);
  const popRef = useRef<HTMLDivElement>(null);
  const moreRef = useRef<HTMLButtonElement>(null);
  const rootRef = useRef<HTMLDivElement>(null);

  const textDoc = !!doc && !doc.binary && !doc.image && !doc.pdf && !doc.missing;
  const lang = doc ? app.langForDoc(doc, (doc.text.split('\n', 1)[0] || '')) : null;
  const ctrl = doc && textDoc ? app.getController(doc.key) : null;
  const liveCtrl = ctrl && !ctrl.destroyed ? ctrl : null;
  const canSymbols = !!doc && textDoc && !!S.settings.breadcrumbs && !doc.giant && doc.text.length <= 512 * 1024;
  const cursorLine = liveCtrl ? liveCtrl.getCursor().line : 1;
  const giantOff = doc && doc.largeMode === 'giant' && doc.giant ? Math.max(0, doc.giant.firstLine - 1) : 0;
  const symText = canSymbols ? doc!.text : '';
  const symbols: SymbolCrumb[] = useMemo(() => {
    if (!canSymbols || !doc) return [];
    const list = symbolPathAt(symText, lang, cursorLine, doc.tabSize || S.settings.tabSize || 4);
    if (!giantOff) return list;
    return list.map((s) => ({ ...s, line: s.line + giantOff }));
  }, [canSymbols, doc?.key, symText, cursorLine, lang?.id, doc?.tabSize, giantOff]);

  const jumpSymbol = (sym: SymbolCrumb) => {
    if (!doc) return;
    const c = app.getController(doc.key);
    if (doc.largeMode === 'giant') {
      app.giantGotoLine(doc, sym.line, 0);
    } else if (c && !c.destroyed) {
      c.setCursor(sym.line, 1);
    }
    app.focusGroup(group.id);
  };

  // Ctrl+Shift+. focuses the breadcrumb (last symbol crumb, or the file crumb)
  useEffect(() => {
    const onFocusReq = () => {
      const root = rootRef.current;
      if (!root) return;
      const all = [...root.querySelectorAll<HTMLElement>('[data-crumb]')];
      const target = all[all.length - 1];
      target?.focus();
    };
    window.addEventListener('fnpad-focus-breadcrumb', onFocusReq);
    return () => window.removeEventListener('fnpad-focus-breadcrumb', onFocusReq);
  }, []);

  const onCrumbKey = (e: KeyboardEvent) => {
    const root = rootRef.current;
    if (!root) return;
    if (e.key === 'Escape') {
      e.preventDefault(); e.stopPropagation();
      const c = doc ? app.getController(doc.key) : null;
      if (c && !c.destroyed) c.focus(); else app.focusGroup(group.id);
      return;
    }
    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft' || e.key === 'Home' || e.key === 'End') {
      const all = [...root.querySelectorAll<HTMLElement>('[data-crumb]')];
      if (!all.length) return;
      const idx = all.indexOf(document.activeElement as HTMLElement);
      let next = idx;
      if (e.key === 'ArrowRight') next = Math.min(all.length - 1, idx + 1);
      else if (e.key === 'ArrowLeft') next = Math.max(0, idx - 1);
      else if (e.key === 'Home') next = 0;
      else next = all.length - 1;
      if (next !== idx || idx < 0) { e.preventDefault(); e.stopPropagation(); all[Math.max(0, next)]?.focus(); }
    }
  };
  useEffect(() => {
    if (!popOpen) return;
    const onDown = (e: MouseEvent) => { if (popRef.current && !popRef.current.contains(e.target as Node) && !(e.target as HTMLElement).closest('.crumb-more')) setPopOpen(false); };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setPopOpen(false); };
    window.addEventListener('mousedown', onDown, true);
    window.addEventListener('keydown', onKey, true);
    return () => { window.removeEventListener('mousedown', onDown, true); window.removeEventListener('keydown', onKey, true); };
  }, [popOpen]);
  useLayoutEffect(() => {
    if (!popOpen) { setPopPos(null); return; }
    const update = () => {
      const btn = moreRef.current; const pop = popRef.current;
      if (!btn || !pop) return;
      const br = btn.getBoundingClientRect();
      const pr = pop.getBoundingClientRect();
      setPopPos(placeFloatingByAnchor(br, pr.width, pr.height, 'below', { align: 'start', gap: 4, margin: 8 }));
    };
    update();
    window.addEventListener('resize', update);
    return () => window.removeEventListener('resize', update);
  }, [popOpen]);

  if (!tab || tab.diff) return <div class="vf-crumb" />;
  const isImage = !!doc && doc.image;
  const isPdf = !!doc && !!doc.pdf;
  const root = S.treeRoot || '/';
  let segs: { name: string; path: string }[] = [];
  if (doc?.path) {
    const inside = isInside(root, doc.path);
    const base = inside ? root : '/';
    let cur = dirname(doc.path);
    const chain: { name: string; path: string }[] = [];
    while (cur && cur !== '/' && cur.length >= base.length) {
      chain.unshift({ name: basename(cur) || cur, path: cur });
      if (cur === base) break;
      const parent = dirname(cur);
      if (parent === cur) break;
      cur = parent;
    }
    if (base === '/') chain.unshift({ name: '/', path: '/' });
    else if (!chain.length || chain[0].path !== base) chain.unshift({ name: basename(base) || base, path: base });
    segs = chain;
  }
  const fileName = doc ? (tab.untitled ? (tab.untitledName || doc.name) : doc.name) : (tab.path ? basename(tab.path) : '');
  const collapse = segs.length > 4;
  const shownSegs = collapse ? [segs[0], ...segs.slice(segs.length - 2)] : segs;
  const fullPath = doc?.path || tab.path || '';

  const openDir = (p: string, e: MouseEvent) => {
    if (e.ctrlKey || e.metaKey) void app.openFolderAsRoot(p);
    else void app.locateInTree(p);
  };

  const segMenu = (p: string, e: MouseEvent) => {
    e.preventDefault();
    app.showContextMenu(e.clientX, e.clientY, [
      { label: '在资源管理器中显示', onClick: () => void app.locateInTree(p) },
      { label: '设为根目录', onClick: () => void app.openFolderAsRoot(p) },
      { separator: true },
      { label: '复制路径', onClick: () => void app.copyPath(p) },
      { label: '复制相对路径', onClick: () => void app.copyPath(p, 'relative') },
    ]);
  };

  const crumbLabel = (s: { name: string; path: string }) => s.name;

  return (
    <div class={`vf-crumb${collapse ? ' collapsed' : ''}`} ref={rootRef} onKeyDown={(e) => onCrumbKey(e as KeyboardEvent)}>
      {doc && !doc.binary && !doc.image && S.settings.breadcrumbs && (
        <div class="crumb-path">
          {shownSegs.map((s, i) => {
            const isLast = i === shownSegs.length - 1;
            const insertedMore = collapse && i === 1;
            return (
              <span key={s.path} class="crumb-item">
                {i > 0 && <Icon name="chevronR" size={12} cls="sm" />}
                {insertedMore && (
                  <>
                    <button ref={moreRef} class={`crumb-more${popOpen ? ' on' : ''}`} title={`展开中间 ${segs.length - 3} 级目录`} onClick={() => setPopOpen((v) => !v)}>···</button>
                    <Icon name="chevronR" size={12} cls="sm" />
                  </>
                )}
                <button class={`seg${i === 0 ? ' first' : ''}${isLast ? ' cur' : ''}`} data-crumb="dir" title={s.path}
                  onClick={(e) => openDir(s.path, e as MouseEvent)} onContextMenu={(e) => segMenu(s.path, e as MouseEvent)}>{crumbLabel(s)}</button>
              </span>
            );
          })}
          <span class="crumb-item">
            <Icon name="chevronR" size={12} cls="sm" />
            <button class={`seg file${symbols.length ? '' : ' cur'}`} data-crumb="file" title={fullPath || fileName} onClick={() => { app.focusGroup(group.id); }} onContextMenu={(e) => {
              e.preventDefault();
              if (!fullPath) return;
              app.showContextMenu(e.clientX, e.clientY, [
                { label: '复制路径', onClick: () => void app.copyPath(fullPath) },
                { label: '复制相对路径', onClick: () => void app.copyPath(fullPath, 'relative') },
                { separator: true },
                { label: '在资源管理器中显示', onClick: () => void app.locateInTree(fullPath) },
                { label: '与磁盘版本对比', onClick: () => doc && void app.compareWithDiskForDoc(doc) },
                { label: '历史版本…', onClick: () => app.openHistory(fullPath) },
              ]);
            }}>
              {fileName}{doc?.dirty ? <span class="tdirty crumb-dirty" /> : null}{doc?.pinned ? <Icon name="pin" size={11} cls="crumb-pin" /> : null}
            </button>
          </span>
          {symbols.map((sym, i) => (
            <span key={`${sym.line}:${sym.label}:${i}`} class="crumb-item crumb-sym-item">
              <Icon name="chevronR" size={12} cls="sm" />
              <button class={`seg sym${i === symbols.length - 1 ? ' cur' : ''}`} data-crumb="symbol" title={`第 ${sym.line} 行 · 点击跳到符号开头`} onClick={() => jumpSymbol(sym)}>{sym.label}</button>
            </span>
          ))}
          {popOpen && (
            <div class={`path-pop${popPos?.flipX ? ' flip-x' : ''}${popPos?.flipY ? ' flip-y' : ''}`} ref={popRef}
              style={{ left: `${popPos?.x ?? 0}px`, top: `${popPos?.y ?? 0}px`, visibility: popPos ? 'visible' : 'hidden' }}>
              <div class="pp-label">完整路径</div>
              <div class="pp-path">{fullPath}</div>
              <div class="pp-list">
                {segs.map((s) => (
                  <button key={s.path} class="pp-seg" title={s.path} onClick={() => { setPopOpen(false); openDir(s.path, new MouseEvent('click')); }}>{s.name}</button>
                ))}
              </div>
              <div class="pp-foot">
                <span>中间目录已折叠 · 悬停任意段可看全名</span>
                <button class="pp-copy" onClick={() => { void app.copyPath(fullPath); setPopOpen(false); }}><Icon name="copy" size={12} /><span>复制完整路径</span></button>
              </div>
            </div>
          )}
        </div>
      )}
      {isImage && (
        <div class="crumb-path"><span class="seg first" title="/">/</span><Icon name="chevronR" size={12} cls="sm" /><span class="seg cur" title={fullPath}>{fileName}</span><span class="crumb-badge">图片</span></div>
      )}
      {isPdf && (
        <div class="crumb-path"><span class="seg first" title="/">/</span><Icon name="chevronR" size={12} cls="sm" /><span class="seg cur" title={fullPath}>{fileName}</span><span class="crumb-badge">PDF</span></div>
      )}
      {(!doc || doc.binary || doc.image || !S.settings.breadcrumbs) && !isImage && !isPdf ? <div class="crumb-path"><span class="seg cur" title={fullPath || fileName}>{fileName}</span></div> : null}
      <div class="sp" />
      {doc && !doc.binary && !doc.image && lang && (
        <>
          <span class="vf-mode" title="当前语言模式">语言：{lang.name}</span>
          <button class="vf-mode-btn" title="更改语言模式 (Ctrl+K M)" onClick={() => app.openPicker('language', group.id, group.activeTab)}>更改语言 ▾</button>
        </>
      )}
      {doc && (doc.binary || doc.image) && (
        <span class="vf-mode">{doc.pdf ? 'PDF 预览' : doc.image ? '图片预览' : '二进制文件'}</span>
      )}
    </div>
  );
}
