import { useEffect, useRef, useState } from 'preact/hooks';
import type { AppApi } from '../state';
import type { GroupState } from '../model/groups';
import type { TabSession } from '../types';
import { FileIcon, Icon } from '../icons';
import { basename } from '../util';
import { canPreviewDocument } from '../model/doc';
import { openTabDrag } from './tabDrag';

export function TabsBar({ app, group }: { app: AppApi; group: GroupState }) {
  const S = app.S;
  const g = group;
  const active = g.id === S.activeGroup;
  const tabsElRef = useRef<HTMLDivElement>(null);
  const [dropIdx, setDropIdx] = useState<number | null>(null);

  const activeTab = g.tabs[g.activeTab];
  const activeDoc = activeTab && !activeTab.diff ? S.docs.get(app.docKeyOfTab(activeTab)) : null;
  const activeLang = activeDoc ? app.langForDoc(activeDoc) : null;
  const canPreview = canPreviewDocument(activeDoc, activeLang);
  const showPreviewBtn = canPreview && !S.narrow;
  const previewOn = g.preview.enabled;

  // keep active tab visible
  useEffect(() => {
    const el = tabsElRef.current;
    if (!el) return;
    const act = el.querySelector<HTMLElement>('.f-tab.active');
    if (!act) return;
    const er = el.getBoundingClientRect(); const ar = act.getBoundingClientRect();
    if (ar.left < er.left) el.scrollLeft += ar.left - er.left - 8;
    else if (ar.right > er.right) el.scrollLeft += ar.right - er.right + 8;
  }, [g.activeTab, g.tabs.length, active]);

  const onWheel = (e: WheelEvent) => {
    const el = tabsElRef.current;
    if (!el || el.scrollWidth <= el.clientWidth) return;
    if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) { el.scrollLeft += e.deltaY; e.preventDefault(); }
  };

  const tabTitle = (t: TabSession) => {
    if (t.diff) return `对比：${t.diff.title || '差异'}`;
    const key = app.docKeyOfTab(t);
    const d = S.docs.get(key);
    let label = t.untitled ? (t.untitledName || 'Untitled') : t.path;
    if (d?.dirty) label += ' ●（未保存）';
    if (t.pinned) label += '（已固定）';
    if (t.preview) label += '（预览）';
    return label;
  };

  const openMenu = (t: TabSession, i: number, e: MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    app.activateTab(g.id, i);
    const d = !t.diff ? S.docs.get(app.docKeyOfTab(t)) : null;
    const items: import('../commands').CtxMenuItem[] = [
      { label: '关闭', shortcut: 'Ctrl+W', onClick: () => void app.closeTab(g.id, i) },
      { label: '关闭其他标签', disabled: g.tabs.length < 2, onClick: () => void app.closeOtherTabs(g.id, i) },
      { label: '关闭右侧标签', disabled: i >= g.tabs.length - 1, onClick: () => void app.closeTabsToRight(g.id, i) },
      { label: '全部关闭', onClick: () => void app.closeAllTabs(g.id) },
      { separator: true },
      { label: t.pinned ? '取消固定' : '固定标签页', onClick: () => app.pinTab(g.id, i) },
      { label: '向右拆分', onClick: () => { app.focusGroup(g.id); app.splitEditor(g.id, 'row'); } },
      { label: '向下拆分', onClick: () => { app.focusGroup(g.id); app.splitEditor(g.id, 'column'); } },
      { label: '移到新编辑器组', disabled: S.groups.length >= Math.min(4, S.settings.maxGroups || 4), onClick: () => app.moveTabToNewGroup(g.id, i, 'row') },
    ];
    if (!t.diff && t.path) {
      items.push({ separator: true },
        { label: '复制路径', onClick: () => void app.copyPath(t.path!) },
        { label: '复制相对路径', onClick: () => void app.copyPath(t.path!, 'relative') },
        { label: '在资源管理器中显示', onClick: () => void app.locateInTree(t.path!) },
        { label: '与磁盘版本对比', disabled: !d || !d.loadedOnce || d.binary || d.image, onClick: () => { if (d) void app.compareWithDiskForDoc(d); } },
        { label: '历史版本…', onClick: () => app.openHistory(t.path!) },
      );
    }
    app.showContextMenu(e.clientX, e.clientY, items);
  };

  const onTabDragStart = (t: TabSession, i: number, e: DragEvent) => {
    openTabDrag.value = { groupId: g.id, index: i };
    try {
      e.dataTransfer!.effectAllowed = 'move';
      e.dataTransfer!.setData('application/x-fnpad-tab', JSON.stringify({ groupId: g.id, index: i }));
      e.dataTransfer!.setData('text/plain', t.diff ? (t.diff.title || 'diff') : (t.path || ''));
    } catch { /* ignore */ }
    if (!active) app.focusGroup(g.id);
  };

  const computeDropIndex = (e: DragEvent): number => {
    const el = tabsElRef.current;
    if (!el) return g.tabs.length;
    const tabs = [...el.querySelectorAll<HTMLElement>('.f-tab')];
    for (let i = 0; i < tabs.length; i++) {
      const r = tabs[i].getBoundingClientRect();
      if (e.clientX < r.left + r.width / 2) return i;
    }
    return g.tabs.length;
  };

  const onBarDragOver = (e: DragEvent) => {
    const drag = openTabDrag.value;
    if (!drag) return;
    if (!e.dataTransfer?.types?.includes('application/x-fnpad-tab')) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    const idx = computeDropIndex(e);
    if (dropIdx !== idx) setDropIdx(idx);
  };

  const onBarDrop = (e: DragEvent) => {
    const drag = openTabDrag.value;
    if (!drag || !e.dataTransfer?.types?.includes('application/x-fnpad-tab')) return;
    e.preventDefault();
    let payload = drag;
    try { const raw = e.dataTransfer.getData('application/x-fnpad-tab'); if (raw) payload = JSON.parse(raw); } catch { /* ignore */ }
    const idx = computeDropIndex(e);
    setDropIdx(null);
    if (payload.groupId === g.id && (payload.index === idx || payload.index + 1 === idx)) { openTabDrag.value = null; return; }
    app.moveTab(payload.groupId, payload.index, g.id, idx);
    openTabDrag.value = null;
  };

  const onBarClick = (e: MouseEvent) => {
    if ((e.target as HTMLElement).closest('.f-tab')) return;
    app.focusGroup(g.id);
  };

  const moreMenu = (e: MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    app.focusGroup(g.id);
    app.showContextMenu(e.clientX, e.clientY, [
      { label: '新建文本文件', shortcut: 'Ctrl+N', onClick: () => app.newUntitled(g.id) },
      { label: '快速打开…', shortcut: 'Ctrl+P', onClick: () => app.openPalette('files') },
      { separator: true },
      { label: '向右拆分编辑器', shortcut: 'Ctrl+\\', onClick: () => app.splitEditor(g.id, 'row') },
      { label: '向下拆分编辑器', onClick: () => app.splitEditor(g.id, 'column') },
      { label: '编辑器布局…', onClick: () => app.openPicker('layout') },
      { separator: true },
      { label: '关闭此编辑器组', disabled: S.groups.length < 2, onClick: () => app.closeGroup(g.id) },
      { label: '关闭其他编辑器组', disabled: S.groups.length < 2, onClick: () => app.closeOtherGroups(g.id) },
      { label: '合并所有编辑器组', disabled: S.groups.length < 2, onClick: () => app.mergeAllGroups() },
    ]);
  };

  const plusClick = () => {
    app.focusGroup(g.id);
    app.newUntitled(g.id);
  };

  return (
    <div class={`vf-tabsbar${active ? ' is-active-group' : ''}`} onMouseDown={() => { if (!active) app.focusGroup(g.id); }}
      onDragOver={onBarDragOver} onDrop={onBarDrop} onDragLeave={(e) => { if (!(e.currentTarget as HTMLElement).contains(e.relatedTarget as Node)) setDropIdx(null); }} onClick={onBarClick}>
      <div ref={tabsElRef} class="vf-tabs" onWheel={onWheel} role="tablist">
        {g.tabs.map((t, i) => {
          const isActive = i === g.activeTab;
          const key = t.diff ? '' : app.docKeyOfTab(t);
          const d = t.diff ? undefined : S.docs.get(key);
          const name = t.diff ? (t.diff.title || '差异对比') : t.untitled ? (t.untitledName || 'Untitled') : basename(t.path);
          const dirty = !!d?.dirty;
          const missing = !!d?.missing;
          return (
            <div key={`${t.diff ? 'diff:' + i : key}:${t.untitled ? (t.untitledName || 'Untitled') : ''}`}
              class={`f-tab${isActive ? ' active' : ''}${t.preview ? ' preview' : ''}${t.pinned ? ' pinned' : ''}${t.external ? ' external' : ''}${t.diff ? ' diff' : ''}${missing ? ' missing' : ''}${dropIdx === i ? ' drop-before' : ''}`}
              role="tab" aria-selected={isActive} data-path={t.path} title={tabTitle(t)} draggable
              onDragStart={(e) => onTabDragStart(t, i, e as DragEvent)}
              onDragEnd={() => { setDropIdx(null); }}
              onClick={(e) => { e.stopPropagation(); app.activateTab(g.id, i); }}
              onAuxClick={(e) => { if ((e as MouseEvent).button === 1) { e.preventDefault(); void app.closeTab(g.id, i); } }}
              onDblClick={() => { if (!t.diff && t.preview && d) { app.convertPreviewTab(d); app.force(); } }}
              onContextMenu={(e) => openMenu(t, i, e as MouseEvent)}>
              {t.pinned && <span class="tab-pin" title="已固定"><Icon name="pin" size={11} /></span>}
              {t.diff ? <Icon name="diff" size={14} /> : <FileIcon name={name} path={t.path} langId={t.languageOverride || undefined} size={15} />}
              <span class="tab-name">{name}</span>
              {dirty && <span class="tdirty" title="未保存" />}
              {missing && <span class="tab-missing" title="文件已不存在"><Icon name="warn" size={11} /></span>}
              <button class="tab-x" title="关闭 (Ctrl+W)" aria-label={`关闭 ${name}`}
                onClick={(e) => { e.stopPropagation(); void app.closeTab(g.id, i); }}><Icon name="close" size={11} /></button>
            </div>
          );
        })}
        {dropIdx === g.tabs.length && <div class="tab-drop-end" />}
      </div>
      <button class="vf-plus" title="新建文本文件 (Ctrl+N)" aria-label="新建标签页" onClick={(e) => { e.stopPropagation(); plusClick(); }}><Icon name="plus" size={15} /></button>
      <div class="sp" />
      {S.narrow && canPreview && (
        <div class="vf-narrow-seg" role="tablist" aria-label="窄屏模式">
          {(['edit', 'preview'] as const).map((m) => (
            <button key={m} class={(previewOn && (S as any).narrowMode === 'preview' ? 'preview' : 'edit') === m ? 'on' : ''}
              onClick={() => {
                if (m === 'preview') {
                  if (!g.preview.enabled) app.togglePreviewPane(g.id);
                  else { (S as any).narrowMode = 'preview'; app.force(); }
                } else {
                  (S as any).narrowMode = 'edit';
                  app.force();
                }
              }}>{m === 'edit' ? '编辑' : '预览'}</button>
          ))}
        </div>
      )}
      {showPreviewBtn && (
        <button class={`vf-tool preview-toggle${previewOn ? ' on' : ''}`} title="切换预览分栏 (Ctrl+Shift+V)" onClick={() => app.togglePreviewPane(g.id)}>
          <Icon name="eye" size={14} /><span>预览</span>
        </button>
      )}
      <button class="ibtn" title="更多操作" onClick={(e) => moreMenu(e as MouseEvent)}><Icon name="more" size={15} /></button>
      {g.id !== S.groups[0]?.id && null}
    </div>
  );
}
