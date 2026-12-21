import { useState } from 'preact/hooks';
import type { AppApi } from '../state';
import { FileIcon, Icon, ICON_PACK_META, packPreviews, packSource } from '../icons';
import { switchIconTheme } from './iconThemes';
import { IconPackManager } from './IconPackManager';
import { BUILTIN_THEMES, withCustomThemes } from '../themes';
import { basename, fmtBytes, relTime, relativePath } from '../util';
import { Toggle } from './common';

/* ---------------- Recent files panel ---------------- */
export function RecentPanel({ app }: { app: AppApi }) {
  const S = app.S;
  const recent = S.settings.recent || [];
  const activePath = app.activeDoc()?.path || '';
  return (
    <>
      <div class="vf-head">
        <span class="vf-title">最近文件</span>
        <div class="vf-head-acts">
          <button class="ibtn" title="清空最近文件" disabled={!recent.length} onClick={() => { app.applySettings({ recent: [] }, { persist: true }); app.notify('已清空最近文件', 'info', { timeout: 1500 }); }}><Icon name="close" size={14} /></button>
          <button class="ibtn side-collapse" title="收起侧栏 (Ctrl+B)" onClick={() => app.toggleSidebar()}><Icon name="sidebar" size={15} /></button>
        </div>
      </div>
      <div class="vf-panel-list">
        {recent.length === 0 && <div class="tree-empty">还没有打开过文件<br /><span class="muted">Ctrl+P 可快速打开</span></div>}
        {recent.map((p) => (
          <button key={p} class={`rp-item${p === activePath ? ' active' : ''}`} title={p}
            onClick={() => void app.openDoc(p, { preview: false })}
            onContextMenu={(e) => {
              e.preventDefault();
              app.showContextMenu(e.clientX, e.clientY, [
                { label: '打开', onClick: () => void app.openDoc(p, { preview: false }) },
                { label: '打开到侧边', onClick: () => { app.splitEditor(S.activeGroup, 'row'); void app.openDoc(p, { preview: false }); } },
                { separator: true },
                { label: '在资源管理器中显示', onClick: () => void app.locateInTree(p) },
                { label: '复制路径', onClick: () => void app.copyPath(p) },
                { label: '从列表中移除', onClick: () => app.applySettings({ recent: recent.filter((x) => x !== p) }, { persist: true }) },
              ]);
            }}>
            <FileIcon name={basename(p)} path={p} size={15} />
            <div class="rp-main">
              <span class="rp-name">{basename(p)}</span>
              <span class="rp-path">{relativePath(p, S.treeRoot) || p}</span>
            </div>
            <span class="rp-time">{relTime(Date.now() - 60000)}</span>
          </button>
        ))}
      </div>
      <div class="sr-foot">最多保留 30 条 · 打开文件时自动记录</div>
    </>
  );
}

/* ---------------- Theme panel (quick switcher) ---------------- */
export function ThemePanel({ app }: { app: AppApi }) {
  const S = app.S;
  const [q, setQ] = useState('');
  const [type, setType] = useState<'all' | 'dark' | 'light'>('all');
  const all = withCustomThemes(S.settings.customThemes || []);
  const ql = q.trim().toLowerCase();
  const shown = all.filter((t) => (type === 'all' || t.type === type) && (!ql || t.name.toLowerCase().includes(ql) || t.id.includes(ql)));
  return (
    <>
      <div class="vf-head">
        <span class="vf-title">主题</span>
        <div class="vf-head-acts">
          <button class="ibtn" title="打开外观设置" onClick={() => { S.settingsTab = 'appearance'; app.openModal({ type: 'settings', tab: 'appearance' }); }}><Icon name="sliders" size={15} /></button>
          <button class="ibtn side-collapse" title="收起侧栏 (Ctrl+B)" onClick={() => app.toggleSidebar()}><Icon name="sidebar" size={15} /></button>
        </div>
      </div>
      <div class="vf-tree-filter">
        <span class="sr-ic"><Icon name="search" size={13} /></span>
        <input class="vf-tree-filter-input" placeholder="搜索主题" spellcheck={false} value={q} onInput={(e) => setQ((e.target as HTMLInputElement).value)} />
      </div>
      <div class="theme-filter">
        {(['all', 'dark', 'light'] as const).map((t) => <button key={t} class={type === t ? 'on' : ''} onClick={() => setType(t)}>{t === 'all' ? '全部' : t === 'dark' ? '暗色' : '亮色'}</button>)}
      </div>
      <div class="vf-panel-list theme-list">
        {shown.map((t) => (
          <button key={t.id} class={`rp-item${t.id === S.theme.id ? ' active' : ''}`} title={`${t.name} · ${t.type === 'dark' ? '暗色' : '亮色'}`} onClick={() => app.setTheme(t.id)}>
            <span class="sw" style={{ background: t.bg, borderColor: t.accent }} />
            <div class="rp-main"><span class="rp-name">{t.name}</span><span class="rp-path">{t.type === 'dark' ? '暗色' : '亮色'}{t.id === S.theme.id ? ' · 当前' : ''}</span></div>
            <span class="sw-mini" style={{ background: t.syntax.keyword }} /><span class="sw-mini" style={{ background: t.syntax.string }} /><span class="sw-mini" style={{ background: t.syntax.function }} />
          </button>
        ))}
        {shown.length === 0 && <div class="tree-empty">没有匹配的主题</div>}
      </div>
      <div class="sr-foot">共 {BUILTIN_THEMES.length} 套内置主题 · 支持导入 VS Code 主题</div>
    </>
  );
}

