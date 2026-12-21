import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import type { AppApi } from '../state';
import type { ModalState, PickerKind } from '../commands';
import { api, apiUrl, errorMessage } from '../api';
import { Modal, ConfirmDialog, PickerPopover } from './common';
import { Icon, FileIcon, ICON_PACK_META } from '../icons';
import { withCustomThemes } from '../themes';
import { LANG_LIST, type LangInfo } from '../editor/languages';
import { createDiffView, type DiffController } from '../editor/diff';
import { extractSymbols } from '../markdown';
import { basename, dirname, fmtBytes, fmtDateTime, fmtShortTime } from '../util';
import { encodingLabel } from './StatusBar';
import { switchIconTheme } from './iconThemes';
import { ENCODINGS } from '../encodings';
import { BatchRenameDialog, BatchConvertDialog } from './BatchDialogs';
import { ExportDialog } from './ExportDialog';
import type { IconPackStoredMeta, DirCompareResult, DirCompareEntry } from '../types';

/* ======================= generic dialogs ======================= */

function UnsavedDialog({ m, app }: { m: Extract<ModalState, { type: 'unsaved' }>; app: AppApi }) {
  const answer = (v: string) => { app.S.modal = null; m.resolve(v); app.force(); };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); answer('cancel'); }
      else if (e.key === 'Enter') { const p = m.buttons.find((b) => b.primary); e.preventDefault(); e.stopPropagation(); answer(p ? p.value : m.buttons[0]?.value || 'cancel'); }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, []);
  return (
    <Modal title="" onClose={() => answer('cancel')} width={440}>
      <div class="confirm-msg">{m.message}</div>
      {m.detail && <div class="confirm-detail">{m.detail}</div>}
      <div class="modal-actions">
        {m.buttons.map((b) => (
          <button key={b.value} class={`vf-btn${b.primary ? ' primary' : ''}${b.danger ? ' danger' : ''}`} autofocus={!!b.primary} onClick={() => answer(b.value)}>{b.label}</button>
        ))}
      </div>
    </Modal>
  );
}

function PromptModal({ m, app }: { m: Extract<ModalState, { type: 'prompt' }>; app: AppApi }) {
  const [v, setV] = useState(m.value);
  const [err, setErr] = useState<string | null>(null);
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => { const el = ref.current; if (el) { el.focus(); if (m.selectStem) { const i = m.value.lastIndexOf('.'); if (i > 0) el.setSelectionRange(0, i); else el.select(); } else el.select(); } }, []);
  const submit = async () => {
    const e = m.validate ? m.validate(v) : null;
    if (e) { setErr(e); return; }
    try { await m.onConfirm(v); app.closeModal(); } catch (ex) { setErr(errorMessage(ex)); }
  };
  return (
    <Modal title={m.title} onClose={() => app.closeModal()} width={440}>
      {m.label && <div class="field-label">{m.label}</div>}
      <input ref={ref} class="text-input" value={v} placeholder={m.placeholder} spellcheck={false}
        onInput={(e) => { setV((e.target as HTMLInputElement).value); setErr(null); }}
        onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); void submit(); } }} />
      {err && <div class="field-error">{err}</div>}
      <div class="modal-actions">
        <div class="flex1" />
        <button class="vf-btn" onClick={() => app.closeModal()}>取消</button>
        <button class="vf-btn primary" onClick={() => void submit()} disabled={!v.trim()}>{m.confirmLabel || '确定'}</button>
      </div>
    </Modal>
  );
}

function ConfirmModal({ m, app }: { m: Extract<ModalState, { type: 'confirm' }>; app: AppApi }) {
  const answer = (v: string) => { if (app.S.modal === m) app.S.modal = null; m.resolve(v); app.force(); };
  return (
    <ConfirmDialog
      title={m.title} message={m.message} detail={m.detail} danger={m.danger}
      confirmLabel={m.confirmLabel || '确定'} cancelLabel={m.cancelLabel || '取消'}
      onConfirm={() => answer('confirm')} onCancel={() => answer('cancel')}
      extra={m.extra?.map((x) => ({ label: x.label, onClick: () => answer(x.value) }))}
    />
  );
}

function ErrorModal({ m, app }: { m: Extract<ModalState, { type: 'error' }>; app: AppApi }) {
  return (
    <ConfirmDialog title={m.title} message={m.message} detail={m.detail} confirmLabel="知道了" onConfirm={() => app.closeModal()} onCancel={() => app.closeModal()} />
  );
}

/* ======================= goto line ======================= */
function GotoLineDialog({ m, app }: { m: Extract<ModalState, { type: 'gotoLine' }>; app: AppApi }) {
  const [v, setV] = useState('');
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => { ref.current?.focus(); ref.current?.select(); }, []);
  const dlgGroup = app.groupById(m.groupId || app.S.activeGroup);
  const dlgTab = dlgGroup?.tabs[dlgGroup.activeTab];
  const dlgDoc = dlgTab && !dlgTab.diff ? app.S.docs.get(app.docKeyOfTab(dlgTab)) : null;
  const isGiant = !!(dlgDoc?.giant && dlgDoc.largeMode === 'giant');
  const go = () => {
    const g = app.groupById(m.groupId || app.S.activeGroup); if (!g) { app.closeModal(); return; }
    const parts = v.split(/[:,]/).map((x) => parseInt(x, 10));
    if (isGiant && dlgDoc?.giant) {
      const total = dlgDoc.giant.totalLines || 1;
      const line = Number.isFinite(parts[0]) ? Math.max(1, Math.min(total, parts[0])) : 1;
      const col = Number.isFinite(parts[1]) ? Math.max(1, parts[1]) : 1;
      app.focusGroup(g.id);
      app.giantGotoLine(dlgDoc, line, col - 1);
      app.closeModal();
      return;
    }
    const ctrl = app.getController(g.tabs[g.activeTab] ? app.docKeyOfTab(g.tabs[g.activeTab]) : '');
    if (!ctrl || ctrl.destroyed) { app.closeModal(); return; }
    const line = Number.isFinite(parts[0]) ? Math.max(1, Math.min(ctrl.view.state.doc.lines, parts[0])) : 1;
    const col = Number.isFinite(parts[1]) ? Math.max(1, parts[1]) : 1;
    app.focusGroup(g.id);
    ctrl.setCursor(line, col);
    ctrl.focus();
    app.closeModal();
  };
  const max = isGiant ? (dlgDoc?.giant?.totalLines || undefined) : (() => { const g = app.groupById(m.groupId || app.S.activeGroup); const t = g?.tabs[g.activeTab]; const d = t ? app.S.docs.get(app.docKeyOfTab(t)) : null; return d ? d.text.split('\n').length : undefined; })();
  return (
    <Modal title="转到行/列" onClose={() => app.closeModal()} width={380}>
      <div class="field-label">输入行号（可选冒号后跟列号，例如 42:8）{max ? ` · 共 ${max} 行` : ''}{isGiant ? ' · 只读分页将加载对应分页' : ''}</div>
      <input ref={ref} class="text-input" value={v} placeholder="行号 或 行:列" inputmode="numeric" spellcheck={false}
        onInput={(e) => setV((e.target as HTMLInputElement).value)}
        onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); go(); } }} />
      <div class="modal-actions"><div class="flex1" /><button class="vf-btn" onClick={() => app.closeModal()}>取消</button><button class="vf-btn primary" onClick={go} disabled={!v.trim()}>转到</button></div>
    </Modal>
  );
}

