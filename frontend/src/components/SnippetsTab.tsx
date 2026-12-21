import { useMemo, useRef, useState } from 'preact/hooks';
import type { AppApi } from '../state';
import { DEFAULT_SNIPPETS, type SnippetDef } from '../types';
import { LANG_LIST } from '../editor/languages';
import { makeSnippetId, renderSnippet, snippetScopeLabel } from '../snippets';
import { Icon } from '../icons';

interface Draft {
  id: string | null;
  name: string;
  prefix: string;
  scope: string;
  description: string;
  body: string;
}

const TOKENS = [
  '${date}', '${time}', '${datetime}', '${filename}', '${filenameStem}', '${filepath}',
  '${selection}', '${uuid}', '${timestamp}', '${1:默认值}', '${2}', '${0}',
];

export function SnippetsTab({ app }: { app: AppApi }) {
  const list = app.S.settings.snippets || [];
  const [editing, setEditing] = useState<Draft | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const bodyRef = useRef<HTMLTextAreaElement>(null);
  const formRef = useRef<HTMLDivElement>(null);

  const activeScope = () => {
    const d = app.activeDoc();
    if (!d) return '';
    const id = app.langForDoc(d, (d.text.split('\n', 1)[0] || '')).id;
    return id === 'plaintext' ? '' : id;
  };

  const missingDefaults = useMemo(
    () => DEFAULT_SNIPPETS.filter((d) => !list.some((s) => s.id === d.id)),
    [list],
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return list;
    return list.filter((s) => `${s.name} ${s.prefix} ${s.description || ''} ${snippetScopeLabel(s.scope)} ${s.body}`.toLowerCase().includes(q));
  }, [list, query]);

  const scopeOptions = useMemo(() => {
    const opts: { value: string; label: string }[] = [
      { value: '', label: '全部语言' },
      ...LANG_LIST.map((l) => ({ value: l.id, label: l.name })),
    ];
    const cur = editing?.scope;
    if (cur && !opts.some((o) => o.value === cur)) opts.push({ value: cur, label: cur });
    return opts;
  }, [editing?.scope]);

  const preview = useMemo(() => {
    if (!editing?.body) return '';
    return renderSnippet(editing.body, {
      filename: '示例.md', filepath: '/notes/示例.md', selection: '选中文本', now: new Date(),
    }).text;
  }, [editing?.body]);

  const scrollToForm = () => {
    window.setTimeout(() => formRef.current?.scrollIntoView({ block: 'nearest' }), 0);
  };

  const startNew = () => {
    setErr(null);
    setEditing({ id: null, name: '', prefix: '', scope: activeScope(), description: '', body: '' });
    scrollToForm();
  };

  const startEdit = (s: SnippetDef) => {
    setErr(null);
    setEditing({ id: s.id, name: s.name, prefix: s.prefix, scope: s.scope, description: s.description || '', body: s.body });
    scrollToForm();
  };

  const duplicate = (s: SnippetDef) => {
    setErr(null);
    setEditing({ id: null, name: `${s.name} 副本`, prefix: '', scope: s.scope, description: s.description || '', body: s.body });
    scrollToForm();
  };

  const insertToken = (token: string) => {
    if (!editing) return;
    const body = editing.body;
    const el = bodyRef.current;
    const start = el ? (el.selectionStart ?? body.length) : body.length;
    const end = el ? (el.selectionEnd ?? start) : start;
    const next = body.slice(0, start) + token + body.slice(end);
    setEditing({ ...editing, body: next });
    window.setTimeout(() => {
      const el2 = bodyRef.current;
      if (el2) {
        el2.focus();
        const p = start + token.length;
        el2.setSelectionRange(p, p);
      }
    }, 0);
  };

  const save = () => {
    if (!editing) return;
    const name = editing.name.trim();
    const prefix = editing.prefix.trim();
    const body = editing.body;
    const scope = editing.scope.trim();
    const description = editing.description.trim();
    if (!name) { setErr('请输入片段名称'); return; }
    if (prefix && /\s/.test(prefix)) { setErr('触发词不能包含空格或换行'); return; }
    if (prefix.length > 32) { setErr('触发词最长 32 个字符'); return; }
    if (!body.trim()) { setErr('请输入正文模板'); return; }
    if (prefix) {
      const conflict = list.find((s) => s.id !== editing.id && s.prefix === prefix && (s.scope === scope || !s.scope || !scope));
      if (conflict) { setErr(`触发词“${prefix}”已被片段“${conflict.name}”占用（适用语言重叠）`); return; }
    }
    const item: SnippetDef = {
      id: editing.id || makeSnippetId(), name, prefix, scope, body,
      ...(description ? { description } : {}),
    };
    const prevId = editing.id;
    const next = prevId ? list.map((s) => (s.id === prevId ? item : s)) : [...list, item];
    app.applySettings({ snippets: next }, { persist: true });
    setEditing(null);
    setErr(null);
    app.notify(prevId ? '片段已更新' : '片段已创建', 'success', { timeout: 1400 });
  };

  const remove = (s: SnippetDef) => {
    const prev = list;
    app.applySettings({ snippets: prev.filter((x) => x.id !== s.id) }, { persist: true });
    if (editing?.id === s.id) { setEditing(null); setErr(null); }
    app.notify(`已删除片段“${s.name}”`, 'info', {
      actionLabel: '撤销',
      onAction: () => app.applySettings({ snippets: prev }, { persist: true }),
      timeout: 4000,
    });
  };

  const restoreDefaults = () => {
    if (!missingDefaults.length) return;
    app.applySettings({ snippets: [...list, ...missingDefaults.map((s) => ({ ...s }))] }, { persist: true });
    app.notify(`已添加 ${missingDefaults.length} 个内置示例片段`, 'success', { timeout: 1600 });
  };

  const rawPreview = (body: string) => {
    const t = body.replace(/\s+$/, '');
    return t.length > 220 ? `${t.slice(0, 220)}…` : t;
  };

  return (
    <div class="set-pane snip-pane">
      <h3 class="set-h">代码片段</h3>
      <div class="set-note">
        在编辑器中输入触发词后按 <kbd>Tab</kbd> 展开；也可以通过命令面板（<kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>P</kbd>）搜索片段名称，或在编辑器右键菜单「代码片段」插入。
        <br />
        模板变量：<code>{'${date}'}</code> <code>{'${time}'}</code> <code>{'${datetime}'}</code> <code>{'${filename}'}</code> <code>{'${filenameStem}'}</code> <code>{'${filepath}'}</code> <code>{'${selection}'}</code> <code>{'${uuid}'}</code> <code>{'${timestamp}'}</code>；
        跳转占位符：<code>{'${1:默认值}'}</code>、<code>{'${2}'}</code>、<code>{'${0}'}</code>，展开后按 <kbd>Tab</kbd> 依次填写。
      </div>
      <div class="snip-toolbar">
        <button class="vf-btn primary" onClick={startNew}><Icon name="plus" size={13} /> 新建片段</button>
        <button class="vf-btn" disabled={!missingDefaults.length} onClick={restoreDefaults}><Icon name="refresh" size={13} /> 恢复内置示例</button>
        <span class="flex1" />
        <span class="snip-count">{list.length} 个片段</span>
      </div>

      {editing && (
        <div class="snip-edit" ref={formRef}>
          <div class="snip-edit-head">{editing.id ? '编辑片段' : '新建片段'}</div>
          <div class="snip-grid">
            <label class="snip-field">
              <span class="field-label">名称</span>
              <input class="text-input" value={editing.name} placeholder="例如：会议记录"
                onInput={(e) => { setEditing({ ...editing, name: (e.target as HTMLInputElement).value }); setErr(null); }} />
            </label>
            <label class="snip-field">
              <span class="field-label">触发词（Tab 展开）</span>
              <input class="text-input snip-prefix" value={editing.prefix} placeholder="例如：meeting（留空则仅菜单插入）" spellcheck={false}
                onInput={(e) => { setEditing({ ...editing, prefix: (e.target as HTMLInputElement).value }); setErr(null); }} />
            </label>
          </div>
          <div class="snip-grid">
            <label class="snip-field">
              <span class="field-label">适用语言</span>
              <select class="set-select snip-scope" value={editing.scope}
                onChange={(e) => { setEditing({ ...editing, scope: (e.target as HTMLSelectElement).value }); setErr(null); }}>
                {scopeOptions.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
              </select>
            </label>
            <label class="snip-field">
              <span class="field-label">描述（可选）</span>
              <input class="text-input" value={editing.description} placeholder="显示在命令面板和设置列表中"
                onInput={(e) => setEditing({ ...editing, description: (e.target as HTMLInputElement).value })} />
            </label>
          </div>
          <div class="field-label">正文模板</div>
          <textarea ref={bodyRef} class="set-textarea snip-body" rows={10} spellcheck={false} value={editing.body}
            placeholder={'# ${1:标题}\n\n- 日期：${date}\n- '}
            onInput={(e) => { setEditing({ ...editing, body: (e.target as HTMLTextAreaElement).value }); setErr(null); }} />
          <div class="snip-tokens">
            {TOKENS.map((t) => (
              <button key={t} class="snip-token" title="插入到光标处" onMouseDown={(e) => e.preventDefault()} onClick={() => insertToken(t)}>{t}</button>
            ))}
          </div>
          {err && <div class="field-error">{err}</div>}
          {editing.body && (
            <div class="snip-preview-wrap">
              <div class="field-label">预览（示例值：示例.md / 选中文本 / 当前时间）</div>
              <pre class="snip-preview">{preview}</pre>
            </div>
          )}
          <div class="set-inline-btns">
            <button class="vf-btn primary" onClick={save}><Icon name="check" size={13} /> 保存片段</button>
            <button class="vf-btn" onClick={() => { setEditing(null); setErr(null); }}>取消</button>
          </div>
        </div>
      )}

      <div class="snip-list-head">
        <span class="field-label">已保存片段</span>
        <input class="set-input snip-filter" value={query} placeholder="筛选片段…" spellcheck={false}
          onInput={(e) => setQuery((e.target as HTMLInputElement).value)} />
      </div>
      {filtered.length === 0 ? (
        <div class="snip-empty">{list.length === 0 ? '还没有代码片段，点击“新建片段”或恢复内置示例。' : '没有匹配的片段。'}</div>
      ) : (
        <div class="snip-list">
          {filtered.map((s) => (
            <div key={s.id} class={`snip-card${editing?.id === s.id ? ' on' : ''}`}>
              <div class="snip-card-head">
                <div class="snip-card-title">
                  <span class="snip-name">{s.name}</span>
                  {s.prefix
                    ? <span class="snip-trigger"><code>{s.prefix}</code><kbd>Tab</kbd></span>
                    : <span class="snip-menuonly">仅菜单</span>}
                  <span class="snip-scope-tag">{snippetScopeLabel(s.scope)}</span>
                </div>
                <div class="snip-card-btns">
                  <button class="ibtn" title="编辑" onClick={() => startEdit(s)}><Icon name="rename" size={13} /></button>
                  <button class="ibtn" title="复制为新片段" onClick={() => duplicate(s)}><Icon name="copy" size={13} /></button>
                  <button class="ibtn" title="删除" onClick={() => remove(s)}><Icon name="trash" size={13} /></button>
                </div>
              </div>
              {s.description && <div class="snip-desc">{s.description}</div>}
              <pre class="snip-raw">{rawPreview(s.body)}</pre>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
