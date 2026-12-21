import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import type { AppApi } from '../state';
import type { GroupState } from '../model/groups';
import type { DocModel } from '../model/doc';
import type { TabSession } from '../types';
import { Icon } from '../icons';
import { basename, dirname, isInside, placeFloatingByAnchor } from '../util';

export function Breadcrumb({ app, group, doc, tab }: { app: AppApi; group: GroupState; doc: DocModel | null; tab: TabSession | undefined }) {
  const S = app.S;
  const [popOpen, setPopOpen] = useState(false);
  const [popPos, setPopPos] = useState<{ x: number; y: number; flipX: boolean; flipY: boolean } | null>(null);
  const popRef = useRef<HTMLDivElement>(null);
  const moreRef = useRef<HTMLButtonElement>(null);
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
  const lang = doc ? app.langForDoc(doc, (doc.text.split('\n', 1)[0] || '')) : null;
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
    <div class={`vf-crumb${collapse ? ' collapsed' : ''}`}>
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
                <button class={`seg${i === 0 ? ' first' : ''}${isLast ? ' cur' : ''}`} title={s.path}
                  onClick={(e) => openDir(s.path, e as MouseEvent)} onContextMenu={(e) => segMenu(s.path, e as MouseEvent)}>{crumbLabel(s)}</button>
              </span>
            );
          })}
          <span class="crumb-item">
            <Icon name="chevronR" size={12} cls="sm" />
            <button class="seg cur file" title={fullPath || fileName} onClick={() => { app.focusGroup(group.id); }} onContextMenu={(e) => {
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
      {!doc || doc.binary || doc.image || !S.settings.breadcrumbs ? <div class="crumb-path"><span class="seg cur" title={fullPath || fileName}>{fileName}</span></div> : null}
      <div class="sp" />
      {doc && !doc.binary && !doc.image && lang && (
        <>
          <span class="vf-mode" title="当前语言模式">语言：{lang.name}</span>
          <button class="vf-mode-btn" title="更改语言模式 (Ctrl+K M)" onClick={() => app.openPicker('language', group.id, group.activeTab)}>更改语言 ▾</button>
        </>
      )}
      {doc && (doc.binary || doc.image) && (
        <span class="vf-mode">{doc.image ? '图片预览' : '二进制文件'}</span>
      )}
    </div>
  );
}