/* ======================= go to symbol ======================= */
function SymbolsDialog({ m, app }: { m: Extract<ModalState, { type: 'symbols' }>; app: AppApi }) {
  const g = app.groupById(m.groupId || app.S.activeGroup);
  const tab = g?.tabs[g.activeTab];
  const doc = tab && !tab.diff ? app.S.docs.get(app.docKeyOfTab(tab)) : null;
  const ctrl = doc ? app.getController(doc.key) : null;
  const [q, setQ] = useState('');
  const [idx, setIdx] = useState(0);
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => { ref.current?.focus(); }, []);
  const langId = doc ? app.langForDoc(doc).id : 'plaintext';
  const all = useMemo(() => {
    if (!doc) return [];
    const text = ctrl && !ctrl.destroyed ? ctrl.getText() : doc.text;
    return extractSymbols(text.slice(0, 2 * 1024 * 1024), langId);
  }, [doc?.key, langId]);
  const ql = q.trim().toLowerCase();
  const items = ql ? all.filter((s) => s.name.toLowerCase().includes(ql) || s.kind.includes(ql)) : all;
  useEffect(() => { setIdx(0); }, [q]);
  const jump = (line: number, col: number) => {
    if (!doc || !ctrl || ctrl.destroyed) { app.closeModal(); return; }
    app.focusGroup(g!.id);
    ctrl.setCursor(line, col);
    ctrl.focus();
    app.closeModal();
  };
  const kindLabel = (k: string) => k.startsWith('h') ? `标题 ${k.slice(1)}` : k === 'function' ? '函数' : k === 'method' ? '方法' : k === 'class' ? '类' : k === 'type' ? '类型' : k === 'constant' ? '常量' : k === 'property' ? '属性' : k;
  return (
    <Modal title={`转到符号 · ${doc?.name || ''}`} onClose={() => app.closeModal()} width={560} className="modal-top">
      <input ref={ref} class="text-input" placeholder="按名称筛选符号…" value={q} spellcheck={false}
        onInput={(e) => setQ((e.target as HTMLInputElement).value)}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown') { e.preventDefault(); setIdx((i) => Math.min(items.length - 1, i + 1)); }
          else if (e.key === 'ArrowUp') { e.preventDefault(); setIdx((i) => Math.max(0, i - 1)); }
          else if (e.key === 'Enter') { e.preventDefault(); const it = items[idx]; if (it) jump(it.line, it.column); }
        }} />
      <div class="sym-list">
        {items.length === 0 && <div class="sm-empty">{all.length === 0 ? '当前文件未识别到符号' : '没有匹配的符号'}</div>}
        {items.slice(0, 400).map((s, i) => (
          <button key={i} class={`sym-item${i === idx ? ' on' : ''}`} onMouseEnter={() => setIdx(i)} onClick={() => jump(s.line, s.column)}>
            <span class={`sym-kind k-${s.kind}`}>{kindLabel(s.kind)}</span>
            <span class="sym-name" style={{ paddingLeft: s.kind.startsWith('h') ? `${(Number(s.kind.slice(1)) - 1) * 10}px` : undefined }}>{s.name}</span>
            <span class="sym-line">:{s.line}</span>
          </button>
        ))}
      </div>
      <div class="modal-hint">{all.length} 个符号{items.length > 400 ? '（仅显示前 400 个）' : ''} · <kbd>↑</kbd><kbd>↓</kbd> 选择 · <kbd>Enter</kbd> 跳转</div>
    </Modal>
  );
}

/* ======================= file info ======================= */
function FileInfoDialog({ m, app }: { m: Extract<ModalState, { type: 'fileInfo' }>; app: AppApi }) {
  const [info, setInfo] = useState<{ exists: boolean; isDir: boolean; size: number; mtimeMs: number; readonly: boolean; image: boolean } | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [actual, setActual] = useState<number | null>(null);
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const st = await api.stat(m.path);
        if (cancelled) return;
        setInfo(st);
        try {
          const rb = await fetch(apiUrl('/api/file/raw') + '?' + new URLSearchParams({ path: m.path }).toString(), { headers: { Range: 'bytes=0-0' } });
          const cr = rb.headers.get('Content-Range');
          if (cr) { const mm = /\/(\d+)$/.exec(cr); if (mm) setActual(Number(mm[1])); }
        } catch { /* ignore */ }
      } catch (e) { if (!cancelled) setErr(errorMessage(e)); }
    })();
    return () => { cancelled = true; };
  }, [m.path]);
  const doc = [...app.S.docs.values()].find((d) => d.path === m.path);
  return (
    <Modal title="文件信息" onClose={() => app.closeModal()} width={520}>
      <div class="info-grid">
        <div class="info-row"><span>名称</span><b>{basename(m.path)}</b></div>
        <div class="info-row"><span>路径</span><b class="mono break">{m.path}</b></div>
        <div class="info-row"><span>位置</span><b class="mono break">{dirname(m.path)}</b></div>
        {err && <div class="info-row"><span>状态</span><b class="err">{err}</b></div>}
        {info && <>
          <div class="info-row"><span>类型</span><b>{info.isDir ? '文件夹' : info.image ? '图片' : doc?.pdf ? 'PDF 文档' : doc?.binary ? `二进制（${doc.mime}）` : '文本文件'}{doc && !doc.binary ? ` · ${app.langForDoc(doc).name}` : ''}</b></div>
          <div class="info-row"><span>大小</span><b>{fmtBytes(info.size)}{actual !== null && actual !== info.size ? `（实际 ${fmtBytes(actual)}）` : ''}</b></div>
          <div class="info-row"><span>修改时间</span><b>{fmtDateTime(info.mtimeMs)}</b></div>
          <div class="info-row"><span>权限</span><b>{info.readonly ? '只读' : '可读写'}</b></div>
        </>}
        {doc && !doc.binary && !doc.image && <>
          <div class="info-row"><span>编码 / 行尾</span><b>{encodingLabel(doc.encoding, doc.encodingName)}{doc.bom ? '（带 BOM）' : ''} · {doc.eol.toUpperCase()}</b></div>
          <div class="info-row"><span>缩进</span><b>{doc.insertSpaces ? `空格 × ${doc.tabSize}` : `制表符 × ${doc.tabSize}`}</b></div>
          <div class="info-row"><span>行数 / 字符</span><b>{doc.text.split('\n').length} 行 · {doc.text.length} 个 UTF-16 单元</b></div>
        </>}
        {doc && <div class="info-row"><span>状态</span><b>{doc.dirty ? '有未保存修改' : '已保存'}{doc.recoveredDraft ? ' · 已恢复草稿' : ''}</b></div>}
      </div>
      <div class="modal-actions">
        <button class="vf-btn" onClick={() => { void app.copyPath(m.path); }}><Icon name="copy" size={13} /> 复制路径</button>
        <button class="vf-btn" onClick={() => { app.closeModal(); void app.locateInTree(m.path); }}><Icon name="folder" size={13} /> 在资源管理器中显示</button>
        <div class="flex1" />
        <button class="vf-btn primary" onClick={() => app.closeModal()}>关闭</button>
      </div>
    </Modal>
  );
}

