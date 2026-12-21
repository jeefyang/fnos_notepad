import { useEffect, useRef, useState } from 'preact/hooks';
import type { AppApi } from '../state';
import type { IconPackStoredMeta } from '../types';
import { api, errorMessage } from '../api';
import { Icon, clearIconPackCache } from '../icons';
import { installIconPackFile } from '../iconPackImport';
import { switchIconTheme } from './iconThemes';

export function useCustomIconPacks(app: AppApi) {
  const [packs, setPacks] = useState<IconPackStoredMeta[]>([]);
  const [loading, setLoading] = useState(false);
  const alive = useRef(true);
  const reload = () => {
    setLoading(true);
    api.iconPacks().then((r) => { if (alive.current) { setPacks((r.packs || []).map((p) => ({ ...p, id: p.id.startsWith('custom:') ? p.id : `custom:${p.id}` }))); setLoading(false); } }).catch(() => { if (alive.current) setLoading(false); });
  };
  useEffect(() => {
    alive.current = true;
    reload();
    return () => { alive.current = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const importFile = async (file: File) => {
    try {
      app.notify(`正在解析图标主题包：${file.name}…`, 'info', { timeout: 2500 });
      const { meta, themeId } = await installIconPackFile(file);
      reload();
      switchIconTheme(app, themeId);
      app.notify(`已导入图标主题：${meta.name}（${meta.icons} 个图标）`, 'success', { timeout: 2600 });
      return themeId;
    } catch (e) {
      app.notify(`导入图标主题失败：${errorMessage(e)}`, 'error', { timeout: 6000 });
      return null;
    }
  };
  const remove = (meta: IconPackStoredMeta, reopenSettings: boolean) => {
    app.openModal({
      type: 'confirm',
      title: '删除导入的图标主题？',
      message: `将删除「${meta.name}」（${meta.icons} 个图标），不会影响其他设置。`,
      confirmLabel: '删除',
      danger: true,
      resolve: async (v) => {
        if (reopenSettings) app.openModal({ type: 'settings', tab: 'appearance' });
        if (v !== 'confirm') return;
        try {
          await api.iconPackDelete(meta.id.replace(/^custom:/, ''));
          clearIconPackCache(meta.id);
          if (app.S.settings.fileIconTheme === meta.id) switchIconTheme(app, 'material');
          app.notify('已删除图标主题', 'success', { timeout: 1600 });
          reload();
        } catch (e) { app.notify(`删除失败：${errorMessage(e)}`, 'error'); }
      },
    });
  };
  return { packs, loading, reload, importFile, remove };
}

export function IconPackManager({ app, mode }: { app: AppApi; mode: 'settings' | 'panel' }) {
  const { packs, loading, importFile, remove } = useCustomIconPacks(app);
  const fileRef = useRef<HTMLInputElement>(null);
  const cur = app.S.settings.fileIconTheme;
  return (
    <div class={`iconpack-manager ${mode}`}>
      <div class="set-inline-btns">
        <button class="vf-btn primary" onClick={() => fileRef.current?.click()}><Icon name="upload" size={13} /> 导入图标主题包（.vsix / .zip）…</button>
        <input ref={fileRef} type="file" accept=".vsix,.zip,application/zip" style={{ display: 'none' }}
          onChange={(e) => { const f = (e.target as HTMLInputElement).files?.[0]; if (f) void importFile(f); (e.target as HTMLInputElement).value = ''; }} />
      </div>
      {loading && <div class="muted iconpack-note">正在读取已导入的图标包…</div>}
      {!loading && packs.length === 0 && <div class="iconpack-note muted">还没有导入的图标主题包。支持从 VS Code 市场下载的 .vsix 或包含 package.json + icon-theme.json 的 .zip 图标主题包。</div>}
      {packs.map((p) => (
        <div key={p.id} class={`ip-custom-row${cur === p.id ? ' on' : ''}`}>
          <span class="ip-preview" aria-hidden="true">
            {(p.previews || []).map(([body, vb], i) => (
              <span key={i} class="fi"><svg viewBox={vb} width={15} height={15} dangerouslySetInnerHTML={{ __html: body }} /></span>
            ))}
          </span>
          <div class="rp-main">
            <span class="rp-name">{p.name}</span>
            <span class="rp-path">{p.icons} 图标 · 用户导入{p.createdAt ? ` · ${new Date(p.createdAt).toLocaleDateString()}` : ''}</span>
          </div>
          {cur === p.id ? <span class="ip-check"><Icon name="check" size={13} /></span> : <button class="vf-btn sm" onClick={() => switchIconTheme(app, p.id)}>应用</button>}
          <button class="vf-btn sm danger" title="删除该图标主题包" onClick={() => remove(p, mode === 'settings')}>删除</button>
        </div>
      ))}
    </div>
  );
}
