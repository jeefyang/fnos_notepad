import { useMemo, useState } from 'preact/hooks';
import type { AppApi } from '../state';
import type { ModalState } from '../commands';
import type { Eol } from '../types';
import { Modal } from './common';
import { errorMessage } from '../api';
import { basename, dirname } from '../util';
import { ENCODINGS } from '../encodings';
import { computeBatchRename, type BatchConvertItem, type BatchRenameRow } from '../batchOps';

const STATUS_LABEL: Record<BatchRenameRow['status'], string> = {
  ok: '重命名', unchanged: '不变', invalid: '无效', duplicate: '重复', conflict: '冲突', empty: '空名称',
};

export function BatchRenameDialog({ m, app }: { m: Extract<ModalState, { type: 'batchRename' }>; app: AppApi }) {
  const [mode, setMode] = useState<'replace' | 'template'>('replace');
  const [find, setFind] = useState('');
  const [replace, setReplace] = useState('');
  const [regex, setRegex] = useState(false);
  const [caseSensitive, setCaseSensitive] = useState(true);
  const [template, setTemplate] = useState('{name}_{n}{ext}');
  const [start, setStart] = useState(1);
  const [pad, setPad] = useState(2);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const existingByDir = useMemo(() => {
    const map = new Map<string, string[]>();
    for (const p of m.paths) {
      const dir = dirname(p);
      if (map.has(dir)) continue;
      const entries = app.S.tree.get(dir);
      map.set(dir, entries ? entries.map((e) => e.name) : []);
    }
    return map;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [m.paths, app.S.treeTick]);

  const plan = useMemo(
    () => computeBatchRename(m.paths, { mode, find, replace, regex, caseSensitive, template, start, pad }, existingByDir),
    [m.paths, mode, find, replace, regex, caseSensitive, template, start, pad, existingByDir],
  );
  const shown = plan.rows.slice(0, 300);
  const errors = plan.rows.filter((r) => r.status === 'invalid' || r.status === 'duplicate' || r.status === 'conflict' || r.status === 'empty').length;

  const submit = async () => {
    if (busy || plan.hasErrors || !plan.okCount) return;
    setBusy(true); setErr(null);
    try {
      const res = await app.batchRename(plan.rows.filter((r) => r.status === 'ok').map((r) => ({ from: r.path, toName: r.newName })));
      app.closeModal();
      if (!res.errors.length) app.notify(`已重命名 ${res.renamed} 项`, 'success', { timeout: 1800 });
      else app.notify(res.renamed ? `已重命名 ${res.renamed} 项，${res.errors.length} 项失败` : '重命名失败', res.renamed ? 'warn' : 'error', { detail: res.errors.join('\n'), timeout: 8000 });
    } catch (e) {
      setErr(errorMessage(e));
      setBusy(false);
    }
  };

  return (
    <Modal title={`批量重命名（${m.paths.length} 项）`} onClose={() => { if (!busy) app.closeModal(); }} width={820} className="modal-batch">
      <div class="batch-dialog">
        <div class="batch-top">
          <div class="segmented sm">
            <button class={mode === 'replace' ? 'on' : ''} onClick={() => setMode('replace')}>查找替换</button>
            <button class={mode === 'template' ? 'on' : ''} onClick={() => setMode('template')}>模板序号</button>
          </div>
          <span class="modal-hint">仅修改名称，不移动所在目录；执行时采用两阶段改名，可安全处理名称互换</span>
        </div>
        {mode === 'replace' ? (
          <>
            <div class="batch-grid two">
              <label class="batch-field">
                <span class="field-label">查找内容</span>
                <input class="text-input" value={find} placeholder="输入要替换的文本" spellcheck={false} autofocus
                  onInput={(e) => { setFind((e.currentTarget as HTMLInputElement).value); setErr(null); }} />
              </label>
              <label class="batch-field">
                <span class="field-label">替换为</span>
                <input class="text-input" value={replace} placeholder="留空表示删除匹配内容" spellcheck={false}
                  onInput={(e) => { setReplace((e.currentTarget as HTMLInputElement).value); setErr(null); }} />
              </label>
            </div>
            <div class="batch-opts">
              <label class="chk"><span class={`chkbox${caseSensitive ? ' on' : ''}`} onClick={() => setCaseSensitive((v) => !v)}>{caseSensitive && <span>✓</span>}</span><span>区分大小写</span></label>
              <label class="chk"><span class={`chkbox${regex ? ' on' : ''}`} onClick={() => setRegex((v) => !v)}>{regex && <span>✓</span>}</span><span>正则表达式</span></label>
              <span class="modal-hint">{regex ? '支持分组引用，如 $1、$2' : '替换内容按字面量处理，不解析 $ 符号'}</span>
            </div>
          </>
        ) : (
          <>
            <div class="batch-grid three">
              <label class="batch-field grow">
                <span class="field-label">名称模板</span>
                <input class="text-input" value={template} placeholder="{name}_{n}{ext}" spellcheck={false} autofocus
                  onInput={(e) => { setTemplate((e.currentTarget as HTMLInputElement).value); setErr(null); }} />
              </label>
              <label class="batch-field">
                <span class="field-label">起始序号</span>
                <input class="text-input" type="number" value={start} min={0}
                  onInput={(e) => { const n = parseInt((e.currentTarget as HTMLInputElement).value, 10); setStart(Number.isFinite(n) ? n : 1); }} />
              </label>
              <label class="batch-field">
                <span class="field-label">补零位数</span>
                <select class="set-select batch-select" value={pad} onChange={(e) => setPad(parseInt((e.currentTarget as HTMLSelectElement).value, 10) || 1)}>
                  {[1, 2, 3, 4, 5, 6].map((n) => <option key={n} value={n}>{n} 位{n > 1 ? '（不足补 0）' : ''}</option>)}
                </select>
              </label>
            </div>
            <div class="batch-opts">
              <span class="modal-hint"><code>{'{name}'}</code> 原文件名（目录为完整名称）· <code>{'{ext}'}</code> 扩展名（含点）· <code>{'{n}'}</code> 递增序号</span>
            </div>
          </>
        )}

        <div class="batch-summary">
          {plan.error ? <span class="batch-err-text">{plan.error}</span> : (
            <>
              <span>共 {plan.rows.length} 项，<b>{plan.okCount}</b> 项将被重命名</span>
              {errors > 0 && <span class="batch-err-text">{errors} 项存在冲突或错误，请先修正</span>}
            </>
          )}
        </div>
        <div class="batch-preview" role="table" aria-label="重命名预览">
          <div class="batch-prow head"><span>原名称</span><span>新名称</span><span>状态</span></div>
          {shown.map((r) => (
            <div key={r.path} class={`batch-prow is-${r.status}`} role="row">
              <span class="mono ellip" title={r.path}>{r.oldName}</span>
              <span class="mono ellip" title={r.newName}>{r.newName || <span class="muted">（空）</span>}</span>
              <span class={`batch-st is-${r.status}`} title={r.message}>{r.status === 'ok' || r.status === 'unchanged' ? STATUS_LABEL[r.status] : (r.message || STATUS_LABEL[r.status])}</span>
            </div>
          ))}
          {plan.rows.length > shown.length && <div class="batch-more muted">…以及另外 {plan.rows.length - shown.length} 项（仅预览前 {shown.length} 项）</div>}
        </div>
        {err && <div class="field-error">{err}</div>}
        <div class="modal-actions">
          <button class="vf-btn" disabled={busy} onClick={() => app.closeModal()}>取消</button>
          <button class="vf-btn primary" disabled={busy || plan.hasErrors || !!plan.error || plan.okCount === 0} onClick={() => void submit()}>
            {busy ? '正在重命名…' : `执行重命名（${plan.okCount}）`}
          </button>
        </div>
      </div>
    </Modal>
  );
}

export function BatchConvertDialog({ m, app }: { m: Extract<ModalState, { type: 'batchConvert' }>; app: AppApi }) {
  const [enc, setEnc] = useState('');
  const [eol, setEol] = useState('');
  const [bom, setBom] = useState<'keep' | 'yes' | 'no'>('keep');
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState({ done: 0, total: m.paths.length });
  const [results, setResults] = useState<BatchConvertItem[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const canRun = !busy && !results && (!!enc || !!eol || bom !== 'keep');
  const utf16 = enc === 'utf-16le' || enc === 'utf-16be';
  const bomSupported = !enc || enc === 'utf-8' || enc === 'utf-8-bom' || utf16;

  const run = async () => {
    if (!canRun) return;
    setBusy(true); setErr(null); setProgress({ done: 0, total: m.paths.length });
    try {
      const r = await app.batchConvertFiles(m.paths, { encoding: enc || null, eol: (eol || null) as Eol | null, bom: bomSupported ? bom : 'keep' }, (done, total) => setProgress({ done, total }));
      setResults(r);
    } catch (e) { setErr(errorMessage(e)); }
    setBusy(false);
  };

  const counts = results ? {
    ok: results.filter((r) => r.status === 'ok').length,
    skipped: results.filter((r) => r.status === 'skipped').length,
    failed: results.filter((r) => r.status === 'failed').length,
  } : null;

  return (
    <Modal title={`批量转换编码 / 换行符（${m.paths.length} 个文件）`} onClose={() => { if (!busy) app.closeModal(); }} width={760} className="modal-batch">
      <div class="batch-dialog">
        <div class="batch-file-list">
          {m.paths.slice(0, 8).map((p) => <span key={p} class="batch-file-chip mono" title={p}>{basename(p)}</span>)}
          {m.paths.length > 8 && <span class="muted">…以及另外 {m.paths.length - 8} 个文件</span>}
        </div>
        <div class="batch-grid three">
          <label class="batch-field">
            <span class="field-label">目标编码</span>
            <select class="set-select batch-select" value={enc} disabled={busy || !!results} onChange={(e) => setEnc((e.currentTarget as HTMLSelectElement).value)}>
              <option value="">保持原编码</option>
              {ENCODINGS.filter((e) => e.id !== 'auto').map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}
            </select>
          </label>
          <label class="batch-field">
            <span class="field-label">换行符</span>
            <select class="set-select batch-select" value={eol} disabled={busy || !!results} onChange={(e) => setEol((e.currentTarget as HTMLSelectElement).value)}>
              <option value="">保持原换行</option>
              <option value="lf">LF（\n）</option>
              <option value="crlf">CRLF（\r\n）</option>
              <option value="cr">CR（\r）</option>
            </select>
          </label>
          <label class="batch-field">
            <span class="field-label">BOM</span>
            <select class="set-select batch-select" value={bomSupported ? bom : 'keep'} disabled={busy || !!results || utf16 || !bomSupported} title={!bomSupported ? '所选编码不支持 BOM' : undefined} onChange={(e) => setBom((e.currentTarget as HTMLSelectElement).value as 'keep' | 'yes' | 'no')}>
              <option value="keep">保持原样</option>
              <option value="yes">添加 BOM</option>
              <option value="no">移除 BOM</option>
            </select>
          </label>
        </div>
        {utf16 && <div class="batch-opts"><span class="modal-hint">UTF-16 保存时总是写入 BOM。</span></div>}
        {!bomSupported && <div class="batch-opts"><span class="modal-hint">所选编码不支持 BOM，仅在 UTF-8 / UTF-16 之间转换时生效。</span></div>}
        <div class="batch-opts">
          <span class="modal-hint">仅转换文本文件；二进制、只读文件以及编辑器中存在未保存修改的文件会被跳过。写入前会自动保留历史版本。</span>
        </div>

        {busy && (
          <div class="batch-progress">
            <span class="spinner sm" /> 正在转换 {progress.done} / {progress.total}…
          </div>
        )}
        {results && counts && (
          <>
            <div class="batch-summary">
              <span>已转换 <b>{counts.ok}</b> 项</span>
              {counts.skipped > 0 && <span>跳过 {counts.skipped} 项</span>}
              {counts.failed > 0 && <span class="batch-err-text">失败 {counts.failed} 项</span>}
            </div>
            <div class="batch-preview" role="table" aria-label="转换结果">
              <div class="batch-prow head result"><span>文件</span><span>结果</span></div>
              {results.map((r) => (
                <div key={r.path} class={`batch-prow result is-${r.status}`} role="row">
                  <span class="mono ellip" title={r.path}>{r.name}</span>
                  <span class={`batch-msg is-${r.status}`} title={r.message}>{r.status === 'ok' ? '成功' : r.status === 'skipped' ? '跳过' : '失败'} · {r.message}</span>
                </div>
              ))}
            </div>
          </>
        )}
        {err && <div class="field-error">{err}</div>}
        <div class="modal-actions">
          {!results && <button class="vf-btn" disabled={busy} onClick={() => app.closeModal()}>取消</button>}
          {!results && <button class="vf-btn primary" disabled={!canRun} onClick={() => void run()}>{busy ? '正在转换…' : '开始转换'}</button>}
          {results && <button class="vf-btn primary" onClick={() => app.closeModal()}>完成</button>}
        </div>
      </div>
    </Modal>
  );
}