/* ======================= save as ======================= */
function SaveAsDialog({ m, app }: { m: Extract<ModalState, { type: 'saveAs' }>; app: AppApi }) {
  const d = app.S.docs.get(m.docKey);
  const init = d?.path ? dirname(d.path) : (app.S.lastOpenDir || app.S.treeRoot || '/');
  const [dir, setDir] = useState(init);
  const [name, setName] = useState(d?.name || 'Untitled.txt');
  const [entries, setEntries] = useState<{ name: string; path: string; kind: string }[]>([]);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [listErr, setListErr] = useState<string | null>(null);
  const [gotoPath, setGotoPath] = useState('');
  const [selIdx, setSelIdx] = useState(0);
  useEffect(() => {
    let cancelled = false;
    api.list(dir, false).then((r) => { if (!cancelled) { setEntries(r.entries.filter((e) => e.kind === 'dir')); setListErr(null); setSelIdx(0); } })
      .catch((e) => { if (!cancelled) { setEntries([]); setListErr(errorMessage(e)); } });
    return () => { cancelled = true; };
  }, [dir]);
  const segs = dir.split('/').filter(Boolean);
  const goUp = () => { if (dir !== '/') setDir(dirname(dir)); };
  const gotoDir = async () => {
    const p = gotoPath.trim().replace(/\/+$/, '') || '/';
    if (!p.startsWith('/')) { setErr('请输入绝对路径'); return; }
    try {
      const st = await api.stat(p);
      if (!st.exists || !st.isDir) { setListErr('目录不存在'); return; }
      setDir(p); setGotoPath(''); setErr(null);
    } catch (e) { setListErr(errorMessage(e)); }
  };
  const submit = async () => {
    const nm = name.trim();
    if (!nm || /[\/]/.test(nm)) { setErr('请输入有效的文件名（不能包含 /）'); return; }
    if (!d) { setErr('文档已关闭'); return; }
    setBusy(true); setErr(null);
    const target = (dir === '/' ? '' : dir) + '/' + nm;
    const ok = await app.saveDoc(d, { asPath: target, asName: nm, force: true });
    setBusy(false);
    if (ok) { app.S.lastOpenDir = dir; app.closeModal(); }
    else setErr('保存失败，请查看通知或重试');
  };
  return (
    <Modal title="另存为" onClose={() => app.closeModal()} width={560}>
      <div class="field-label">保存到目录</div>
      <div class="saveas-path">
        <button class="vf-btn" title="上一级" disabled={dir === '/'} onClick={goUp}><Icon name="arrowUp" size={13} /></button>
        <button class="vf-btn" title="主目录" onClick={() => setDir(app.S.root || '/')}><Icon name="home" size={13} /></button>
        <div class="saveas-crumbs">
          <button class="seg first" onClick={() => setDir('/')}>/</button>
          {segs.map((s, i) => <button key={i} class="seg" onClick={() => setDir('/' + segs.slice(0, i + 1).join('/'))}>{s}</button>)}
        </div>
      </div>
      <div class="saveas-goto">
        <input class="text-input sm" placeholder="或输入目录路径后回车，例如 /mnt/d/notes" value={gotoPath} spellcheck={false} autocomplete="off"
          onInput={(e) => { setGotoPath((e.target as HTMLInputElement).value); setListErr(null); }}
          onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); void gotoDir(); } }} />
      </div>
      <div class="saveas-list">
        {listErr && <div class="sm-empty">{listErr}</div>}
        {!listErr && entries.length === 0 && <div class="sm-empty">此目录下没有子文件夹</div>}
        {entries.map((e, i) => (
          <button key={e.path} class={`saveas-dir${i === selIdx ? ' on' : ''}`} onMouseEnter={() => setSelIdx(i)}
            onClick={(ev) => { if (ev.detail >= 2) setDir(e.path); else setSelIdx(i); }}>
            <FileIcon name={e.name} path={e.path} kind="dir" size={15} /><span>{e.name}</span>
          </button>
        ))}
      </div>
      <div class="field-label">文件名</div>
      <input class="text-input" value={name} spellcheck={false} autofocus
        onInput={(e) => { setName((e.target as HTMLInputElement).value); setErr(null); }}
        onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); void submit(); } }} />
      {err && <div class="field-error">{err}</div>}
      <div class="saveas-target">完整路径：<code>{dir === '/' ? '' : dir}/{name.trim()}</code></div>
      <div class="modal-actions">
        <div class="flex1" />
        <button class="vf-btn" onClick={() => app.closeModal()}>取消</button>
        <button class="vf-btn primary" onClick={() => void submit()} disabled={busy || !name.trim()}>{busy ? '保存中…' : '保存'}</button>
      </div>
    </Modal>
  );
}

/* ======================= notifications ======================= */
function NotificationsDialog({ app }: { app: AppApi }) {
  const S = app.S;
  return (
    <Modal title="通知中心" onClose={() => app.closeModal()} width={560}>
      {S.toasts.length === 0 ? <div class="sm-empty">暂无通知</div> : (
        <div class="notif-list">
          {S.toasts.map((t) => (
            <div key={t.id} class={`notif-item ${t.kind}`}>
              <Icon name={t.kind === 'success' ? 'check' : t.kind === 'error' ? 'error' : t.kind === 'warn' ? 'warn' : 'info'} size={15} />
              <div class="notif-main">
                <div class="notif-msg">{t.message}</div>
                {t.detail && <div class="notif-detail">{t.detail}</div>}
                <div class="notif-time">{fmtDateTime(t.createdAt)}</div>
              </div>
              {t.actionLabel && t.onAction && <button class="vf-btn" onClick={() => void t.onAction!()}>{t.actionLabel}</button>}
              <button class="ibtn" title="移除" onClick={() => app.closeToast(t.id)}><Icon name="close" size={12} /></button>
            </div>
          ))}
        </div>
      )}
      <div class="modal-actions">
        <button class="vf-btn" disabled={!S.toasts.length} onClick={() => { for (const t of [...S.toasts]) app.closeToast(t.id); }}>清空全部</button>
        <div class="flex1" />
        <button class="vf-btn primary" onClick={() => app.closeModal()}>关闭</button>
      </div>
    </Modal>
  );
}

/* ======================= trash ======================= */
function TrashDialog({ app }: { app: AppApi }) {
  const [items, setItems] = useState<import('../types').TrashItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState<string | null>(null);
  const [sel, setSel] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const load = async () => {
    try { const r = await api.trashList(); setItems(r.items); setErr(null); }
    catch (e) { setErr(errorMessage(e)); }
    setLoading(false); void app.updateTrashCount();
  };
  useEffect(() => { void load(); }, []);
  const restore = async (it: import('../types').TrashItem) => {
    setBusy(true);
    try {
      const r = await api.trashRestore(it.id, false, true);
      app.notify(`已还原到 ${r.path}`, 'success', { timeout: 2200 });
      await app.refreshDir(dirname(r.path));
      if (dirname(r.path) !== app.S.treeRoot) void app.refreshDir(dirname(r.path), { silent: true });
      await load();
    } catch (e) { app.notify(`还原失败：${errorMessage(e)}`, 'error'); }
    setBusy(false);
  };
  const permDelete = async (it: import('../types').TrashItem) => {
    app.openModal({ type: 'unsaved', message: `永久删除回收站中的“${it.name}”？`, detail: '此操作无法撤销。', buttons: [{ label: '永久删除', value: 'del', danger: true }, { label: '取消', value: 'cancel', primary: true }],
      resolve: async (v) => { if (v !== 'del') { app.openModal({ type: 'trash' }); return; } setBusy(true); try { await api.trashDelete(it.id); await load(); } catch (e) { app.notify(errorMessage(e), 'error'); } setBusy(false); app.openModal({ type: 'trash' }); } });
  };
  const emptyAll = () => {
    app.openModal({ type: 'unsaved', message: `清空回收站中的全部 ${items.length} 项？`, detail: '此操作无法撤销。', buttons: [{ label: '清空回收站', value: 'del', danger: true }, { label: '取消', value: 'cancel', primary: true }],
      resolve: async (v) => { app.openModal({ type: 'trash' }); if (v !== 'del') return; setBusy(true); try { await api.trashEmpty(); await load(); app.notify('回收站已清空', 'success', { timeout: 1800 }); } catch (e) { app.notify(errorMessage(e), 'error'); } setBusy(false); } });
  };
  return (
    <Modal title={`回收站${items.length ? `（${items.length}）` : ''}`} onClose={() => app.closeModal()} width={680}>
      {err && <div class="field-error">{err}</div>}
      {loading ? <div class="sm-empty">正在加载…</div> : items.length === 0 ? (
        <div class="trash-empty"><Icon name="trash" size={32} /><div>回收站是空的</div><span>删除的文件会先进入这里，可在保留期内还原</span></div>
      ) : (
        <div class="trash-list">
          {items.map((it) => (
            <div key={it.id} class={`trash-item${sel === it.id ? ' on' : ''}`} onClick={() => setSel(it.id)} onDblClick={() => void restore(it)}>
              <FileIcon name={it.name} path={it.originalPath} kind={it.isDir ? 'dir' : 'file'} size={16} />
              <div class="trash-main">
                <div class="trash-name">{it.name}</div>
                <div class="trash-path" title={it.originalPath}>原位置：{it.originalPath}</div>
                <div class="trash-meta">{fmtDateTime(it.deletedAt)} 删除 · {fmtBytes(it.size)}{it.isDir ? ' · 文件夹' : ''}</div>
              </div>
              <button class="vf-btn" disabled={busy} onClick={(e) => { e.stopPropagation(); void restore(it); }} title="还原到原位置（若已存在同名文件会自动改名）"><Icon name="undo" size={13} /> 还原</button>
              <button class="vf-btn danger" disabled={busy} onClick={(e) => { e.stopPropagation(); permDelete(it); }} title="永久删除"><Icon name="trash" size={13} /></button>
            </div>
          ))}
        </div>
      )}
      <div class="modal-actions">
        <button class="vf-btn danger" disabled={!items.length || busy} onClick={emptyAll}>清空回收站</button>
        <div class="flex1" />
        <span class="modal-hint">双击条目可快速还原{app.S.settings.trashRetentionDays ? ` · 保留 ${app.S.settings.trashRetentionDays} 天` : ''}</span>
        <button class="vf-btn primary" onClick={() => app.closeModal()}>关闭</button>
      </div>
    </Modal>
  );
}