/* ---------------- File icon theme panel (quick switcher) ---------------- */
function PackPreview({ defs }: { defs: [string, string][] }) {
  return (
    <span class="ip-preview" aria-hidden="true">
      {defs.map(([body, vb], i) => (
        <span key={i} class="fi"><svg viewBox={vb} width={15} height={15} dangerouslySetInnerHTML={{ __html: body }} /></span>
      ))}
    </span>
  );
}

function MonoPreview() {
  return (
    <span class="ip-preview" aria-hidden="true">
      <span class="fi"><svg viewBox="0 0 24 24" width={15} height={15} fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8l-5-5zM14 3v5h5" /></svg></span>
      <span class="fi"><svg viewBox="0 0 24 24" width={15} height={15} fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7z" /></svg></span>
      <span class="fi"><svg viewBox="0 0 24 24" width={15} height={15} fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8l-5-5zM14 3v5h5" /></svg></span>
      <span class="fi"><svg viewBox="0 0 24 24" width={15} height={15} fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7z" /></svg></span>
    </span>
  );
}

export function IconThemePanel({ app }: { app: AppApi }) {
  const S = app.S;
  const cur = S.settings.fileIconTheme;
  return (
    <>
      <div class="vf-head">
        <span class="vf-title">图标库</span>
        <div class="vf-head-acts">
          <button class="ibtn" title="打开外观设置" onClick={() => { S.settingsTab = 'appearance'; app.openModal({ type: 'settings', tab: 'appearance' }); }}><Icon name="sliders" size={15} /></button>
          <button class="ibtn side-collapse" title="收起侧栏 (Ctrl+B)" onClick={() => app.toggleSidebar()}><Icon name="sidebar" size={15} /></button>
        </div>
      </div>
      <div class="vf-panel-list icon-theme-list">
        {ICON_PACK_META.map((p) => (
          <button key={p.id} class={`rp-item ip-item${cur === p.id ? ' active' : ''}`} title={`${p.label} · ${p.icons} 图标`} onClick={() => switchIconTheme(app, p.id)}>
            <PackPreview defs={packPreviews(p.id)} />
            <div class="rp-main"><span class="rp-name">{p.label}</span><span class="rp-path">{p.icons} 图标 · {packSource(p.id)}</span></div>
            {cur === p.id && <span class="ip-check"><Icon name="check" size={13} /></span>}
          </button>
        ))}
        <button class={`rp-item ip-item${cur === 'none' ? ' active' : ''}`} title="无（单色线性图标）" onClick={() => switchIconTheme(app, 'none')}>
          <MonoPreview />
          <div class="rp-main"><span class="rp-name">无（单色）</span><span class="rp-path">零额外体积 · 跟随界面主题色</span></div>
          {cur === 'none' && <span class="ip-check"><Icon name="check" size={13} /></span>}
        </button>
      </div>
      <div class="iconpack-panel-foot"><IconPackManager app={app} mode="panel" /></div>
      <div class="sr-foot">文件与文件夹图标 · 亮/暗主题自动适配 · 即时生效</div>
    </>
  );
}

