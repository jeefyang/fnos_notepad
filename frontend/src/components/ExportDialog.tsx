import { useMemo, useState } from 'preact/hooks';
import type { AppApi } from '../state';
import type { ModalState } from '../commands';
import { api, errorMessage } from '../api';
import { FileIcon, Icon } from '../icons';
import { Modal } from './common';
import { defaultThemeFor } from '../themes';
import type { ThemeDefinition } from '../themes';
import { dirname, fmtBytes } from '../util';

function stripExt(name: string): string {
  const i = name.lastIndexOf('.');
  return i > 0 ? name.slice(0, i) : name;
}

function withExt(name: string, ext: string): string {
  if (/\.[A-Za-z0-9]+$/.test(name)) return name.replace(/\.[A-Za-z0-9]+$/, '.' + ext);
  return `${name}.${ext}`;
}

interface ExportDone {
  format: 'html' | 'text';
  path: string;
  bytes: number;
  warnings: string[];
  mermaidCount: number;
  imageCount: number;
  embeddedImages: number;
  katexIncluded: boolean;
}

export function ExportDialog({ m, app }: { m: Extract<ModalState, { type: 'exportDoc' }>; app: AppApi }) {
  const S = app.S;
  const doc = S.docs.get(m.docKey) || app.activeDoc() || undefined;
  const lang = doc ? app.langForDoc(doc, (doc.text.split('\n', 1)[0] || '')) : null;
  const isMd = !!lang && lang.id === 'markdown';
  const textDoc = !!doc && !doc.binary && !doc.image && !doc.missing && doc.largeMode !== 'giant';
  const text = doc ? doc.text : '';
  const stem = doc ? stripExt(doc.name) : 'document';
  const initFmt: 'html' | 'text' = isMd ? 'html' : 'text';
  const initDir = doc?.path ? dirname(doc.path) : (S.lastOpenDir || S.treeRoot || '/');

  const initExt = initFmt === 'html' ? 'html' : 'txt';
  const initDirNorm = initDir === '/' ? '' : initDir.replace(/\/+$/, '');
  const initCollides = !!doc?.path && `${initDirNorm}/${stem}.${initExt}` === doc.path;
  const [format, setFormat] = useState<'html' | 'text'>(initFmt);
  const [dir, setDir] = useState(initDir);
  const [name, setName] = useState(`${stem}${initCollides ? '.export' : ''}.${initExt}`);
  const [title, setTitle] = useState(stem);
  const [themeChoice, setThemeChoice] = useState<'current' | 'light' | 'dark'>('current');
  const [math, setMath] = useState(S.settings.markdownMath !== false);
  const [mermaid, setMermaid] = useState(S.settings.markdownMermaid !== false);
  const [embedImages, setEmbedImages] = useState(true);
  const [overwrite, setOverwrite] = useState(false);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const [done, setDone] = useState<ExportDone | null>(null);

  const resolvedTheme: ThemeDefinition = useMemo(() => {
    if (themeChoice === 'current') return app.activeTheme();
    const cur = app.activeTheme();
    return cur.type === themeChoice ? cur : defaultThemeFor(themeChoice);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [themeChoice, S.theme.id, S.settings.customThemes]);

  const close = () => { if (!busy) app.closeModal(); };

  const changeFormat = (f: 'html' | 'text') => {
    if (busy) return;
    setFormat(f);
    setErr(null);
    setDone(null);
    setName((n) => withExt(n, f === 'html' ? 'html' : 'txt'));
  };

  const submit = async () => {
    if (busy || !doc) return;
    setErr(null);
    const outDir = dir.trim().replace(/\/+$/, '') || '/';
    if (!outDir.startsWith('/')) { setErr('输出目录必须是绝对路径（以 / 开头）'); return; }
    const nm = name.trim();
    if (!nm) { setErr('请输入文件名'); return; }
    if (/[\/\0]/.test(nm) || nm === '.' || nm === '..') { setErr('文件名无效（不能包含 /）'); return; }
    const target = (outDir === '/' ? '' : outDir) + '/' + nm;
    if (doc.path && target === doc.path) { setErr('不能覆盖当前正在编辑的源文件，请修改文件名或目录'); return; }
    setBusy(true);
    setProgress('正在检查目标路径…');
    try {
      const dst = await api.stat(outDir);
      if (!dst.exists || !dst.isDir) { setErr('输出目录不存在或不是文件夹'); setBusy(false); setProgress(''); return; }
      const tst = await api.stat(target);
      if (tst.exists && tst.isDir) { setErr('目标路径是一个文件夹，请输入文件名'); setBusy(false); setProgress(''); return; }
      if (tst.exists && !overwrite) { setErr('目标文件已存在，请勾选「覆盖已存在的文件」或修改文件名'); setBusy(false); setProgress(''); return; }
      const mod = await import('../exportDoc');
      const res = await mod.buildExport(text, {
        format,
        title: title.trim() || stem,
        theme: resolvedTheme,
        markdown: isMd,
        math: isMd && math,
        mermaid: isMd && mermaid,
        embedImages,
        sourceName: doc.name,
        docPath: doc.path,
        onProgress: (msg) => setProgress(msg),
      });
      setProgress('正在写入文件…');
      const r = await api.write({
        path: target, text: res.content, encoding: 'utf-8', bom: false, eol: 'lf',
        createIfMissing: true, force: overwrite,
      });
      const bytes = r.size || new Blob([res.content]).size;
      S.lastOpenDir = outDir;
      S.treeExpanded.add(outDir);
      void app.refreshDir(outDir, { silent: true });
      app.force();
      setBusy(false);
      setProgress('');
      setDone({
        format, path: target, bytes, warnings: res.warnings,
        mermaidCount: res.mermaidCount, imageCount: res.imageCount, embeddedImages: res.embeddedImages, katexIncluded: res.katexIncluded,
      });
    } catch (e) {
      setBusy(false);
      setProgress('');
      setErr(errorMessage(e));
    }
  };

  if (!doc || !textDoc) {
    const msg = !doc ? '没有打开的文件' : doc.missing ? '文件不存在或已被删除' : doc.largeMode === 'giant' ? '只读分页显示的巨型文件暂不支持导出' : '二进制或图片文件不支持导出';
    const sub = doc?.largeMode === 'giant' ? '请先下载原文件后再处理' : '请打开 Markdown 或文本文件后重试';
    return (
      <Modal title="导出文档" onClose={close} width={500}>
        <div class="tree-empty">{msg}<br /><span class="muted">{sub}</span></div>
        <div class="modal-actions"><div class="flex1" /><button class="vf-btn primary" onClick={close}>关闭</button></div>
      </Modal>
    );
  }

  if (done) {
    const stats: string[] = [];
    stats.push(done.format === 'html' ? `独立 HTML · ${fmtBytes(done.bytes)}` : `纯文本 UTF-8 · ${fmtBytes(done.bytes)}`);
    if (done.format === 'html') {
      if (done.mermaidCount > 0) stats.push(`已渲染 ${done.mermaidCount} 个 Mermaid 图表`);
      if (done.imageCount > 0) stats.push(`已内嵌 ${done.embeddedImages}/${done.imageCount} 张图片`);
      if (done.katexIncluded) stats.push('已内嵌 KaTeX 样式与字体');
    }
    return (
      <Modal title="导出成功" onClose={close} width={600}>
        <div class="export-done">
          <div class="export-done-head">
            <span class="export-done-ic"><Icon name="check" size={18} /></span>
            <div class="export-done-main">
              <div class="export-done-title">{doc.name} 已导出</div>
              <div class="export-done-path">{done.path}</div>
            </div>
          </div>
          <div class="export-done-stats">{stats.join(' · ')}</div>
          {done.warnings.length > 0 && (
            <div class="export-warns" role="status">
              <div class="export-warns-title"><Icon name="warn" size={14} /> 导出提示（{done.warnings.length}）</div>
              <ul>{done.warnings.map((w, i) => <li key={i}>{w}</li>)}</ul>
            </div>
          )}
          <div class="modal-actions">
            <button class="vf-btn" onClick={() => void app.copyPath(done.path, 'full')}>复制路径</button>
            <button class="vf-btn" onClick={() => { app.closeModal(); void app.locateInTree(done.path); }}><Icon name="folder" size={13} /> 在资源管理器中显示</button>
            <div class="flex1" />
            <button class="vf-btn" onClick={close}>关闭</button>
            <button class="vf-btn primary" onClick={() => app.downloadPath(done.path)}><Icon name="download" size={13} /> 下载文件</button>
          </div>
        </div>
      </Modal>
    );
  }

  const outDir = dir.trim().replace(/\/+$/, '') || '/';
  const targetPreview = (outDir === '/' ? '' : outDir) + '/' + name.trim();
  return (
    <Modal title="导出文档" onClose={close} width={640}>
      <div class="export-dialog">
        <div class="export-src">
          <FileIcon name={doc.name} path={doc.path || ''} size={18} />
          <div class="export-src-main">
            <span class="export-src-name">{doc.name}</span>
            <span class="export-src-sub">{lang?.name || '文本'} · {doc.dirty ? '含未保存修改' : '已保存'}{doc.path ? '' : ' · 未命名文档'}</span>
          </div>
          <span class="vd-chip">{isMd ? 'Markdown' : '文本'}</span>
        </div>
        {doc.dirty && <div class="export-note"><Icon name="warn" size={12} /> 文件有未保存修改，将导出当前编辑器中的内容（不会修改源文件）。</div>}

        <div class="field-label">导出格式</div>
        <div class="segmented">
          <button class={format === 'html' ? 'on' : ''} onClick={() => changeFormat('html')}>独立 HTML</button>
          <button class={format === 'text' ? 'on' : ''} onClick={() => changeFormat('text')}>纯文本 (.txt)</button>
        </div>
        <div class="export-hint">
          {format === 'html'
            ? (isMd ? 'Markdown 渲染为自包含 HTML：内嵌主题样式、代码高亮、提示块与脚注，可离线打开或通过浏览器打印为 PDF。' : '将当前文本包裹为带主题样式的独立 HTML 页面，内容自动转义。')
            : '按当前编辑器内容导出 UTF-8 纯文本，保留原文不变。'}
        </div>

        <label class="batch-field export-field">
          <span class="field-label">输出目录</span>
          <input class="text-input" value={dir} spellcheck={false} autocomplete="off" placeholder="/vol1/notes/export"
            onInput={(e) => { setDir((e.currentTarget as HTMLInputElement).value); setErr(null); }} />
        </label>
        <div class="export-grid two">
          <label class="batch-field grow">
            <span class="field-label">文件名</span>
            <input class="text-input" value={name} spellcheck={false} autocomplete="off"
              onInput={(e) => { setName((e.currentTarget as HTMLInputElement).value); setErr(null); }} />
          </label>
          {format === 'html' && (
            <label class="batch-field grow">
              <span class="field-label">页面标题（HTML &lt;title&gt;）</span>
              <input class="text-input" value={title} spellcheck={false} autocomplete="off"
                onInput={(e) => { setTitle((e.currentTarget as HTMLInputElement).value); setErr(null); }} />
            </label>
          )}
        </div>
        <div class="saveas-target">完整路径：<code>{targetPreview}</code></div>

        {format === 'html' && (
          <div class="export-options">
            <div class="export-opt-row">
              <span class="export-opt-label">页面样式</span>
              <div class="segmented sm">
                <button class={themeChoice === 'current' ? 'on' : ''} onClick={() => setThemeChoice('current')}>当前主题</button>
                <button class={themeChoice === 'light' ? 'on' : ''} onClick={() => setThemeChoice('light')}>浅色</button>
                <button class={themeChoice === 'dark' ? 'on' : ''} onClick={() => setThemeChoice('dark')}>深色</button>
              </div>
              <span class="export-opt-note">当前：{resolvedTheme.name}</span>
            </div>
            {isMd && (
              <div class="export-checks">
                <label class="export-check"><input type="checkbox" checked={math} onChange={(e) => setMath((e.currentTarget as HTMLInputElement).checked)} /><span>渲染数学公式（KaTeX，公式存在时内嵌样式与字体）</span></label>
                <label class="export-check"><input type="checkbox" checked={mermaid} onChange={(e) => setMermaid((e.currentTarget as HTMLInputElement).checked)} /><span>渲染 Mermaid 图表为内嵌 SVG（失败时保留源码块）</span></label>
                <label class="export-check"><input type="checkbox" checked={embedImages} onChange={(e) => setEmbedImages((e.currentTarget as HTMLInputElement).checked)} /><span>内嵌图片（本地图片转为 data URL，外部图片尝试跨域获取）</span></label>
              </div>
            )}
            <label class="export-check export-overwrite"><input type="checkbox" checked={overwrite} onChange={(e) => setOverwrite((e.currentTarget as HTMLInputElement).checked)} /><span>覆盖已存在的文件</span></label>
          </div>
        )}
        {format !== 'html' && (
          <div class="export-options">
            <label class="export-check export-overwrite"><input type="checkbox" checked={overwrite} onChange={(e) => setOverwrite((e.currentTarget as HTMLInputElement).checked)} /><span>覆盖已存在的文件</span></label>
          </div>
        )}

        {busy && <div class="export-progress"><span class="spinner sm" /><span>{progress || '正在导出…'}</span></div>}
        {err && <div class="field-error" role="alert">{err}</div>}

        <div class="modal-actions">
          <button class="vf-btn" title="生成打印页面并打开系统打印对话框，可选择「另存为 PDF」" disabled={busy} onClick={() => { app.closeModal(); void app.printActiveDoc(); }}><Icon name="print" size={13} /> 打印 / 导出 PDF…</button>
          <div class="flex1" />
          <button class="vf-btn" onClick={close} disabled={busy}>取消</button>
          <button class="vf-btn primary" onClick={() => void submit()} disabled={busy || !name.trim() || !dir.trim()}>
            {busy ? '导出中…' : format === 'html' ? '导出 HTML' : '导出纯文本'}
          </button>
        </div>
      </div>
    </Modal>
  );
}