/* ======================= history versions ======================= */
function HistoryDialog({ m, app }: { m: Extract<ModalState, { type: 'history' }>; app: AppApi }) {
  const [list, setList] = useState<import('../types').VersionItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState<string | null>(null);
  const [selId, setSelId] = useState<string | null>(null);
  const [preview, setPreview] = useState<{ id: string; text: string; binary: boolean } | null>(null);
  const [pLoading, setPLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const previewRef = useRef<HTMLPreElement>(null);
  const load = async () => {
    try { const r = await api.versions(m.path); setList(r.versions); setErr(null); if (!selId && r.versions[0]) { setSelId(r.versions[0].id); } }
    catch (e) { setErr(errorMessage(e)); }
    setLoading(false);
  };
  useEffect(() => { void load(); }, [m.path]);
  useEffect(() => {
    if (!selId) { setPreview(null); return; }
    let cancelled = false; setPLoading(true); setPreview(null);
    api.versionGet(m.path, selId).then((r) => { if (!cancelled) { setPreview({ id: selId, text: r.text, binary: r.binary }); setPLoading(false); } })
      .catch((e) => { if (!cancelled) { setErr(errorMessage(e)); setPLoading(false); } });
    return () => { cancelled = true; };
  }, [selId, m.path]);
  const currentText = () => {
    const d = [...app.S.docs.values()].find((x) => x.path === m.path);
    if (!d) return null;
    const ctrl = app.getController(d.key);
    if (ctrl && !ctrl.destroyed) return ctrl.getText();
    return d.text;
  };
  const doDiff = async () => {
    if (!selId) return;
    setBusy(true);
    try {
      const v = await api.versionGet(m.path, selId);
      let cur = currentText();
      const rightTitle = cur !== null ? '当前编辑器内容' : '当前磁盘内容';
      if (cur === null) {
        try { const r = await api.read(m.path); cur = r.text ?? ''; } catch { cur = ''; }
      }
      app.openModal({ type: 'diff', title: `${m.name} ↔ 历史版本`, leftTitle: `历史版本 ${fmtShortTime(v.id.length >= 13 ? Number(v.id) : Date.now())}`, rightTitle, left: v.text, right: cur ?? '', readOnly: false, path: m.path, allowSaveBack: true, allowRestore: true, restoreVersionId: selId });
    } catch (e) { app.notify(`读取版本失败：${errorMessage(e)}`, 'error'); }
    setBusy(false);
  };
  const restoreToEditor = async () => {
    if (!selId) return;
    const d = [...app.S.docs.values()].find((x) => x.path === m.path);
    if (!d) { app.notify('请先打开该文件再恢复到编辑器', 'info'); return; }
    try {
      const v = await api.versionGet(m.path, selId);
      await app.restoreVersionToEditor(d, v.text, selId);
      app.closeModal();
      app.notify('已恢复到编辑器（尚未保存，Ctrl+S 写入磁盘）', 'success', { timeout: 2600 });
    } catch (e) { app.notify(`恢复失败：${errorMessage(e)}`, 'error'); }
  };
  return (
    <Modal title={`历史版本 · ${m.name}`} onClose={() => app.closeModal()} width={860}>
      <div class="hist-wrap">
        <div class="hist-side">
          {err && <div class="field-error">{err}</div>}
          {loading ? <div class="sm-empty">正在加载…</div> : list.length === 0 ? (
            <div class="sm-empty">还没有历史版本<br /><span class="muted">每次保存时若内容有变化，会自动保留旧版本</span></div>
          ) : list.map((v) => (
            <button key={v.id} class={`hist-item${selId === v.id ? ' on' : ''}`} onClick={() => setSelId(v.id)} onDblClick={() => { setSelId(v.id); void doDiff(); }}>
              <Icon name="history" size={14} />
              <div class="hist-main">
                <span class="hist-time">{fmtShortTime(Number(v.createdAt) || Number(v.id) || v.createdAt)}</span>
                <span class="hist-meta">{fmtBytes(v.size)}</span>
              </div>
            </button>
          ))}
        </div>
        <div class="hist-main-pane">
          {pLoading ? <div class="sm-empty">正在读取…</div> : preview ? (
            preview.binary ? <div class="sm-empty">此版本为二进制内容，无法预览</div> : <pre class="hist-preview" ref={previewRef}>{preview.text.slice(0, 400000)}{preview.text.length > 400000 ? '\n…（仅预览前 400000 个字符）' : ''}</pre>
          ) : <div class="sm-empty">选择左侧版本以预览内容</div>}
        </div>
      </div>
      <div class="hist-foot">
        <span class="modal-hint">共 {list.length} 个版本 · 保留上限 {app.S.settings.historyKeep} 份 / {fmtBytes(app.S.settings.historyMaxBytes)}</span>
        <div class="flex1" />
        <button class="vf-btn" disabled={!selId || busy || !preview} onClick={() => void doDiff()}><Icon name="diff" size={13} /> 与当前内容对比</button>
        <button class="vf-btn primary" disabled={!selId || busy || !preview} onClick={() => void restoreToEditor()}><Icon name="history" size={13} /> 恢复到编辑器</button>
        <button class="vf-btn" onClick={() => app.closeModal()}>关闭</button>
      </div>
    </Modal>
  );
}

/* ======================= diff modal ======================= */
function DiffDialog({ m, app }: { m: Extract<ModalState, { type: 'diff' }>; app: AppApi }) {
  const hostRef = useRef<HTMLDivElement>(null);
  const ctrlRef = useRef<DiffController | null>(null);
  const [mode, setMode] = useState<'split' | 'unified'>('split');
  const [collapse, setCollapse] = useState(false);
  const [stats, setStats] = useState({ added: 0, removed: 0 });
  const [dirty, setDirty] = useState(false);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState<string | null>(null);
  const [swapped, setSwapped] = useState(false);
  const [resetNonce, setResetNonce] = useState(0);
  const readOnly = m.readOnly !== false && !m.allowSaveBack;
  const mergeEnabled = !readOnly && !swapped;
  const viewReadOnly = readOnly || swapped;

  useEffect(() => {
    const host = hostRef.current; if (!host) return;
    let disposed = false; let c: DiffController | null = null;
    setLoading(true); setErr(null);
    const leftText = swapped ? m.right : m.left; const rightText = swapped ? m.left : m.right;
    void createDiffView(host, {
      left: { title: m.leftTitle, text: leftText }, right: { title: m.rightTitle, text: rightText }, mode, collapseUnchanged: collapse,
      theme: app.S.theme, settings: app.S.settings, readOnly: viewReadOnly, mergeControls: mergeEnabled,
      onStats: (s) => { if (!disposed) setStats(s); },
      onRightChange: () => { if (!disposed) setDirty(true); },
    }).then((d) => {
      if (disposed) { d.destroy(); return; }
      c = d; ctrlRef.current = d; setLoading(false);
    }).catch((e) => { if (!disposed) { setErr(String(e)); setLoading(false); } });
    return () => { disposed = true; try { c?.destroy(); } catch { /* ignore */ } ctrlRef.current = null; };
  }, [mode, collapse, swapped, resetNonce, m.left, m.right, mergeEnabled, viewReadOnly]);

  const saveBack = async () => {
    const c = ctrlRef.current; if (!c) return;
    const text = swapped ? c.getLeftText() : c.getRightText();
    const targetPath = m.path || m.rightPath || null;
    let d = targetPath ? [...app.S.docs.values()].find((x) => x.path === targetPath) || null : app.activeDoc();
    try {
      if (!d && targetPath) {
        await app.openDoc(targetPath, { preview: false });
        d = [...app.S.docs.values()].find((x) => x.path === targetPath) || null;
        // wait for the editor to mount so the write-back goes through an undoable change
        for (let i = 0; i < 24 && d && !app.getController(d.key); i++) {
          await new Promise((r) => window.setTimeout(r, 25));
        }
      }
      if (!d) { app.notify('没有可写回的目标编辑器', 'warn', { timeout: 2000 }); return; }
      await app.restoreVersionToEditor(d, text, 'diff');
      const name = d.name;
      app.closeModal();
      app.notify(`已把合并结果写回「${name}」编辑器（尚未保存，Ctrl+S 写入磁盘）`, 'success', { timeout: 2800 });
    } catch (e) { app.notify(`写回编辑器失败：${errorMessage(e)}`, 'error'); }
  };

  const copyText = async (which: 'left' | 'right') => {
    const c = ctrlRef.current; if (!c) return;
    const t = which === 'left' ? c.getLeftText() : c.getRightText();
    try { await navigator.clipboard.writeText(t); app.notify('已复制', 'success', { timeout: 1200 }); } catch { app.notify('复制失败', 'error'); }
  };

  return (
    <Modal title={m.title} onClose={() => app.closeModal()} width={Math.min(1280, window.innerWidth - 32)} className="modal-diff">
      <div class="diff-modal">
        <div class="diff-toolbar">
          <span class="diff-side-label left">{swapped ? m.rightTitle : m.leftTitle}</span>
          <span class="diff-stat add" title="新增行">+{stats.added}</span>
          <span class="diff-stat del" title="删除行">−{stats.removed}</span>
          <span class="diff-side-label right">{swapped ? m.leftTitle : m.rightTitle}</span>
          {mergeEnabled && <span class="diff-merge-hint">{mode === 'split' ? '逐块合并：点击差异块间的 ← 采用左侧' : '逐块合并：点击差异块上的按钮'}</span>}
          <div class="sp" />
          {mergeEnabled && <button class="vf-btn" disabled={loading} title="把所有差异块替换为左侧内容" onClick={() => { if (ctrlRef.current?.applyAllLeft()) { app.notify('已将左侧所有差异块合并到右侧，可撤销 (Ctrl+Z)', 'success', { timeout: 2000 }); } else { app.notify('没有可合并的差异块', 'info', { timeout: 1400 }); } }}><Icon name="replace" size={13} /> 全部采用左侧</button>}
          {mergeEnabled && dirty && <button class="vf-btn" disabled={loading} title="重置右侧为初始内容" onClick={() => { setResetNonce((n) => n + 1); setDirty(false); }}><Icon name="refresh" size={13} /> 重置</button>}
          <button class="vf-btn" title="交换左右两侧" onClick={() => { setSwapped((v) => !v); setDirty(false); }}><Icon name="replace" size={13} /> 交换</button>
          <div class="segmented sm">
            <button class={mode === 'split' ? 'on' : ''} onClick={() => setMode('split')}>并排</button>
            <button class={mode === 'unified' ? 'on' : ''} onClick={() => setMode('unified')}>内联</button>
          </div>
          <label class="chk" title="折叠未变更的区块"><span class={`chkbox${collapse ? ' on' : ''}`} onClick={() => setCollapse((v) => !v)}>{collapse && <Icon name="check" size={10} />}</span><span onClick={() => setCollapse((v) => !v)}>折叠未变更</span></label>
        </div>
        <div class="diff-host-wrap">
          {loading && <div class="diff-loading"><span class="spinner" /> 正在计算差异…</div>}
          {err && <div class="editor-error">对比视图加载失败：{err}</div>}
          <div ref={hostRef} class="diff-host modal-host" />
        </div>
      </div>
      <div class="modal-actions diff-actions">
        <button class="vf-btn" onClick={() => ctrlRef.current?.prevChunk()}><Icon name="arrowUp" size={13} /> 上一处差异</button>
        <button class="vf-btn" onClick={() => ctrlRef.current?.nextChunk()}><Icon name="arrowDown" size={13} /> 下一处差异</button>
        <button class="vf-btn" onClick={() => void copyText(swapped ? 'right' : 'left')}><Icon name="copy" size={13} /> 复制左侧</button>
        <button class="vf-btn" onClick={() => void copyText(swapped ? 'left' : 'right')}><Icon name="copy" size={13} /> 复制右侧</button>
        <div class="flex1" />
        {m.allowSaveBack && <button class="vf-btn primary" disabled={!dirty && !m.allowRestore} onClick={() => void saveBack()} title="把合并结果写回编辑器（不直接覆盖磁盘，可撤销）">写回编辑器</button>}
        {m.allowRestore && m.restoreVersionId && (
          <button class="vf-btn primary" onClick={async () => {
            const d = [...app.S.docs.values()].find((x) => x.path === m.path);
            if (!d || !ctrlRef.current) { app.notify('请先打开该文件', 'info'); return; }
            await app.restoreVersionToEditor(d, ctrlRef.current.getLeftText(), m.restoreVersionId!);
            app.closeModal();
          }}>恢复到编辑器</button>
        )}
        <button class="vf-btn" onClick={() => app.closeModal()}>关闭</button>
      </div>
    </Modal>
  );
}

/* ======================= replace-all confirm ======================= */
function ReplaceAllDialog({ m, app }: { m: Extract<ModalState, { type: 'replaceAllConfirm' }>; app: AppApi }) {
  const st = app.S.search;
  const openMode = m.mode === 'open';
  return (
    <ConfirmDialog
      title={openMode ? '确认在已打开文件中全部替换' : '确认全部替换'} danger={openMode || m.openCount > 0}
      message={openMode
        ? <span>将在 <b>{m.files.length}</b> 个已打开文件中把 “<code>{st.query}</code>” 替换为 “<code>{st.replacement}</code>”，共 <b>{m.totalMatches}</b> 处匹配。仅修改编辑器内存中的内容（不写磁盘），替换后可撤销，请自行保存文件。</span>
        : <span>将在 <b>{m.files.length}</b> 个文件中把 “<code>{st.query}</code>” 替换为 “<code>{st.replacement}</code>”，共 <b>{m.totalMatches}</b> 处匹配。{m.openCount > 0 ? `其中 ${m.openCount} 个文件正打开在编辑器中（未保存的修改也会先写入内存）。` : ''}</span>}
      detail={<div class="rep-list">{m.files.slice(0, 12).map((f) => <div key={f.path} class="rep-item"><span class="mono ellip" title={f.path}>{f.path}</span><span class="rep-count">{f.count}</span>{f.openDirty && <span class="rep-badge">{openMode ? '未保存' : '已修改'}</span>}</div>)}{m.files.length > 12 && <div class="muted">…以及另外 {m.files.length - 12} 个文件</div>}{openMode ? null : <div class="muted" style={{ marginTop: '6px' }}>写盘前会自动为每个文件保留历史版本，可在「历史版本」中恢复。</div>}</div>}
      confirmLabel="全部替换"
      onConfirm={() => { app.closeModal(); m.onConfirm(); }}
      onCancel={() => app.closeModal()}
      extra={openMode ? undefined : [{ label: '仅替换已打开文件', onClick: () => {
        const open = m.files.filter((f) => app.S.docs.has(f.path) || [...app.S.docs.values()].some((d) => d.path === f.path));
        if (!open.length) { app.notify('没有已打开的匹配文件', 'info'); return; }
        if (!m.onConfirmOpen) { app.notify('没有已打开的匹配文件', 'info'); return; }
        app.closeModal(); m.onConfirmOpen(open);
      } }]}
    />
  );
}

/* ======================= encoding error ======================= */
function EncodingErrorDialog({ m, app }: { m: Extract<ModalState, { type: 'encodingError' }>; app: AppApi }) {
  const S = app.S;
  const g = app.groupById(m.groupId) || app.activeGroup();
  const tab = g.tabs[m.tabIndex];
  const doc = tab ? S.docs.get(app.docKeyOfTab(tab)) : null;
  const curEnc = doc?.encoding || 'utf-8';
  const [busy, setBusy] = useState(false);
  const saveAsUtf8 = async () => {
    if (!doc) return;
    setBusy(true);
    try {
      const ok = await app.saveDoc(doc, { force: true, noFormat: true });
      if (!ok) { /* handled */ }
    } finally { setBusy(false); }
    app.closeModal();
  };
  const pickOther = () => { app.closeModal(); app.openPicker('encoding', m.groupId, m.tabIndex); };
  return (
    <Modal title="无法用当前编码保存" onClose={() => app.closeModal()} width={480}>
      <div class="confirm-msg"><Icon name="warn" size={15} /> {m.message}</div>
      {m.char && (
        <div class="enc-char">
          <span>无法表示的字符：<code>{m.char.char}</code>（U+{m.char.codePoint.toString(16).toUpperCase().padStart(4, '0')}）</span>
          <span>位置：第 {m.char.line} 行，第 {m.char.column} 列</span>
        </div>
      )}
      <div class="confirm-detail">当前编码 <b>{encodingLabel(curEnc, doc?.encodingName)}</b> 不支持该字符。可以改用 UTF-8 保存，或把文件编码切换为 GB18030 等更宽的编码后重试（切换编码不会自动保存，请确认后再次按 Ctrl+S）。</div>
      <div class="modal-actions">
        <button class="vf-btn" onClick={pickOther}>更改编码…</button>
        <div class="flex1" />
        <button class="vf-btn" onClick={() => app.closeModal()}>取消</button>
        <button class="vf-btn primary" disabled={busy} onClick={() => void saveAsUtf8()}>以 UTF-8 保存</button>
      </div>
    </Modal>
  );
}

/* ======================= external conflict ======================= */
function ExternalConflictDialog({ m, app }: { m: Extract<ModalState, { type: 'externalConflict' }>; app: AppApi }) {
  const [busy, setBusy] = useState(false);
  const overwrite = async () => {
    setBusy(true);
    const ok = await app.saveDoc(app.S.docs.get(m.path) || app.S.docs.get(app.docKeyOfTab(app.groupById(m.groupId)!.tabs[m.tabIndex]))!, { force: true });
    setBusy(false);
    if (ok) app.closeModal();
  };
  const reload = async () => { setBusy(true); await app.reloadTabFromDisk(m.groupId, m.tabIndex, true); setBusy(false); app.closeModal(); };
  const compare = async () => {
    app.closeModal();
    const t = app.groupById(m.groupId)?.tabs[m.tabIndex];
    const key = t ? app.docKeyOfTab(t) : m.path;
    const d = app.S.docs.get(key) || app.S.docs.get(m.path);
    if (d) await app.compareWithDiskForDoc(d);
  };
  const d = app.S.docs.get(app.docKeyOfTab(app.groupById(m.groupId)!.tabs[m.tabIndex]));
  return (
    <Modal title="文件已被外部修改" onClose={() => app.closeModal()} width={480}>
      <div class="confirm-msg">磁盘上的“{basename(m.path)}”已被其他程序修改（{fmtDateTime(m.currentMtimeMs)}，{fmtBytes(m.size)}），而你当前编辑器中有未保存的更改。</div>
      <div class="confirm-detail">覆盖会丢弃磁盘上的外部更改（覆盖前会自动保留历史版本）；重新加载将丢弃编辑器中的修改。</div>
      <div class="modal-actions">
        <button class="vf-btn" disabled={busy || !d} onClick={() => void compare()}><Icon name="diff" size={13} /> 对比差异</button>
        <div class="flex1" />
        <button class="vf-btn" disabled={busy} onClick={() => void reload()}>重新加载（丢弃修改）</button>
        <button class="vf-btn primary" disabled={busy} onClick={() => void overwrite()}>覆盖保存</button>
      </div>
    </Modal>
  );
}

/* ======================= pickers ======================= */

function PickerModal({ m, app }: { m: Extract<ModalState, { type: 'picker' }>; app: AppApi }) {
  const S = app.S;
  const close = () => app.closeModal();
  const g = m.groupId ? app.groupById(m.groupId) || app.activeGroup() : app.activeGroup();
  const ti = m.tabIndex ?? g.activeTab;
  const tab = g.tabs[ti];
  const doc = tab && !tab.diff ? S.docs.get(app.docKeyOfTab(tab)) : null;
  const [customPacks, setCustomPacks] = useState<IconPackStoredMeta[]>([]);
  useEffect(() => {
    if (m.kind !== 'iconTheme') return;
    let alive = true;
    api.iconPacks().then((r) => { if (alive) setCustomPacks((r.packs || []).map((p) => ({ ...p, id: p.id.startsWith('custom:') ? p.id : `custom:${p.id}` }))); }).catch(() => {});
    return () => { alive = false; };
  }, [m.kind]);

  const wrap = (title: string, body: any, subtitle?: string, anchor: 'left' | 'right' | 'top' = 'top') => (
    <div class="picker-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) close(); }}>
      <div class="picker-floating">
        <PickerPopover title={title} subtitle={subtitle} searchable={true} sections={body.sections} value={body.value} onPick={body.onPick} onClose={close} footer={body.footer} anchor={anchor} width={body.width || 360} />
      </div>
    </div>
  );

  switch (m.kind as PickerKind) {
    case 'language': {
      const cur = doc ? (doc.languageOverride || app.langForDoc(doc, (doc.text.split('\n', 1)[0] || '')).id) : '';
      const list = LANG_LIST.map((l: LangInfo) => ({ id: l.id, name: l.name, desc: l.id === 'plaintext' ? '无高亮' : (l.exts?.slice(0, 4).map((e) => '.' + e).join(' ') || ''), section: 'lang' }));
      return wrap('更改语言模式', {
        value: cur, width: 420,
        sections: [{ label: '自动检测', items: [{ id: '__auto', name: '自动检测', desc: '按文件名 / 首行 / 扩展名识别' }] }, { label: `全部语言（${list.length}）`, items: list }],
        onPick: (id: string) => { app.setLanguageForTab(g.id, ti, id === '__auto' ? null : id); close(); },
      }, doc?.name);
    }
    case 'encoding': {
      const cur = doc?.encodingManual ? doc.encoding : 'auto';
      const isGiantDoc = !!(doc?.giant && doc.largeMode === 'giant');
      if (isGiantDoc) {
        return wrap('更改文件编码', {
          value: cur, width: 420,
          sections: [{ label: '编码（重新读取当前分页）', items: ENCODINGS.map((e) => ({ id: e.id, name: e.name, desc: e.desc })) }],
          onPick: (id: string) => { close(); if (doc) void app.giantSetEncoding(doc, id); },
          footer: `当前读取编码：${encodingLabel(doc?.encoding, doc?.encodingName)}。只读分页文件切换编码后会按新编码重新读取当前分页；文件本身不会被修改。`,
        }, doc?.name);
      }
      return wrap('更改文件编码', {
        value: cur, width: 420,
        sections: [{ label: '编码', items: ENCODINGS.map((e) => ({ id: e.id, name: e.name, desc: e.desc })) }],
        onPick: (id: string) => { close(); void app.setEncodingForTab(g.id, ti, id, false); },
        footer: `当前读取编码：${encodingLabel(doc?.encoding, doc?.encodingName)}。选择后仅更改保存编码，不会重新解码；如需按新编码重新读取，请在状态栏编码菜单或命令面板使用“重新打开并解码”。`,
      }, doc?.name);
    }
    case 'eol': {
      return wrap('更改行尾序列', {
        value: doc?.eol || 'lf', width: 320,
        sections: [{ label: '行尾序列', items: [
          { id: 'lf', name: 'LF', desc: '\\n · Linux / macOS / NAS' }, { id: 'crlf', name: 'CRLF', desc: '\\r\\n · Windows' }, { id: 'cr', name: 'CR', desc: '\\r · 旧版 Mac' },
        ] }],
        onPick: (id: string) => { app.setEolForTab(g.id, ti, id as any); close(); },
      }, doc?.name);
    }
    case 'indent': {
      const cur = doc ? `${doc.insertSpaces ? 'spaces' : 'tabs'}:${doc.tabSize}` : 'spaces:4';
      const items: any[] = [];
      for (const sp of [2, 4, 8]) items.push({ id: `spaces:${sp}`, name: `空格: ${sp}`, desc: `每级缩进 ${sp} 个空格` });
      for (const sp of [2, 4, 8]) items.push({ id: `tabs:${sp}`, name: `制表符: ${sp}`, desc: `每级缩进 1 个制表符（显示宽度 ${sp}）` });
      return wrap('选择缩进', {
        value: cur, width: 320,
        sections: [{ label: '缩进方式', items }],
        onPick: (id: string) => { const [k, n] = id.split(':'); app.setIndentForTab(g.id, ti, Number(n), k === 'spaces'); close(); },
      }, doc?.name);
    }
    case 'theme': {
      const all = withCustomThemes(S.settings.customThemes || []);
      const dark = all.filter((t) => t.type === 'dark').map((t) => ({ id: t.id, name: t.name, desc: t.id === S.settings.darkTheme ? '当前暗色' : undefined }));
      const light = all.filter((t) => t.type === 'light').map((t) => ({ id: t.id, name: t.name, desc: t.id === S.settings.lightTheme ? '当前亮色' : undefined }));
      return wrap('首选项：颜色主题', {
        value: S.theme.id, width: 400,
        sections: [{ label: `暗色主题（${dark.length}）`, items: dark }, { label: `亮色主题（${light.length}）`, items: light }],
        onPick: (id: string) => { close(); app.setTheme(id); },
      });
    }
    case 'iconTheme': {
      const custom = customPacks.map((p) => ({ id: p.id, name: p.name, desc: `${p.icons} 图标 · 用户导入` }));
      return wrap('首选项：文件图标主题', {
        value: S.settings.fileIconTheme, width: 380,
        sections: [
          { label: '文件图标主题', items: [
            ...ICON_PACK_META.map((p, i) => ({ id: p.id, name: p.label, desc: `${p.icons} 图标${i === 0 ? ' · 默认' : ''}` })),
            { id: 'none', name: '无（单色线性图标）', desc: '零额外体积' },
          ] },
          ...(custom.length ? [{ label: `已导入的图标包（${custom.length}）`, items: custom }] : []),
          { label: '导入', items: [{ id: '__import', name: '导入图标主题包（.vsix / .zip）…', desc: '在 外观设置 中选择文件并导入' }] },
        ],
        onPick: (id: string) => {
          close();
          if (id === '__import') { S.settingsTab = 'appearance'; app.openModal({ type: 'settings', tab: 'appearance' }); return; }
          switchIconTheme(app, id);
        },
      });
    }
    case 'layout': {
      const pick = (fn: () => void) => { close(); fn(); };
      return (
        <div class="picker-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) close(); }}>
          <div class="picker-floating">
            <div class="layout-menu">
              <div class="lm-title">编辑器布局</div>
              <button class="lm-item" onClick={() => pick(() => app.splitEditor(S.activeGroup, 'row'))}><Icon name="splitRight" size={16} /><span>向右拆分编辑器</span><kbd>Ctrl+\</kbd></button>
              <button class="lm-item" onClick={() => pick(() => app.splitEditor(S.activeGroup, 'column'))}><Icon name="splitDown" size={16} /><span>向下拆分编辑器</span></button>
              <div class="vm-sep" />
              <button class="lm-item" onClick={() => pick(() => app.presetLayout('rows'))}><span class="lm-ic">▤</span><span>两行（上下）</span></button>
              <button class="lm-item" onClick={() => pick(() => app.presetLayout('cols'))}><span class="lm-ic">▥</span><span>两列（左右）</span></button>
              <button class="lm-item" onClick={() => pick(() => app.presetLayout('grid'))}><span class="lm-ic">▦</span><span>四宫格（2×2）</span></button>
              <div class="vm-sep" />
              <button class="lm-item" onClick={() => pick(() => app.mergeAllGroups())} disabled={S.groups.length < 2}><span class="lm-ic">▣</span><span>合并所有编辑器组</span></button>
              <button class="lm-item" onClick={() => pick(() => { app.presetLayout('resetSizes'); app.S.sidebarWidth = 248; app.S.previewWidth = 0.4; app.refreshTree; app.force(); })}><span class="lm-ic">↺</span><span>重置布局尺寸</span></button>
              <div class="lm-foot">当前 {S.groups.length} 个编辑器组 · 拖动编辑器之间的分隔条可调整大小，双击复位</div>
            </div>
          </div>
        </div>
      );
    }
    case 'tabOverflow':
    default:
      return wrap('标签溢出行为', { value: 'scroll', width: 280, sections: [{ label: '当标签过多时', items: [{ id: 'scroll', name: '横向滚动', desc: '单行，可滚轮横向滚动' }] }], onPick: () => { close(); } });
  }
}

/* ======================= lazy heavy modals ======================= */
function LazySettingsModal({ m, app }: { m: Extract<ModalState, { type: 'settings' }>; app: AppApi }) {
  const [Comp, setComp] = useState<any>(null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    import('./SettingsModal').then((mod) => { if (alive) setComp(() => mod.SettingsModal); }).catch((e) => { if (alive) setErr(String(e)); });
    return () => { alive = false; };
  }, []);
  if (Comp) return <Comp m={m} app={app} />;
  return (
    <Modal title="设置" onClose={() => app.closeModal()} width={Math.min(980, window.innerWidth - 24)} className="modal-settings">
      <div class="lazy-modal-loading">{err ? `设置加载失败：${err}` : <><span class="spinner sm" /> 正在加载设置…</>}</div>
    </Modal>
  );
}