/* ---------------- Quick settings panel ---------------- */
export function SettingsPanel({ app }: { app: AppApi }) {
  const S = app.S;
  const st = S.settings;
  const openSettings = (tab: string) => { S.settingsTab = tab; app.openModal({ type: 'settings', tab }); };
  return (
    <>
      <div class="vf-head">
        <span class="vf-title">设置</span>
        <div class="vf-head-acts">
          <button class="ibtn" title="打开完整设置 (Ctrl+,)" onClick={() => openSettings('appearance')}><Icon name="sliders" size={15} /></button>
          <button class="ibtn side-collapse" title="收起侧栏 (Ctrl+B)" onClick={() => app.toggleSidebar()}><Icon name="sidebar" size={15} /></button>
        </div>
      </div>
      <div class="vf-panel-list">
        <div class="rp-item rp-col"><div class="rp-main"><span class="rp-name">文件图标主题</span><span class="rp-path">来自 VS Code 热门图标包 · 亮/暗主题通吃</span></div>
          <div class="icon-pack-row" role="radiogroup" aria-label="文件图标主题">
            {ICON_PACK_META.map((p) => (
              <button key={p.id} class={`icon-pack-chip${st.fileIconTheme === p.id ? ' on' : ''}`} onClick={() => switchIconTheme(app, p.id)}>{p.short}<span>{p.icons} 图标</span></button>
            ))}
            <button class={`icon-pack-chip${st.fileIconTheme === 'none' ? ' on' : ''}`} onClick={() => switchIconTheme(app, 'none')}>无<span>单色</span></button>
          </div>
        </div>
        <div class="rp-item rp-col"><div class="rp-main"><span class="rp-name">外观</span><span class="rp-path">{st.appearance === 'system' ? '跟随系统' : st.appearance === 'dark' ? '暗色' : '亮色'}</span></div>
          <div class="icon-pack-row">{(['dark', 'light', 'system'] as const).map((a) => <button key={a} class={`icon-pack-chip${st.appearance === a ? ' on' : ''}`} onClick={() => app.applySettings({ appearance: a }, { persist: true })}>{a === 'dark' ? '暗色' : a === 'light' ? '亮色' : '跟随系统'}</button>)}</div>
        </div>
        <div class="rp-item rp-col"><div class="rp-main"><span class="rp-name">编辑器字号</span><span class="rp-path">{st.fontSize}px · 行高 {st.lineHeight}px</span></div>
          <div class="stepper-row">
            <button class="vf-btn" onClick={() => app.zoomFont(-1)}>A−</button>
            <input type="range" min={9} max={32} value={st.fontSize} onInput={(e) => app.applySettings({ fontSize: Number((e.target as HTMLInputElement).value) }, { persist: true })} />
            <button class="vf-btn" onClick={() => app.zoomFont(1)}>A+</button>
          </div>
        </div>
        <div class="rp-item"><div class="rp-main"><span class="rp-name">自动换行</span><span class="rp-path">{st.wordWrap === 'auto' ? '自动（纯文本/Markdown 开启）' : st.wordWrap === 'on' ? '始终开启' : '关闭'}</span></div>
          <Toggle checked={st.wordWrap !== 'off'} onChange={(v) => app.applySettings({ wordWrap: v ? 'auto' : 'off' }, { persist: true })} />
        </div>
        <div class="rp-item"><div class="rp-main"><span class="rp-name">保存时格式化</span><span class="rp-path">JSON / YAML / XML / SQL</span></div>
          <Toggle checked={st.formatOnSave} onChange={(v) => app.applySettings({ formatOnSave: v }, { persist: true })} />
        </div>
        <div class="rp-item"><div class="rp-main"><span class="rp-name">保存时去除行尾空白</span></div>
          <Toggle checked={st.trimTrailingWhitespace} onChange={(v) => app.applySettings({ trimTrailingWhitespace: v }, { persist: true })} />
        </div>
        <div class="rp-item rp-col"><div class="rp-main"><span class="rp-name">自动保存</span><span class="rp-path">{st.autoSave === 'off' ? '关闭' : st.autoSave === 'afterDelay' ? `停止输入 ${Math.round(st.autoSaveDelay / 100) / 10} 秒后` : st.autoSave === 'onFocusChange' ? '切换焦点时' : '窗口失焦时'}</span></div>
          <div class="icon-pack-row">
            {(['off', 'afterDelay', 'onFocusChange', 'onWindowChange'] as const).map((a) => <button key={a} class={`icon-pack-chip${st.autoSave === a ? ' on' : ''}`} onClick={() => app.applySettings({ autoSave: a }, { persist: true })}>{a === 'off' ? '关闭' : a === 'afterDelay' ? '延迟' : a === 'onFocusChange' ? '切焦点' : '失焦'}</button>)}
          </div>
        </div>
        <button class="rp-item rp-link" onClick={() => openSettings('files')}>
          <Icon name="folder" size={15} /><div class="rp-main"><span class="rp-name">资源管理器</span><span class="rp-path">隐藏文件、排序、外部打开、最近文件</span></div><Icon name="chevronR" size={13} />
        </button>
        <button class="rp-item rp-link" onClick={() => openSettings('large')}>
          <Icon name="fileplus" size={15} /><div class="rp-main"><span class="rp-name">大文件与存储</span><span class="rp-path">{fmtBytes(st.largeThresholdBytes)} / {fmtBytes(st.hugeThresholdBytes)} / {fmtBytes(st.editableLimitBytes)}</span></div><Icon name="chevronR" size={13} />
        </button>
        <button class="rp-item rp-link" onClick={() => openSettings('keyboard')}>
          <Icon name="list" size={15} /><div class="rp-main"><span class="rp-name">键盘快捷方式</span><span class="rp-path">VSCode 风格 · 支持自定义录制</span></div><Icon name="chevronR" size={13} />
        </button>
        <button class="rp-item rp-link" onClick={() => openSettings('themes')}>
          <Icon name="palette" size={15} /><div class="rp-main"><span class="rp-name">主题管理</span><span class="rp-path">导入 / 导出 VS Code 主题</span></div><Icon name="chevronR" size={13} />
        </button>
        <button class="rp-item rp-link" onClick={() => openSettings('about')}>
          <Icon name="info" size={15} /><div class="rp-main"><span class="rp-name">关于与诊断</span><span class="rp-path">{S.sysinfo?.name || '肥牛文本'} {S.sysinfo?.version ? `v${S.sysinfo.version}` : ''}</span></div><Icon name="chevronR" size={13} />
        </button>
      </div>
      <div class="sr-foot">完整设置：Ctrl+, · 设置自动保存到 NAS</div>
    </>
  );
}
