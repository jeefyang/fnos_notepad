import { useEffect, useRef, useState } from 'preact/hooks';
import { useApp } from './state';
import { Icon } from './icons';
import { Sash, Toasts, ContextMenu } from './components/common';
import { Explorer } from './components/Explorer';
import { StatusBar } from './components/StatusBar';
import { LayoutView } from './components/Layout';
import { basePath } from './api';

const loadDialogs = () => import('./components/Dialogs');
const loadPalette = () => import('./components/Palette');
const loadSearchPanel = () => import('./components/SearchPanel');
const loadSidePanels = () => import('./components/SidePanels');
const loadOutlinePanel = () => import('./components/OutlinePanel');
const loadTodoPanel = () => import('./components/TodoPanel');

function LazyComponent({ load, name, props }: { load: () => Promise<any>; name: string; props: Record<string, any> }) {
  const [Comp, setComp] = useState<any>(null);
  useEffect(() => {
    let alive = true;
    load().then((m) => { if (alive) setComp(() => m[name]); }).catch(() => {});
    return () => { alive = false; };
  }, []);
  return Comp ? <Comp {...props} /> : null;
}

export function App() {
  const app = useApp();
  const S = app.S;
  const sideRef = useRef<HTMLElement>(null);

  // warm the dialogs chunk in the background after the first paint
  useEffect(() => {
    if (!S.ready) return;
    const id = window.setTimeout(() => { void loadDialogs(); }, 1800);
    return () => window.clearTimeout(id);
  }, [S.ready]);

  // persist the session when the desktop view unmounts (e.g. window resized into mobile layout)
  useEffect(() => () => { try { app.saveSessionNow(); } catch { /* ignore */ } }, []);

  // open files from the quick-open palette (or absolute path input)
  const openFromPalette = (path: string, opts?: { preview?: boolean; split?: boolean }) => {
    if (opts?.split) {
      const beforeIds = new Set(S.groups.map((g) => g.id));
      if (S.groups.length < Math.min(4, S.settings.maxGroups || 4)) app.splitEditor(S.activeGroup, 'row');
      const created = S.groups.find((g) => !beforeIds.has(g.id));
      if (created && created.tabs.length) created.tabs = []; // the new group opens only the requested file
      const gid = created ? created.id : S.activeGroup;
      S.activeGroup = gid;
      void app.openDoc(path, { preview: false, groupId: gid });
      return;
    }
    void app.openDoc(path, { preview: opts?.preview, groupId: S.activeGroup }).then(() => {
      const d = S.docs.get(path);
      if (d && opts?.preview === false) { app.convertPreviewTab(d); app.force(); }
    });
  };

  // global drag/drop guard: prevent the browser from navigating when files are dropped outside the explorer
  useEffect(() => {
    const prevent = (e: DragEvent) => {
      if (!e.dataTransfer?.types?.includes('Files')) return;
      const t = e.target as HTMLElement;
      if (t.closest?.('.explorer-tree, .root-pill')) return;
      e.preventDefault();
    };
    window.addEventListener('dragover', prevent);
    window.addEventListener('drop', prevent);
    return () => { window.removeEventListener('dragover', prevent); window.removeEventListener('drop', prevent); };
  }, []);

  if (!S.ready) {
    return (
      <div class="boot-screen">
        <img src="./app-icon.svg" alt="肥牛文本" class="boot-logo" onError={(e) => { (e.currentTarget as HTMLImageElement).style.display = 'none'; }} />
        <div class="boot-name">肥牛文本</div>
        <div class="boot-sub"><span class="spinner sm" /> 正在连接后端并恢复会话…</div>
      </div>
    );
  }

  const act = (panel: string) => {
    if (S.sidebarPanel === panel && S.sidebarOpen) { app.toggleSidebar(); return; }
    S.sidebarPanel = panel;
    S.sidebarOpen = true;
    if (panel === 'search') { app.openSearchPanel(S.search.showReplace); return; }
    app.force();
  };

  const openFullSettings = () => { S.settingsTab = S.settingsTab || 'appearance'; app.openModal({ type: 'settings', tab: S.settingsTab }); };

  const small = S.width < 1024;
  const appCls = `app vf${S.sidebarOpen ? '' : ' side-collapsed'}${S.narrow ? ' is-narrow' : ''}${small ? ' is-small' : ''}${S.mobile ? ' is-mobile' : ''}`;

  return (
    <div class={appCls}>
      <div class="vf-body">
        <nav class="vf-activity" aria-label="功能入口">
          <button class={`act${S.sidebarOpen && S.sidebarPanel === 'files' ? ' on' : ''}`} title="资源管理器 (Ctrl+Shift+E)" aria-label="资源管理器" onClick={() => act('files')}><Icon name="folder" size={19} /></button>
          <button class={`act${S.sidebarOpen && S.sidebarPanel === 'search' ? ' on' : ''}`} title="全局搜索与替换 (Ctrl+Shift+F / Ctrl+Shift+H)" aria-label="搜索与替换" onClick={() => act('search')}><Icon name="search" size={19} /></button>
          <button class={`act${S.sidebarOpen && S.sidebarPanel === 'outline' ? ' on' : ''}`} title="大纲 (Ctrl+Shift+U)" aria-label="大纲" onClick={() => act('outline')}><Icon name="outline" size={19} /></button>
          <button class={`act${S.sidebarOpen && S.sidebarPanel === 'todos' ? ' on' : ''}`} title="TODO / FIXME 标记 (Ctrl+Shift+Y)" aria-label="TODO 标记" onClick={() => act('todos')}><Icon name="comment" size={19} /></button>
          <button class={`act${S.sidebarOpen && S.sidebarPanel === 'recent' ? ' on' : ''}`} title="最近文件" aria-label="最近文件" onClick={() => act('recent')}><Icon name="clock" size={19} /></button>
          <button class={`act${S.sidebarOpen && S.sidebarPanel === 'theme' ? ' on' : ''}`} title="颜色主题" aria-label="颜色主题" onClick={() => act('theme')}><Icon name="palette" size={19} /></button>
          <button class={`act${S.sidebarOpen && S.sidebarPanel === 'icontheme' ? ' on' : ''}`} title="文件图标库" aria-label="文件图标库" onClick={() => act('icontheme')}><Icon name="grid" size={19} /></button>
          <div class="flex1" />
          <button class="act" title="在新页面中打开（全页显示；脱离飞牛窗口 iframe，所有快捷键均可响应）" aria-label="在新页面中打开" onClick={() => { app.saveSessionNow(); window.open(new URL(basePath() + '/', location.origin).href, '_blank', 'noopener'); }}><Icon name="external" size={19} /></button>
          <button class={`act${S.sidebarOpen && S.sidebarPanel === 'settings' ? ' on' : ''}`} title="快速设置（Ctrl+, 打开完整设置）" aria-label="设置" onClick={() => act('settings')} onDblClick={openFullSettings}><Icon name="sliders" size={19} /></button>
        </nav>

        <aside ref={sideRef} class="vf-side" style={S.mobile ? undefined : { width: `${S.sidebarWidth}px` }} aria-label="侧栏">
          {S.sidebarPanel === 'files' && <div class="vf-panel on"><Explorer app={app} /></div>}
          {S.sidebarPanel === 'search' && <div class="vf-panel on"><LazyComponent load={loadSearchPanel} name="SearchPanel" props={{ app }} /></div>}
          {S.sidebarPanel === 'outline' && <div class="vf-panel on"><LazyComponent load={loadOutlinePanel} name="OutlinePanel" props={{ app }} /></div>}
          {S.sidebarPanel === 'todos' && <div class="vf-panel on"><LazyComponent load={loadTodoPanel} name="TodoPanel" props={{ app }} /></div>}
          {S.sidebarPanel === 'recent' && <div class="vf-panel on"><LazyComponent load={loadSidePanels} name="RecentPanel" props={{ app }} /></div>}
          {S.sidebarPanel === 'theme' && <div class="vf-panel on"><LazyComponent load={loadSidePanels} name="ThemePanel" props={{ app }} /></div>}
          {S.sidebarPanel === 'icontheme' && <div class="vf-panel on"><LazyComponent load={loadSidePanels} name="IconThemePanel" props={{ app }} /></div>}
          {S.sidebarPanel === 'settings' && <div class="vf-panel on"><LazyComponent load={loadSidePanels} name="SettingsPanel" props={{ app }} /></div>}
        </aside>
        {S.sidebarOpen && !S.mobile && (
          <Sash dir="h" className="side-sash" onDrag={(delta) => app.setSidebarWidth(S.sidebarWidth + delta)}
            onDragEnd={() => app.scheduleSessionSave()} onReset={() => app.setSidebarWidth(248)} />
        )}

        <main class="vf-main">
          {S.mobile && S.sidebarOpen && <div class="side-backdrop" onClick={() => app.toggleSidebar()} />}
          <LayoutView app={app} node={S.layout} />
        </main>
      </div>

      <StatusBar app={app} />

      <Toasts items={S.toasts as any} onClose={(id) => app.closeToast(id)} />
      {S.ctxMenu && <ContextMenu x={S.ctxMenu.x} y={S.ctxMenu.y} items={S.ctxMenu.items as any} onClose={() => app.closeContextMenu()} />}
      {S.modal && <LazyComponent load={loadDialogs} name="ModalHost" props={{ app }} />}
      {S.paletteOpen && <LazyComponent load={loadPalette} name="Palette" props={{ app, onOpenFile: openFromPalette }} />}
    </div>
  );
}