function LazyThemeEditorModal({ app }: { app: AppApi }) {
  const [Comp, setComp] = useState<any>(null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    import('./ThemeEditorModal').then((mod) => { if (alive) setComp(() => mod.ThemeEditorModal); }).catch((e) => { if (alive) setErr(String(e)); });
    return () => { alive = false; };
  }, []);
  if (Comp) return <Comp app={app} />;
  return (
    <Modal title="新建自定义主题" onClose={() => app.closeModal()} width={780}>
      <div class="lazy-modal-loading">{err ? `主题编辑器加载失败：${err}` : <><span class="spinner sm" /> 正在加载主题编辑器…</>}</div>
    </Modal>
  );
}

/* ======================= folder compare ======================= */
function FolderDiffDialog({ m, app }: { m: Extract<ModalState, { type: 'folderDiff' }>; app: AppApi }) {
  const [left, setLeft] = useState(m.left);
  const [right, setRight] = useState(m.right);
  const [res, setRes] = useState<DirCompareResult | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<'all' | 'changed'>('all');
  const runId = useRef(0);
  const load = (l: string, r: string) => {
    const id = ++runId.current;
    setLoading(true); setErr(null); setRes(null);
    api.compareDirs(l, r).then((d) => { if (id === runId.current) { setRes(d); setLoading(false); } })
      .catch((e) => { if (id === runId.current) { setErr(errorMessage(e)); setLoading(false); } });
  };
  useEffect(() => { load(left, right); }, [left, right]);

  const entries = useMemo(() => {
    const list = (res?.entries || []).slice();
    if (filter === 'changed') return list.filter((e) => e.status === 'different' || e.status === 'type').sort((a, b) => a.rel.localeCompare(b.rel));
    list.sort((a, b) => {
      const rank = (s: DirCompareEntry['status']) => s === 'different' ? 0 : s === 'type' ? 1 : s === 'added' ? 2 : 3;
      return rank(a.status) - rank(b.status) || a.rel.localeCompare(b.rel);
    });
    return list;
  }, [res, filter]);

  const openEntry = (e: DirCompareEntry) => {
    if (e.status === 'different' && e.leftPath && e.rightPath) { void app.compareFiles(e.leftPath, e.rightPath); return; }
    const isDir = !!(e.leftIsDir || e.rightIsDir);
    if (isDir) {
      const p = e.leftPath || e.rightPath;
      if (p) { app.openFolderAsRoot(p); app.closeModal(); }
      return;
    }
    const p = e.status === 'removed' ? (e.leftPath || e.rightPath) : (e.rightPath || e.leftPath);
    if (p) { app.closeModal(); void app.openDoc(p, { preview: false }); }
  };

  const badge = (s: DirCompareEntry['status']) => s === 'different' ? '内容不同' : s === 'type' ? '类型不同' : s === 'added' ? '右侧独有' : '左侧独有';
  const counts = res?.counts;
  return (
    <Modal title="文件夹对比" onClose={() => app.closeModal()} width={Math.min(900, window.innerWidth - 24)} className="modal-folderdiff">
      <div class="fd-head">
        <div class="fd-paths">
          <div class="fd-path"><span class="fd-tag left">左</span><span class="mono break" title={left}>{left}</span></div>
          <div class="fd-path"><span class="fd-tag right">右</span><span class="mono break" title={right}>{right}</span></div>
        </div>
        <div class="set-inline-btns">
          <button class="vf-btn" title="交换左右文件夹" onClick={() => { const l = left; setLeft(right); setRight(l); }}><Icon name="swap" size={13} /> 交换左右</button>
          <button class="vf-btn" onClick={() => load(left, right)} disabled={loading}><Icon name="refresh" size={13} /> 重新比较</button>
          <button class="vf-btn" onClick={() => setFilter(filter === 'all' ? 'changed' : 'all')}>{filter === 'all' ? '仅看内容不同' : '显示全部差异'}</button>
        </div>
      </div>
      {counts && (
        <div class="fd-counts">
          <span class="fd-count bad"><b>{counts.different}</b> 差异</span>
          <span class="fd-count add"><b>{counts.added}</b> 右侧独有</span>
          <span class="fd-count del"><b>{counts.removed}</b> 左侧独有</span>
          <span class="fd-count"><b>{counts.same}</b> 相同</span>
          {res?.truncated && <span class="fd-warn"><Icon name="warn" size={12} /> 条目过多，结果已截断</span>}
        </div>
      )}
      <div class="fd-list">
        {loading && <div class="fd-empty"><span class="spinner sm" /> 正在对比文件夹内容（同名文件会按内容校验）…</div>}
        {err && !loading && <div class="fd-empty err"><Icon name="warn" size={14} /> 对比失败：{err}</div>}
        {!loading && !err && res && entries.length === 0 && <div class="fd-empty"><Icon name="check" size={14} /> 两个文件夹内容完全一致</div>}
        {!loading && !err && entries.map((e) => {
          const isDir = !!(e.leftIsDir || e.rightIsDir);
          const clickable = e.status === 'different' || !!e.leftPath || !!e.rightPath;
          return (
            <button key={e.rel} class={`fd-row st-${e.status}`} title={e.status === 'different' ? '点击对比两个文件的内容' : '点击打开对应文件/文件夹'} onClick={() => openEntry(e)} disabled={!clickable}>
              <FileIcon name={basename(e.rel)} path={e.rel} size={15} />
              <span class="fd-rel mono" title={e.rel}>{e.rel}{isDir ? '/' : ''}</span>
              <span class={`fd-badge ${e.status}`}>{badge(e.status)}</span>
              <span class="fd-size">
                {e.status === 'different' || e.status === 'type'
                  ? <>{fmtBytes(e.leftSize ?? 0)} → {fmtBytes(e.rightSize ?? 0)}</>
                  : e.status === 'removed' ? fmtBytes(e.leftSize ?? 0) : fmtBytes(e.rightSize ?? 0)}
              </span>
            </button>
          );
        })}
      </div>
      <div class="modal-actions">
        <span class="modal-hint">点击「内容不同」的文件可直接并排对比并保存修改；目录差异已展开到文件级别（跳过 node_modules、.git 等）。</span>
        <div class="flex1" />
        <button class="vf-btn" onClick={() => app.closeModal()}>关闭</button>
      </div>
    </Modal>
  );
}

