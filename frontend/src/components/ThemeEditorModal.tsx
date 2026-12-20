import { useMemo, useState } from 'preact/hooks';
import type { AppApi } from '../state';
import { Modal } from './common';
import { BUILTIN_THEMES, mix, type ThemeDefinition } from '../themes';

interface Draft {
  id: string;
  name: string;
  themeType: 'dark' | 'light';
  base: string;
  bg: string; panel: string; text: string; muted: string; accent: string; accentFg: string; dirty: string;
  keyword: string; string: string; number: string; comment: string; fn: string; type: string; heading: string;
}

function fromDraft(d: Draft): ThemeDefinition {
  const bg = d.bg;
  const panel = d.panel;
  const text = d.text;
  const muted = d.muted;
  const accent = d.accent;
  const accentFg = d.accentFg;
  const syn = {
    comment: d.comment, keyword: d.keyword, string: d.string, number: d.number, bool: d.number,
    function: d.fn, type: d.type, class: d.type, variable: text, parameter: text, property: d.heading,
    operator: mix(text, muted, 0.3), punctuation: mix(text, muted, 0.4), tag: d.keyword, attribute: d.fn,
    heading: d.heading, link: d.fn, url: d.fn, invalid: '#ff5370', meta: d.comment, constant: d.number,
    regexp: d.string, escape: d.number, inserted: '#3fb950', deleted: '#f85149', changed: d.dirty,
  };
  const isDark = d.themeType === 'dark';
  const mk = (alpha: number) => (isDark ? `rgba(255,255,255,${alpha})` : `rgba(0,0,0,${alpha})`);
  let accentSoft = accent;
  // tiny hex alpha blend for accentSoft
  try {
    if (/^#[0-9a-f]{6}$/i.test(accent)) accentSoft = accent + '29';
  } catch { /* ignore */ }
  return {
    id: d.id, name: d.name || '自定义主题', type: d.themeType, bg, panel, panel2: mix(panel, text, 0.06),
    border: mix(bg, text, 0.14), line: mix(bg, text, 0.1), text, strong: isDark ? mix(text, '#ffffff', 0.35) : mix(text, '#000000', 0.35),
    muted, accent, accentFg, accentSoft, activeLine: mix(bg, text, 0.05), shadow: isDark ? 'rgba(0,0,0,.5)' : 'rgba(0,0,0,.18)',
    selection: mk(0.2), selectionMatch: 'rgba(234,92,0,.22)', selectionMatchSelected: 'rgba(234,92,0,.45)', gutterFg: muted,
    dirty: d.dirty, cursor: accent, bracketPairs: [d.number, d.keyword, d.string], syntax: syn, custom: true,
  };
}

const COLOR_FIELDS: { key: keyof Draft; label: string }[] = [
  { key: 'bg', label: '编辑器背景' }, { key: 'panel', label: '侧栏面板' }, { key: 'text', label: '正文' }, { key: 'muted', label: '次要文字' },
  { key: 'accent', label: '强调色' }, { key: 'accentFg', label: '强调色上的文字' }, { key: 'dirty', label: '未保存 / 警告' },
];
const SYNTAX_FIELDS: { key: keyof Draft; label: string }[] = [
  { key: 'keyword', label: '关键字' }, { key: 'string', label: '字符串' }, { key: 'number', label: '数字 / 常量' }, { key: 'comment', label: '注释' },
  { key: 'fn', label: '函数' }, { key: 'type', label: '类型 / 类' }, { key: 'heading', label: '标题 / 属性' },
];

export function ThemeEditorModal({ app }: { app: AppApi }) {
  const S = app.S;
  const base = S.theme;
  const [d, setD] = useState<Draft>(() => ({
    id: 'custom-' + Date.now().toString(36), name: `我的主题`, themeType: base.type, base: base.id, bg: base.bg, panel: base.panel, text: base.text, muted: base.muted,
    accent: base.accent, accentFg: base.accentFg, dirty: base.dirty, keyword: base.syntax.keyword, string: base.syntax.string, number: base.syntax.number,
    comment: base.syntax.comment, fn: base.syntax.function, type: base.syntax.type, heading: base.syntax.heading,
  }));
  const [preview, setPreview] = useState(true);
  const theme = useMemo(() => fromDraft(d), [d]);
  const set = (p: Partial<Draft>) => setD((x) => ({ ...x, ...p }));
  const loadBase = (id: string) => {
    const b = BUILTIN_THEMES.find((t) => t.id === id) || BUILTIN_THEMES[0];
    setD((x) => ({ ...x, base: id, themeType: b.type, bg: b.bg, panel: b.panel, text: b.text, muted: b.muted, accent: b.accent, accentFg: b.accentFg, dirty: b.dirty, keyword: b.syntax.keyword, string: b.syntax.string, number: b.syntax.number, comment: b.syntax.comment, fn: b.syntax.function, type: b.syntax.type, heading: b.syntax.heading }));
  };
  const save = (apply: boolean) => {
    const next = fromDraft({ ...d, name: d.name.trim() || '我的主题' });
    const customs = [...(S.settings.customThemes || [])] as any[];
    const i = customs.findIndex((t) => t.id === next.id);
    if (i >= 0) customs[i] = next; else customs.push(next);
    app.applySettings({ customThemes: customs }, { persist: true });
    if (apply) app.setTheme(next.id);
    app.closeModal();
    app.notify(apply ? `已保存并应用主题：${next.name}` : `已保存主题：${next.name}`, 'success', { timeout: 1800 });
  };
  void preview;
  void setPreview;
  return (
    <Modal title="新建自定义主题" onClose={() => app.closeModal()} width={780}>
      <div class="te-wrap">
        <div class="te-main">
          <div class="te-row">
            <label class="te-field"><span>主题名称</span><input class="set-input" value={d.name} onChange={(e) => set({ name: (e.target as HTMLInputElement).value })} /></label>
            <label class="te-field"><span>类型</span><select class="set-select" value={d.themeType} onChange={(e) => set({ themeType: (e.target as HTMLSelectElement).value as 'dark' | 'light' })}><option value="dark">暗色</option><option value="light">亮色</option></select></label>
            <label class="te-field"><span>基于</span><select class="set-select" value={d.base} onChange={(e) => loadBase((e.target as HTMLSelectElement).value)}>{BUILTIN_THEMES.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select></label>
          </div>
          <div class="te-group-title">界面颜色</div>
          <div class="te-grid">
            {COLOR_FIELDS.map((f) => (
              <label key={f.key} class="te-color">
                <input type="color" value={/^#[0-9a-f]{6}$/i.test(String(d[f.key])) ? String(d[f.key]) : '#888888'} onInput={(e) => set({ [f.key]: (e.target as HTMLInputElement).value } as any)} />
                <span class="te-color-label">{f.label}</span>
                <input class="set-input te-hex" value={String(d[f.key])} spellcheck={false} onChange={(e) => { const v = (e.target as HTMLInputElement).value.trim(); if (/^#[0-9a-f]{3,8}$/i.test(v)) set({ [f.key]: v } as any); }} />
              </label>
            ))}
          </div>
          <div class="te-group-title">语法高亮</div>
          <div class="te-grid">
            {SYNTAX_FIELDS.map((f) => (
              <label key={f.key} class="te-color">
                <input type="color" value={/^#[0-9a-f]{6}$/i.test(String(d[f.key])) ? String(d[f.key]) : '#888888'} onInput={(e) => set({ [f.key]: (e.target as HTMLInputElement).value } as any)} />
                <span class="te-color-label">{f.label}</span>
                <input class="set-input te-hex" value={String(d[f.key])} spellcheck={false} onChange={(e) => { const v = (e.target as HTMLInputElement).value.trim(); if (/^#[0-9a-f]{3,8}$/i.test(v)) set({ [f.key]: v } as any); }} />
              </label>
            ))}
          </div>
        </div>
        <div class="te-preview" style={{ background: theme.bg, borderColor: theme.border, color: theme.text }}>
          <div class="te-pv-title" style={{ background: theme.panel, borderColor: theme.border, color: theme.strong }}>预览 · {d.name || '未命名'}</div>
          <pre class="te-pv-code"><span style={{ color: theme.syntax.comment }}>// 注释示例</span>{'\n'}
            <span style={{ color: theme.syntax.keyword }}>function</span> <span style={{ color: theme.syntax.function }}>greet</span>(<span style={{ color: theme.text }}>name</span>) {'{'}{'\n'}
            {'  '}<span style={{ color: theme.syntax.keyword }}>const</span> count = <span style={{ color: theme.syntax.number }}>42</span>;{'\n'}
            {'  '}<span style={{ color: theme.syntax.keyword }}>return</span> <span style={{ color: theme.syntax.string }}>`你好，$&#123;name&#125;！`</span> + count;{'\n'}
            {'}'}{'\n'}<span style={{ color: theme.syntax.heading, fontWeight: 'bold' }}># 标题</span>{'\n'}
            <span style={{ color: theme.syntax.type }}>class</span> <span style={{ color: theme.syntax.type }}>Widget</span> {'{}'}
          </pre>
          <div class="te-pv-ui" style={{ background: theme.panel2, color: theme.muted }}>
            <span style={{ background: theme.accent, color: theme.accentFg }}>按钮</span><span>次要文字</span><span style={{ color: theme.dirty }}>● 未保存</span>
          </div>
        </div>
      </div>
      <div class="modal-actions">
        <button class="vf-btn" onClick={() => app.openModal({ type: 'settings', tab: 'themes' })}>返回主题管理</button>
        <div class="flex1" />
        <button class="vf-btn" onClick={() => app.closeModal()}>取消</button>
        <button class="vf-btn" onClick={() => save(false)}>仅保存</button>
        <button class="vf-btn primary" onClick={() => save(true)}>保存并应用</button>
      </div>
    </Modal>
  );
}