/* ======================= markdown issues ======================= */
function MarkdownIssuesDialog({ m, app }: { m: Extract<ModalState, { type: 'markdownIssues' }>; app: AppApi }) {
  const jump = (line: number, col: number) => {
    const d = app.activeDoc();
    if (d) {
      app.closeModal();
      void app.revealLocation(d.path || d.key, line, col);
    } else app.closeModal();
  };
  const errors = m.items.filter((i) => i.severity === 'error').length;
  const warns = m.items.filter((i) => i.severity === 'warn').length;
  return (
    <Modal title={m.title} onClose={() => app.closeModal()} width={Math.min(720, window.innerWidth - 24)} className="modal-mdissues">
      <div class="mdi-summary">
        {errors > 0 && <span class="fd-count bad"><b>{errors}</b> 错误</span>}
        {warns > 0 && <span class="fd-count warn"><b>{warns}</b> 警告</span>}
        {m.items.length - errors - warns > 0 && <span class="fd-count"><b>{m.items.length - errors - warns}</b> 提示</span>}
        <span class="muted">点击条目可跳到对应行，检查本地文件路径、同文件锚点与引用链接标签</span>
      </div>
      <div class="fd-list mdi-list">
        {m.items.length === 0 && <div class="fd-empty"><Icon name="check" size={14} /> 没有发现问题</div>}
        {m.items.map((it, i) => (
          <button key={`${it.line}:${it.column}:${i}`} class={`mdi-row sev-${it.severity}`} title={`跳到第 ${it.line} 行第 ${it.column} 列`} onClick={() => jump(it.line, it.column)}>
            <span class="mdi-ic"><Icon name={it.severity === 'error' ? 'error' : it.severity === 'warn' ? 'warn' : 'info'} size={14} /></span>
            <span class="mdi-main">
              <span class="mdi-msg">{it.message}</span>
              {it.text && <span class="mdi-text mono">{it.text}</span>}
            </span>
            <span class="mdi-pos">{it.line}:{it.column}</span>
          </button>
        ))}
      </div>
      <div class="modal-actions">
        <div class="flex1" />
        <button class="vf-btn primary" onClick={() => app.closeModal()}>关闭</button>
      </div>
    </Modal>
  );
}

/* ======================= exported dispatcher ======================= */
export function ModalHost({ app }: { app: AppApi }) {
  const m = app.S.modal;
  if (!m) return null;
  switch (m.type) {
    case 'unsaved': return <UnsavedDialog m={m} app={app} />;
    case 'confirm': return <ConfirmModal m={m} app={app} />;
    case 'prompt': return <PromptModal m={m} app={app} />;
    case 'error': return <ErrorModal m={m} app={app} />;
    case 'gotoLine': return <GotoLineDialog m={m} app={app} />;
    case 'symbols': return <SymbolsDialog m={m} app={app} />;
    case 'fileInfo': return <FileInfoDialog m={m} app={app} />;
    case 'saveAs': return <SaveAsDialog m={m} app={app} />;
    case 'exportDoc': return <ExportDialog m={m} app={app} />;
    case 'notifications': return <NotificationsDialog app={app} />;
    case 'trash': return <TrashDialog app={app} />;
    case 'history': return <HistoryDialog m={m} app={app} />;
    case 'diff': return <DiffDialog m={m} app={app} />;
    case 'replaceAllConfirm': return <ReplaceAllDialog m={m} app={app} />;
    case 'encodingError': return <EncodingErrorDialog m={m} app={app} />;
    case 'externalConflict': return <ExternalConflictDialog m={m} app={app} />;
    case 'picker': return <PickerModal m={m} app={app} />;
    case 'batchRename': return <BatchRenameDialog m={m} app={app} />;
    case 'batchConvert': return <BatchConvertDialog m={m} app={app} />;
    case 'settings': return <LazySettingsModal m={m} app={app} />;
    case 'folderDiff': return <FolderDiffDialog m={m} app={app} />;
    case 'markdownIssues': return <MarkdownIssuesDialog m={m} app={app} />;
    case 'themeEditor': return <LazyThemeEditorModal app={app} />;
    default: return null;
  }
}
