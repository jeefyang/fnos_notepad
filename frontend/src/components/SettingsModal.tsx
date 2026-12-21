import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import type { AppApi } from '../state';
import type { ModalState } from '../commands';
import type { Settings, StateInfo, Health } from '../types';
import { DEFAULT_SETTINGS, DEFAULT_SEARCH_EXCLUDE } from '../types';
import { api, errorMessage } from '../api';
import { Modal, Toggle, Segmented } from './common';
import { Icon, ICON_PACK_META } from '../icons';
import { BUILTIN_THEMES, withCustomThemes, importVscodeTheme, type ThemeDefinition } from '../themes';
import { COMMANDS, prettyKey, keyEventToString, normalizeKeyString } from '../keys';
import { fmtBytes, fmtUptime } from '../util';
import { switchIconTheme } from './iconThemes';
import { SnippetsTab } from './SnippetsTab';
import { sanitizeSnippets } from '../snippets';
import { IconPackManager } from './IconPackManager';
import { APP_VERSION } from '../version';

type Patch = Partial<Settings>;

const TABS: { id: string; label: string; icon: string }[] = [
  { id: 'appearance', label: '外观', icon: 'palette' },
  { id: 'editor', label: '编辑器', icon: 'fileplus' },
  { id: 'snippets', label: '代码片段', icon: 'code' },
  { id: 'files', label: '文件与资源管理器', icon: 'folder' },
  { id: 'search', label: '搜索', icon: 'search' },
  { id: 'large', label: '大文件与存储', icon: 'save' },
  { id: 'keyboard', label: '键盘快捷方式', icon: 'list' },
  { id: 'themes', label: '主题管理', icon: 'star' },
  { id: 'data', label: '数据与重置', icon: 'trash' },
  { id: 'about', label: '关于', icon: 'info' },
];

function Row({ label, desc, children }: { label: string; desc?: string; children?: any }) {
  return (
    <div class="set-row">
      <div class="set-row-text"><div class="set-label">{label}</div>{desc && <div class="set-desc">{desc}</div>}</div>
      <div class="set-ctrl">{children}</div>
    </div>
  );
}

function Sel<T extends string>({ value, options, onChange }: { value: T; options: { value: T; label: string }[]; onChange: (v: T) => void }) {
  return (
    <select class="set-select" value={value} onChange={(e) => onChange((e.target as HTMLSelectElement).value as T)}>
      {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
    </select>
  );
}

function Num({ value, min, max, step = 1, onChange, suffix }: { value: number; min: number; max: number; step?: number; onChange: (v: number) => void; suffix?: string }) {
  return (
    <span class="set-num">
      <input type="number" class="set-input num" value={value} min={min} max={max} step={step}
        onChange={(e) => { const n = Number((e.target as HTMLInputElement).value); if (Number.isFinite(n)) onChange(Math.max(min, Math.min(max, n))); }} />
      {suffix && <span class="set-suffix">{suffix}</span>}
    </span>
  );
}

const MB = 1024 * 1024;
const toMB = (b: number) => Math.round((b / MB) * 10) / 10;

/* ======================= appearance ======================= */
function AppearanceTab({ app }: { app: AppApi }) {
  const S = app.S; const st = S.settings;
  const all = withCustomThemes(st.customThemes || []);
  const dark = all.filter((t) => t.type === 'dark'); const light = all.filter((t) => t.type === 'light');
  const set = (p: Patch) => app.applySettings(p, { persist: true });
  return (
    <div class="set-pane">
      <h3 class="set-h">主题</h3>
      <Row label="外观模式" desc="暗色 / 亮色 / 跟随系统（可分别指定暗色与亮色主题）">
        <Segmented value={st.appearance} options={[{ value: 'dark', label: '暗色' }, { value: 'light', label: '亮色' }, { value: 'system', label: '跟随系统' }]} onChange={(v) => set({ appearance: v })} />
      </Row>
      <Row label="暗色主题" desc={`共 ${dark.length} 套可选`}>
        <Sel value={st.darkTheme} options={dark.map((t) => ({ value: t.id, label: t.name + (t.id === S.theme.id ? ' · 当前' : '') }))} onChange={(v) => { set({ darkTheme: v }); if (S.theme.type === 'dark' || st.appearance !== 'light') app.setTheme(v); }} />
      </Row>
      <Row label="亮色主题" desc={`共 ${light.length} 套可选`}>
        <Sel value={st.lightTheme} options={light.map((t) => ({ value: t.id, label: t.name + (t.id === S.theme.id ? ' · 当前' : '') }))} onChange={(v) => { set({ lightTheme: v }); if (S.theme.type === 'light' || st.appearance !== 'dark') app.setTheme(v); }} />
      </Row>
      <div class="theme-swatches">
        {all.slice(0, 60).map((t) => (
          <button key={t.id} class={`thm-card${t.id === S.theme.id ? ' on' : ''}`} title={`${t.name}（${t.type === 'dark' ? '暗色' : '亮色'}）`} onClick={() => app.setTheme(t.id)}>
            <span class="thm-preview" style={{ background: t.bg, borderColor: t.border }}>
              <span style={{ background: t.syntax.keyword }} /><span style={{ background: t.syntax.string }} /><span style={{ background: t.syntax.function }} /><span style={{ background: t.accent }} />
            </span>
            <span class="thm-name">{t.name}</span>
          </button>
        ))}
      </div>
      <button class="vf-btn" onClick={() => { S.settingsTab = 'themes'; app.force(); }}>管理 / 导入自定义主题…</button>

      <h3 class="set-h">文件图标主题</h3>
      <div class="icon-pack-row">
        {ICON_PACK_META.map((p) => (
          <button key={p.id} class={`icon-pack-chip${st.fileIconTheme === p.id ? ' on' : ''}`} onClick={() => switchIconTheme(app, p.id)}>{p.short}<span>{p.icons} 图标</span></button>
        ))}
        <button class={`icon-pack-chip${st.fileIconTheme === 'none' ? ' on' : ''}`} onClick={() => switchIconTheme(app, 'none')}>无<span>单色</span></button>
      </div>
      <IconPackManager app={app} mode="settings" />

      <h3 class="set-h">界面与动效</h3>
      <Row label="界面密度" desc="紧凑模式缩小侧栏、标签页与工具栏的行高和间距"><Segmented value={st.uiDensity} options={[{ value: 'comfortable', label: '舒适' }, { value: 'compact', label: '紧凑' }]} onChange={(v) => set({ uiDensity: v })} /></Row>
      <Row label="减少动效" desc="关闭过渡、平滑滚动与界面动画（对系统「减弱动态效果」更友好）"><Toggle checked={st.reduceMotion} onChange={(v) => set({ reduceMotion: v })} /></Row>
      <Row label="编辑器字间距"><Num value={st.editorLetterSpacing} min={0} max={2} step={0.1} onChange={(v) => set({ editorLetterSpacing: Math.round(v * 10) / 10 })} suffix="px" /></Row>

      <h3 class="set-h">编辑器外观</h3>
      <Row label="字号" desc="Ctrl+= 放大，Ctrl+- 缩小，Ctrl+0 重置"><Num value={st.fontSize} min={9} max={40} onChange={(v) => set({ fontSize: v })} suffix="px" /></Row>
      <Row label="行高" desc={`${st.lineHeight}px（约 ${Math.round((st.lineHeight / st.fontSize) * 100)}%）`}><Num value={st.lineHeight} min={14} max={64} onChange={(v) => set({ lineHeight: v })} suffix="px" /></Row>
      <Row label="字体" desc="等宽字体栈（CSS font-family）">
        <input class="set-input wide" value={st.fontFamily} spellcheck={false} onChange={(e) => set({ fontFamily: (e.target as HTMLInputElement).value })} />
      </Row>
      <div class="set-font-btns">
        {[
          ['JetBrains Mono', '"JetBrains Mono", "Cascadia Code", "Sarasa Mono SC", ui-monospace, Consolas, monospace'],
          ['Cascadia Code', '"Cascadia Code", "Cascadia Mono", Consolas, "Microsoft YaHei", monospace'],
          ['系统等宽', 'ui-monospace, "SFMono-Regular", Menlo, Consolas, "Noto Sans Mono CJK SC", monospace'],
        ].map(([n, f]) => <button key={n} class="icon-pack-chip" onClick={() => set({ fontFamily: f })}>{n}</button>)}
      </div>
      <Row label="显示行号"><Sel value={st.lineNumbers} options={[{ value: 'on', label: '显示' }, { value: 'off', label: '隐藏' }]} onChange={(v) => set({ lineNumbers: v })} /></Row>
      <Row label="光标样式"><Segmented value={st.cursorStyle} options={[{ value: 'line', label: '竖线' }, { value: 'block', label: '方块' }, { value: 'underline', label: '下划线' }]} onChange={(v) => set({ cursorStyle: v })} /></Row>
      <Row label="光标闪烁"><Sel value={st.cursorBlinking} options={[{ value: 'blink', label: '闪烁' }, { value: 'smooth', label: '平滑' }, { value: 'solid', label: '不闪烁' }, { value: 'phase', label: '渐隐' }]} onChange={(v) => set({ cursorBlinking: v })} /></Row>
      <Row label="平滑滚动"><Toggle checked={st.smoothScrolling} onChange={(v) => set({ smoothScrolling: v })} /></Row>
      <Row label="缩进参考线"><Toggle checked={st.indentGuides} onChange={(v) => set({ indentGuides: v })} /></Row>
      <Row label="粘性滚动" desc="滚动时在顶部固定显示当前标题、函数或作用域，点击可跳转"><Toggle checked={st.stickyScroll !== false} onChange={(v) => set({ stickyScroll: v })} /></Row>
      <Row label="括号对上色" desc="彩虹括号，大文件自动关闭"><Toggle checked={st.bracketPairColorization} onChange={(v) => set({ bracketPairColorization: v })} /></Row>
      <Row label="括号对参考线"><Sel value={st.bracketPairGuides} options={[{ value: 'active', label: '仅活动括号对' }, { value: 'all', label: '全部' }, { value: 'off', label: '关闭' }]} onChange={(v) => set({ bracketPairGuides: v })} /></Row>
      <Row label="高亮相同内容" desc="选中单词时高亮文档中的其它出现位置"><Toggle checked={st.occurrencesHighlight} onChange={(v) => set({ occurrencesHighlight: v })} /></Row>
      <Row label="高亮不可见字符"><Toggle checked={st.unicodeHighlight} onChange={(v) => set({ unicodeHighlight: v })} /></Row>
      <Row label="渲染空白字符"><Toggle checked={st.showWhitespace} onChange={(v) => set({ showWhitespace: v })} /></Row>
      <Row label="自动换行"><Sel value={st.wordWrap} options={[{ value: 'auto', label: '自动（纯文本/Markdown/日志）' }, { value: 'on', label: '始终开启' }, { value: 'off', label: '关闭' }]} onChange={(v) => set({ wordWrap: v })} /></Row>
      <Row label="面包屑导航"><Toggle checked={st.breadcrumbs} onChange={(v) => set({ breadcrumbs: v })} /></Row>
      <Row label="显示概览标尺"><Toggle checked={st.showOverviewRuler} onChange={(v) => set({ showOverviewRuler: v })} /></Row>
      <Row label="状态栏显示字数"><Toggle checked={st.showWordCount} onChange={(v) => set({ showWordCount: v })} /></Row>
    </div>
  );
}

/* ======================= editor ======================= */
function EditorTab({ app }: { app: AppApi }) {
  const st = app.S.settings;
  const set = (p: Patch) => app.applySettings(p, { persist: true });
  return (
    <div class="set-pane">
      <h3 class="set-h">编辑</h3>
      <Row label="制表符大小" desc="新打开或未启用自动检测的文件使用该缩进"><Num value={st.tabSize} min={1} max={16} onChange={(v) => set({ tabSize: v })} suffix="列" /></Row>
      <Row label="自动检测缩进" desc="根据文件内容推断空格 / 制表符与宽度"><Toggle checked={st.detectIndentation} onChange={(v) => set({ detectIndentation: v })} /></Row>
      <Row label="保存时格式化" desc="JSON / YAML / XML / SQL 保存前自动格式化"><Toggle checked={st.formatOnSave} onChange={(v) => set({ formatOnSave: v })} /></Row>
      <Row label="保存时去除行尾空白"><Toggle checked={st.trimTrailingWhitespace} onChange={(v) => set({ trimTrailingWhitespace: v })} /></Row>
      <Row label="保存时补末尾换行"><Toggle checked={st.insertFinalNewline} onChange={(v) => set({ insertFinalNewline: v })} /></Row>
      <Row label="保存时移除多余末尾空行"><Toggle checked={st.trimFinalNewlines} onChange={(v) => set({ trimFinalNewlines: v })} /></Row>
      <Row label="粘贴时格式化"><Toggle checked={st.formatOnPaste} onChange={(v) => set({ formatOnPaste: v })} /></Row>
      <Row label="新文件行尾序列"><Sel value={st.filesEol} options={[{ value: 'auto', label: '跟随系统（LF）' }, { value: 'lf', label: 'LF' }, { value: 'crlf', label: 'CRLF' }]} onChange={(v) => set({ filesEol: v })} /></Row>
      <Row label="新文件默认编码" desc="新建未命名文件时使用的编码"><Sel value={st.filesEncoding} options={[{ value: 'utf8', label: 'UTF-8' }, { value: 'utf-8-bom', label: 'UTF-8 with BOM' }, { value: 'gb18030', label: 'GB18030' }, { value: 'gbk', label: 'GBK' }, { value: 'big5', label: 'Big5' }, { value: 'shift_jis', label: 'Shift JIS' }]} onChange={(v) => set({ filesEncoding: v })} /></Row>

      <h3 class="set-h">自动保存</h3>
      <Row label="自动保存"><Sel value={st.autoSave} options={[{ value: 'off', label: '关闭' }, { value: 'afterDelay', label: '停止输入后延迟保存' }, { value: 'onFocusChange', label: '编辑器失焦时' }, { value: 'onWindowChange', label: '窗口失焦时' }]} onChange={(v) => set({ autoSave: v })} /></Row>
      <Row label="延迟时间" desc="停止输入后多久自动保存"><Num value={st.autoSaveDelay} min={300} max={60000} step={100} onChange={(v) => set({ autoSaveDelay: v })} suffix="ms" /></Row>

      <h3 class="set-h">自动闭合与多光标</h3>
      <Row label="自动闭合括号"><Sel value={st.autoClosingBrackets} options={[{ value: 'always', label: '始终' }, { value: 'languageDefined', label: '语言定义' }, { value: 'beforeWhitespace', label: '仅在空白前' }, { value: 'never', label: '从不' }]} onChange={(v) => set({ autoClosingBrackets: v })} /></Row>
      <Row label="自动闭合引号"><Sel value={st.autoClosingQuotes} options={[{ value: 'always', label: '始终' }, { value: 'languageDefined', label: '语言定义' }, { value: 'beforeWhitespace', label: '仅在空白前' }, { value: 'never', label: '从不' }]} onChange={(v) => set({ autoClosingQuotes: v })} /></Row>
      <Row label="自动包围选择"><Sel value={st.autoSurround} options={[{ value: 'languageDefined', label: '语言定义' }, { value: 'always', label: '始终' }, { value: 'never', label: '从不' }]} onChange={(v) => set({ autoSurround: v })} /></Row>
      <Row label="多光标修饰键"><Segmented value={st.multiCursorModifier} options={[{ value: 'alt', label: 'Alt' }, { value: 'ctrlCmd', label: 'Ctrl' }]} onChange={(v) => set({ multiCursorModifier: v })} /></Row>
      <Row label="多光标粘贴"><Sel value={st.multiCursorPaste} options={[{ value: 'spread', label: '按行分散' }, { value: 'full', label: '全文粘贴到每个光标' }]} onChange={(v) => set({ multiCursorPaste: v })} /></Row>
      <Row label="智能 Home 键"><Toggle checked={st.smartHome} onChange={(v) => set({ smartHome: v })} /></Row>
      <Row label="可滚动超过最后一行"><Toggle checked={st.scrollBeyondLastLine} onChange={(v) => set({ scrollBeyondLastLine: v })} /></Row>
      <Row label="从选区填充查找内容" desc="Ctrl+F 时若选中了文本，自动填入查找框"><Toggle checked={st.seedFindFromSelection} onChange={(v) => set({ seedFindFromSelection: v })} /></Row>

      <h3 class="set-h">Markdown 预览</h3>
      <Row label="数学公式（KaTeX）" desc="渲染 $...$、$$...$$ 与 ```math 代码块；仅在打开 Markdown 预览时按需加载"><Toggle checked={st.markdownMath !== false} onChange={(v) => set({ markdownMath: v })} /></Row>
      <Row label="Mermaid 图表" desc="渲染 ```mermaid 代码块为流程图/时序图等；存在图表时按需加载 Mermaid"><Toggle checked={st.markdownMermaid !== false} onChange={(v) => set({ markdownMermaid: v })} /></Row>
    </div>
  );
}

/* ======================= files ======================= */
function FilesTab({ app }: { app: AppApi }) {
  const st = app.S.settings;
  const set = (p: Patch) => app.applySettings(p, { persist: true });
  return (
    <div class="set-pane">
      <h3 class="set-h">资源管理器</h3>
      <Row label="显示隐藏文件" desc="以 . 开头的文件和目录"><Toggle checked={st.showHidden} onChange={(v) => set({ showHidden: v })} /></Row>
      <Row label="文件夹排在文件前面"><Toggle checked={st.foldersFirst} onChange={(v) => set({ foldersFirst: v })} /></Row>
      <Row label="排序方式"><Sel value={st.treeSort} options={[{ value: 'name', label: '按名称' }, { value: 'mtime', label: '按修改时间（新→旧）' }, { value: 'size', label: '按大小（大→小）' }]} onChange={(v) => set({ treeSort: v })} /></Row>
      <Row label="单击预览标签" desc="在编辑器中单击文件时以斜体预览标签打开，双击固定；再次单击其它文件会复用该标签"><Toggle checked={st.enablePreview} onChange={(v) => set({ enablePreview: v })} /></Row>
      <Row label="外部打开复用标签" desc="从飞牛桌面「用肥牛文本打开」时，复用未修改的上一个外部标签"><Toggle checked={st.externalOpenReuse} onChange={(v) => set({ externalOpenReuse: v })} /></Row>
      <Row label="恢复上次会话" desc="重新打开时恢复标签、分栏、侧栏与滚动位置"><Toggle checked={st.restoreSession} onChange={(v) => set({ restoreSession: v })} /></Row>
      <Row label="最大编辑器组数"><Num value={st.maxGroups} min={1} max={4} onChange={(v) => set({ maxGroups: v })} suffix="组" /></Row>
      <Row label="收藏目录" desc="在资源管理器根目录菜单中快速切换">
        {st.favorites.length === 0 ? <span class="muted">暂无收藏</span> : (
          <div class="fav-list">
            {st.favorites.map((f) => (
              <span key={f} class="sr-chip" title={f}>{f}<button class="chip-x" onClick={() => set({ favorites: st.favorites.filter((x) => x !== f) })}><Icon name="close" size={10} /></button></span>
            ))}
          </div>
        )}
      </Row>
      <Row label="最近文件" desc={`保留 ${st.recent.length} / 30 条`}>
        <button class="vf-btn" disabled={!st.recent.length} onClick={() => set({ recent: [] })}>清空最近文件</button>
      </Row>

      <h3 class="set-h">外部修改与日志</h3>
      <Row label="外部修改时自动重新加载" desc="仅对没有未保存修改的文件生效；有未保存修改时始终提示对比"><Toggle checked={st.autoReloadOnExternalChange} onChange={(v) => set({ autoReloadOnExternalChange: v })} /></Row>
    </div>
  );
}

/* ======================= search ======================= */
function SearchTab({ app }: { app: AppApi }) {
  const st = app.S.settings;
  const [excludeText, setExcludeText] = useState((st.search.exclude || []).join('\n'));
  const set = (p: Patch) => app.applySettings(p, { persist: true });
  const setSearch = (p: Partial<Settings['search']>) => app.applySettings({ search: { ...st.search, ...p } }, { persist: true });
  return (
    <div class="set-pane">
      <h3 class="set-h">全局搜索与替换</h3>
      <Row label="区分大小写（默认）"><Toggle checked={st.search.caseSensitive} onChange={(v) => setSearch({ caseSensitive: v })} /></Row>
      <Row label="全字匹配（默认）"><Toggle checked={st.search.wholeWord} onChange={(v) => setSearch({ wholeWord: v })} /></Row>
      <Row label="使用正则表达式（默认）"><Toggle checked={st.search.regex} onChange={(v) => setSearch({ regex: v })} /></Row>
      <Row label="替换时保留大小写"><Toggle checked={st.search.preserveCase} onChange={(v) => setSearch({ preserveCase: v })} /></Row>
      <Row label="遵循 .gitignore 与默认排除"><Toggle checked={st.search.useIgnoreFiles} onChange={(v) => setSearch({ useIgnoreFiles: v })} /></Row>
      <Row label="最大结果数"><Num value={st.search.maxResults} min={100} max={20000} step={100} onChange={(v) => setSearch({ maxResults: v })} /></Row>
      <Row label="最大搜索文件大小" desc="超过该大小的文件会被跳过"><Num value={toMB(st.search.maxFileBytes)} min={0.1} max={64} step={0.5} onChange={(v) => setSearch({ maxFileBytes: Math.round(v * MB) })} suffix="MB" /></Row>
      <div class="set-block">
        <div class="set-label">排除的路径（每行一条 glob，作用于搜索与替换）</div>
        <textarea class="set-textarea" rows={7} spellcheck={false} value={excludeText} onInput={(e) => setExcludeText((e.target as HTMLTextAreaElement).value)}
          onBlur={() => { const lines = excludeText.split('\n').map((s) => s.trim()).filter(Boolean); if (lines.join('\n') !== (st.search.exclude || []).join('\n')) setSearch({ exclude: lines }); }} />
        <div class="set-inline-btns">
          <button class="vf-btn" onClick={() => setSearch({ exclude: [...DEFAULT_SEARCH_EXCLUDE] })}>恢复默认排除</button>
          <button class="vf-btn primary" onClick={() => { const lines = excludeText.split('\n').map((s) => s.trim()).filter(Boolean); setSearch({ exclude: lines }); app.notify('已保存排除规则', 'success', { timeout: 1400 }); }}>保存排除规则</button>
        </div>
      </div>
      <div class="set-block">
        <div class="set-label">搜索历史</div>
        {st.searchHistory.length === 0 ? <span class="muted">暂无</span> : <div class="fav-list">{st.searchHistory.map((h, i) => <span key={i} class="sr-chip">{h}</span>)}</div>}
        <button class="vf-btn" disabled={!st.searchHistory.length && !st.replaceHistory.length} onClick={() => set({ searchHistory: [], replaceHistory: [] })}>清空搜索历史</button>
      </div>
    </div>
  );
}

/* ======================= large files & storage ======================= */
function LargeTab({ app }: { app: AppApi }) {
  const st = app.S.settings;
  const set = (p: Patch) => app.applySettings(p, { persist: true });
  const [info, setInfo] = useState<StateInfo | null>(null);
  const [busy, setBusy] = useState(false);
  const load = () => { api.stateInfo().then(setInfo).catch(() => {}); };
  useEffect(load, []);
  const sys = app.S.sysinfo;
  return (
    <div class="set-pane">
      <h3 class="set-h">大文件阈值</h3>
      <Row label="大文件阈值" desc="超过后自动关闭代码折叠与诊断等重功能，仍可正常编辑"><Num value={toMB(st.largeThresholdBytes)} min={0.1} max={64} step={0.1} onChange={(v) => set({ largeThresholdBytes: Math.round(v * MB) })} suffix="MB" /></Row>
      <Row label="超大文件阈值" desc="超过后关闭语法高亮与括号上色"><Num value={toMB(st.hugeThresholdBytes)} min={1} max={256} step={1} onChange={(v) => set({ hugeThresholdBytes: Math.round(v * MB) })} suffix="MB" /></Row>
      <Row label="整文件读取上限" desc={`超过后只读分页加载前 1MB（后端硬上限 ${fmtBytes(sys?.maxFullReadBytes || 64 * MB)}）`}><Num value={toMB(st.editableLimitBytes)} min={1} max={256} step={1} onChange={(v) => set({ editableLimitBytes: Math.round(v * MB) })} suffix="MB" /></Row>
      <div class="set-note">实际分级：{fmtBytes(st.largeThresholdBytes)} → 大文件；{fmtBytes(st.hugeThresholdBytes)} → 超大文件；{fmtBytes(sys?.maxFullReadBytes || st.editableLimitBytes)} → 只读分页。阈值调整对新打开的文件生效。</div>

      <h3 class="set-h">历史版本</h3>
      <Row label="每个文件保留版本数"><Num value={st.historyKeep} min={0} max={50} onChange={(v) => set({ historyKeep: v })} suffix="份" /></Row>
      <Row label="历史版本总容量上限"><Num value={toMB(st.historyMaxBytes)} min={1} max={512} step={1} onChange={(v) => set({ historyMaxBytes: Math.round(v * MB) })} suffix="MB" /></Row>
      <div class="set-note">每次保存时，如果磁盘内容发生变化，会把旧内容存为历史版本；可在命令面板「打开历史版本」或面包屑右键菜单中查看、对比、恢复。</div>

      <h3 class="set-h">回收站</h3>
      <Row label="启用回收站" desc="关闭后删除操作将永久删除"><Toggle checked={st.trashEnabled} onChange={(v) => set({ trashEnabled: v })} /></Row>
      <Row label="回收站保留天数"><Num value={st.trashRetentionDays} min={1} max={365} onChange={(v) => set({ trashRetentionDays: v })} suffix="天" /></Row>

      <h3 class="set-h">存储占用</h3>
      {info ? (
        <div class="state-info">
          <div><span>数据目录</span><b class="mono break">{info.stateDir}</b></div>
          <div><span>草稿</span><b>{info.drafts} 个</b></div>
          <div><span>回收站</span><b>{info.trash} 项</b></div>
          <div><span>历史版本</span><b>{info.versionsCount} 份 · {fmtBytes(info.versionsBytes)}</b></div>
        </div>
      ) : <div class="muted">正在读取…</div>}
      <div class="set-inline-btns">
        <button class="vf-btn" onClick={load}><Icon name="refresh" size={13} /> 刷新</button>
        <button class="vf-btn" disabled={busy} onClick={async () => { setBusy(true); try { await api.clearDrafts(); app.notify('已清空所有草稿', 'success'); load(); } catch (e) { app.notify(errorMessage(e), 'error'); } setBusy(false); }}>清空草稿</button>
        <button class="vf-btn" disabled={busy || !info?.trash} onClick={async () => { setBusy(true); try { await api.trashEmpty(); app.notify('已清空回收站', 'success'); load(); void app.updateTrashCount(); } catch (e) { app.notify(errorMessage(e), 'error'); } setBusy(false); }}>清空回收站</button>
      </div>
    </div>
  );
}

/* ======================= keyboard ======================= */
function KeyboardTab({ app }: { app: AppApi }) {
  const S = app.S;
  const overrides = S.settings.keymap?.overrides || {};
  const [q, setQ] = useState('');
  const [recording, setRecording] = useState<string | null>(null);
  const [recKeys, setRecKeys] = useState<string[]>([]);
  const [conflict, setConflict] = useState<string | null>(null);
  const recRef = useRef<{ id: string; keys: string[] } | null>(null);

  const effective = (id: string): string[] => {
    const c = COMMANDS.find((x) => x.id === id)!;
    return overrides[id] !== undefined ? overrides[id] : (c.keys || []);
  };
  const owners = useMemo(() => {
    const map = new Map<string, string>();
    for (const c of COMMANDS) for (const k of effective(c.id)) { const n = normalizeKeyString(k); if (!map.has(n)) map.set(n, c.id); }
    return map;
  }, [overrides]);

  // recording listener
  useEffect(() => {
    if (!recording) return;
    const onKey = (e: KeyboardEvent) => {
      e.preventDefault(); e.stopPropagation();
      if (e.key === 'Escape' && !e.ctrlKey && !e.altKey && !e.shiftKey && !e.metaKey) { setRecording(null); setRecKeys([]); recRef.current = null; return; }
      const s = keyEventToString(e);
      if (!s) return;
      if (s === 'Backspace' || s === 'Delete') { recRef.current = { id: recording, keys: [] }; setRecKeys([]); return; }
      if (s === 'Enter' && recRef.current && recRef.current.keys.length > 0) {
        // finish chord
        finish(recRef.current.keys);
        return;
      }
      const norm = normalizeKeyString(s);
      const isPlainLetter = /^[A-Za-z0-9]$/.test(norm) || /^(Shift\+)?[A-Z0-9]$/.test(norm) || /^[`\-=[\];',./\\]$/.test(norm) || /^Shift\+[`\-=[\];',./\\]$/.test(norm);
      if (isPlainLetter) { recRef.current = { id: recording, keys: [s] }; setRecKeys([s]); return; }
      const cur = recRef.current && recRef.current.id === recording ? [...recRef.current.keys] : [];
      const next = [...cur, s];
      recRef.current = { id: recording, keys: next.slice(0, 2) };
      setRecKeys(next.slice(0, 2).map(prettyKey));
      if (next.length === 2) finish(next);
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [recording, overrides]);

  const finish = (keys: string[]) => {
    const id = recRef.current?.id || recording!;
    // conflict check
    for (const k of keys) {
      const owner = owners.get(normalizeKeyString(k));
      if (owner && owner !== id) {
        const oc = COMMANDS.find((c) => c.id === owner);
        setConflict(`快捷键 ${prettyKey(k)} 已被「${oc?.title || owner}」占用；保存后该命令的原快捷键将失效。`);
        break;
      }
    }
    app.setKeyOverride(id, keys.length ? keys : null);
    setRecording(null); setRecKeys([]); recRef.current = null;
  };

  const filtered = COMMANDS.filter((c) => { const ql = q.trim().toLowerCase(); if (!ql) return true; return c.title.toLowerCase().includes(ql) || c.category.toLowerCase().includes(ql) || c.id.toLowerCase().includes(ql) || effective(c.id).some((k) => k.toLowerCase().includes(ql)); });
  const changedCount = Object.keys(overrides).length;

  return (
    <div class="set-pane">
      <div class="kb-toolbar">
        <input class="set-input" placeholder="按命令名称或快捷键筛选…" value={q} spellcheck={false} onInput={(e) => setQ((e.target as HTMLInputElement).value)} />
        <button class="vf-btn" disabled={!changedCount} onClick={() => { app.applySettings({ keymap: { overrides: {} } }, { persist: true }); app.rebuildKeymap(); setConflict(null); app.notify('已恢复全部默认快捷键', 'info', { timeout: 1600 }); }}>全部重置（{changedCount} 项已修改）</button>
      </div>
      {conflict && <div class="kb-conflict"><Icon name="warn" size={13} /> {conflict}<button class="chip-x" onClick={() => setConflict(null)}><Icon name="close" size={10} /></button></div>}
      {recording && <div class="kb-recording"><span class="rec-dot" /> 正在录制「{COMMANDS.find((c) => c.id === recording)?.title}」的新快捷键：请按下组合键（支持两段弦键，如 Ctrl+K 然后 Ctrl+S）；<kbd>Esc</kbd> 取消，<kbd>Backspace</kbd> 清除绑定</div>}
      <div class="kb-list">
        {filtered.map((c) => {
          const keys = effective(c.id);
          const isRec = recording === c.id;
          const modified = overrides[c.id] !== undefined;
          return (
            <div key={c.id} class={`kb-row${isRec ? ' recording' : ''}`}>
              <span class="kb-cat">{c.category}</span>
              <span class="kb-title">{c.title}<span class="kb-id">{c.id}</span></span>
              <span class="kb-keys">
                {isRec ? <span class="kb-rec-keys">{recKeys.length ? recKeys.map((k, i) => <kbd key={i}>{k}</kbd>) : '按下快捷键…'}</span> : keys.length ? keys.map((k, i) => <kbd key={i}>{prettyKey(k)}</kbd>) : <span class="muted">未绑定</span>}
              </span>
              <button class="vf-btn sm" onClick={() => { setConflict(null); setRecKeys([]); recRef.current = null; setRecording(c.id); }}>{isRec ? '录制中…' : '更改'}</button>
              <button class="vf-btn sm" disabled={!modified} title="恢复默认" onClick={() => { app.setKeyOverride(c.id, null); setConflict(null); }}>重置</button>
            </div>
          );
        })}
        {filtered.length === 0 && <div class="sm-empty">没有匹配的命令</div>}
      </div>
    </div>
  );
}

/* ======================= themes manager ======================= */
function ThemesTab({ app }: { app: AppApi }) {
  const S = app.S;
  const custom = (S.settings.customThemes || []) as ThemeDefinition[];
  const fileRef = useRef<HTMLInputElement>(null);
  const importFile = async (f: File) => {
    try {
      const text = await f.text();
      const json = JSON.parse(text);
      // support VS Code theme (single theme or {themes:[...]}) and our own exported ThemeDefinition
      const list: any[] = Array.isArray(json) ? json : Array.isArray(json.themes) ? json.themes : [json];
      let added = 0;
      const customs = [...(S.settings.customThemes || [])] as any[];
      let last: ThemeDefinition | null = null;
      for (const item of list) {
        const base = item?.colors || item?.tokenColors ? item : item?.theme && (item.theme.colors || item.theme.tokenColors) ? item.theme : null;
        if (base) {
          const id = 'custom-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 6);
          const t = importVscodeTheme({ ...base, name: base.name || f.name.replace(/\.json$/i, '') }, id);
          customs.push(t); last = t; added++;
        } else if (item && item.id && item.bg && item.syntax) {
          const id = 'custom-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 6);
          const t: ThemeDefinition = { ...item, id, custom: true, name: item.name || '导入的主题' };
          customs.push(t); last = t; added++;
        }
      }
      if (!added) { app.notify('未在文件中识别到 VS Code 主题（需要 colors / tokenColors 或主题定义）', 'error'); return; }
      app.applySettings({ customThemes: customs }, { persist: true });
      if (last) app.setTheme(last.id);
      app.notify(`已导入 ${added} 套主题${last ? `：${last.name}` : ''}`, 'success');
    } catch (e) { app.notify(`导入失败：${errorMessage(e)}`, 'error'); }
  };
  const exportTheme = (t: ThemeDefinition) => {
    const blob = new Blob([JSON.stringify(t, null, 2)], { type: 'application/json' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `${t.id}.fntheme.json`; a.click();
    window.setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  };
  const removeCustom = (id: string) => {
    const next = (S.settings.customThemes || []).filter((t: any) => t.id !== id);
    app.applySettings({ customThemes: next }, { persist: true });
    if (S.theme.id === id) app.setTheme(S.settings.darkTheme !== id ? S.settings.darkTheme : 'one-dark');
    app.notify('已删除自定义主题', 'info', { timeout: 1500 });
  };
  return (
    <div class="set-pane">
      <h3 class="set-h">导入与导出</h3>
      <div class="set-note">支持导入 VS Code 颜色主题（.json，含 colors / tokenColors，或包含 themes 数组的扩展主题文件），以及肥牛文本导出的 .fntheme.json。导入后自动出现在主题列表与外观设置中。</div>
      <div class="set-inline-btns">
        <button class="vf-btn primary" onClick={() => fileRef.current?.click()}><Icon name="upload" size={13} /> 导入 VS Code 主题…</button>
        <button class="vf-btn" onClick={() => app.openModal({ type: 'themeEditor' })}><Icon name="palette" size={13} /> 新建自定义主题…</button>
        <input ref={fileRef} type="file" accept=".json,application/json" style={{ display: 'none' }} onChange={(e) => { const f = (e.target as HTMLInputElement).files?.[0]; if (f) void importFile(f); (e.target as HTMLInputElement).value = ''; }} />
      </div>
      <h3 class="set-h">自定义主题（{custom.length}）</h3>
      {custom.length === 0 ? <div class="sm-empty">还没有自定义主题</div> : custom.map((t) => (
        <div key={t.id} class="set-row">
          <div class="set-row-text"><div class="set-label"><span class="sw" style={{ background: t.bg, borderColor: t.accent, display: 'inline-block', verticalAlign: 'middle', marginRight: '8px' }} />{t.name}</div><div class="set-desc">{t.type === 'dark' ? '暗色' : '亮色'} · {t.id}</div></div>
          <div class="set-ctrl">
            <button class="vf-btn sm" onClick={() => app.setTheme(t.id)}>应用</button>
            <button class="vf-btn sm" onClick={() => exportTheme(t)}>导出</button>
            <button class="vf-btn sm danger" onClick={() => removeCustom(t.id)}>删除</button>
          </div>
        </div>
      ))}
      <h3 class="set-h">内置主题（{BUILTIN_THEMES.length}）</h3>
      <div class="theme-swatches">
        {BUILTIN_THEMES.map((t) => (
          <button key={t.id} class={`thm-card${t.id === S.theme.id ? ' on' : ''}`} title={t.name} onClick={() => app.setTheme(t.id)}>
            <span class="thm-preview" style={{ background: t.bg, borderColor: t.border }}><span style={{ background: t.syntax.keyword }} /><span style={{ background: t.syntax.string }} /><span style={{ background: t.syntax.function }} /><span style={{ background: t.accent }} /></span>
            <span class="thm-name">{t.name}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

/* ======================= data & reset ======================= */
function DataTab({ app }: { app: AppApi }) {
  const [info, setInfo] = useState<StateInfo | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const backupRef = useRef<HTMLInputElement>(null);
  const load = () => { api.stateInfo().then((r) => { setInfo(r); setErr(null); }).catch((e) => setErr(errorMessage(e))); };
  useEffect(load, []);
  const [busy, setBusy] = useState(false);
  const act = async (fn: () => Promise<unknown>, okMsg: string) => {
    setBusy(true);
    try { await fn(); app.notify(okMsg, 'success', { timeout: 1800 }); load(); } catch (e) { app.notify(errorMessage(e), 'error'); }
    setBusy(false);
  };
  const exportBackup = () => {
    const st = app.S.settings;
    const backup = {
      app: 'fnpad', kind: 'settings-backup', version: 1, exportedAt: new Date().toISOString(),
      summary: {
        customThemes: (st.customThemes || []).length, snippets: (st.snippets || []).length,
        keyOverrides: Object.keys(st.keymap?.overrides || {}).length, favorites: (st.favorites || []).length,
      },
      settings: st,
    };
    const d = new Date();
    const pad = (n: number) => String(n).padStart(2, '0');
    const stamp = `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}`;
    const blob = new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `fnpad-settings-${stamp}.json`;
    document.body.appendChild(a); a.click(); a.remove();
    window.setTimeout(() => URL.revokeObjectURL(a.href), 3000);
    app.notify('已导出设置备份', 'success', { detail: a.download, timeout: 2400 });
  };
  const importBackupFile = async (file: File) => {
    let parsed: any;
    try {
      const text = await file.text();
      if (text.length > 32 * 1024 * 1024) throw new Error('备份文件过大');
      parsed = JSON.parse(text);
    } catch (e) { app.notify(`读取备份失败：${errorMessage(e)}`, 'error'); return; }
    const src = parsed && typeof parsed === 'object' && parsed.settings && typeof parsed.settings === 'object' ? parsed.settings : parsed;
    if (!src || typeof src !== 'object' || Array.isArray(src)) { app.notify('备份文件格式无法识别', 'error'); return; }
    const base = JSON.parse(JSON.stringify(DEFAULT_SETTINGS)) as any;
    const known = new Set(Object.keys(base));
    const picked = Object.keys(src).filter((k) => known.has(k));
    if (!picked.length) { app.notify('备份文件中没有可识别的设置项', 'error'); return; }
    const merged: any = { ...base };
    for (const k of picked) merged[k] = src[k];
    if (!merged.search || typeof merged.search !== 'object') merged.search = base.search;
    else merged.search = { ...base.search, ...merged.search };
    if (!merged.keymap || typeof merged.keymap !== 'object' || !merged.keymap.overrides || typeof merged.keymap.overrides !== 'object') merged.keymap = { overrides: {} };
    merged.snippets = sanitizeSnippets(Array.isArray(merged.snippets) ? merged.snippets : []);
    if (!Array.isArray(merged.customThemes)) merged.customThemes = [];
    if (!Array.isArray(merged.favorites)) merged.favorites = [];
    if (!Array.isArray(merged.recent)) merged.recent = [];
    if (!Array.isArray(merged.searchHistory)) merged.searchHistory = [];
    if (!Array.isArray(merged.replaceHistory)) merged.replaceHistory = [];
    const themeCount = merged.customThemes.length;
    const snipCount = merged.snippets.length;
    const keyCount = Object.keys(merged.keymap.overrides).length;
    app.openModal({
      type: 'unsaved',
      message: '导入设置备份并覆盖当前设置？',
      detail: `将导入 ${picked.length} 项设置：${themeCount} 个自定义主题、${snipCount} 条代码片段、${keyCount} 项快捷键修改，以及外观、编辑器偏好、收藏与搜索历史。已打开的标签页和会话不受影响；文件图标主题若指向未导入的图标包会自动回退。`,
      buttons: [{ label: '导入并覆盖', value: 'ok', danger: true }, { label: '取消', value: 'cancel', primary: true }],
      resolve: (v) => {
        if (v !== 'ok') return;
        try {
          app.applySettings(merged, { persist: true });
          app.rebuildKeymap();
          app.notify('已导入设置备份', 'success', { detail: `${picked.length} 项设置已应用`, timeout: 2600 });
          app.openModal({ type: 'settings', tab: 'data' });
          app.force();
        } catch (e) { app.notify(`应用设置失败：${errorMessage(e)}`, 'error'); }
      },
    });
  };
  const resetSettings = () => {
    app.openModal({ type: 'unsaved', message: '将全部设置恢复为默认值？', detail: '标签页、会话与最近文件不受影响；自定义主题、快捷键与代码片段修改将被清除。', buttons: [{ label: '恢复默认设置', value: 'ok', danger: true }, { label: '取消', value: 'cancel', primary: true }],
      resolve: (v) => { if (v !== 'ok') return; app.applySettings(JSON.parse(JSON.stringify(DEFAULT_SETTINGS)), { persist: true }); app.rebuildKeymap(); setErr(null); app.notify('已恢复默认设置', 'success'); } });
  };
  const clearSession = () => {
    app.openModal({ type: 'unsaved', message: '清空已保存的会话？', detail: '下次启动将不恢复标签页和分栏布局（当前打开的内容不受影响）。', buttons: [{ label: '清空会话', value: 'ok', danger: true }, { label: '取消', value: 'cancel', primary: true }],
      resolve: (v) => { if (v !== 'ok') return; void api.putSession({}).then(() => app.notify('会话已清空', 'success')).catch((e) => app.notify(errorMessage(e), 'error')); } });
  };
  return (
    <div class="set-pane">
      <h3 class="set-h">后端数据</h3>
      {err && <div class="field-error">{err}</div>}
      {info ? (
        <div class="state-info">
          <div><span>数据目录</span><b class="mono break">{info.stateDir}</b></div>
          <div><span>草稿</span><b>{info.drafts} 个</b></div>
          <div><span>回收站</span><b>{info.trash} 项</b></div>
          <div><span>历史版本</span><b>{info.versionsCount} 份 · {fmtBytes(info.versionsBytes)}</b></div>
          <div><span>设置大小</span><b>{fmtBytes(JSON.stringify(app.S.settings).length)}</b></div>
        </div>
      ) : <div class="muted">正在读取…</div>}
      <div class="set-inline-btns">
        <button class="vf-btn" onClick={load}><Icon name="refresh" size={13} /> 刷新</button>
        <button class="vf-btn" disabled={busy} onClick={() => { setBusy(true); try { app.saveSessionNow(); app.applySettings({ ...app.S.settings }, { persist: true }); app.notify('设置与会话已保存', 'success', { timeout: 1600 }); } finally { setBusy(false); } }}>立即保存设置与会话</button>
        <button class="vf-btn" disabled={busy} onClick={() => void act(() => api.clearDrafts(), '已清空所有草稿')}>清空草稿</button>
        <button class="vf-btn" disabled={busy} onClick={() => app.openModal({ type: 'trash' })}>打开回收站…</button>
      </div>
      <h3 class="set-h">备份与迁移</h3>
      <div class="set-note">备份文件包含全部设置（外观、主题、自定义主题、快捷键覆盖、代码片段、收藏、搜索历史等），可用于迁移到另一台 NAS 或在重装前留档；不包含会话、草稿与已导入的图标包文件。</div>
      <div class="set-inline-btns">
        <button class="vf-btn primary" onClick={exportBackup}><Icon name="download" size={13} /> 导出设置备份…</button>
        <button class="vf-btn" onClick={() => backupRef.current?.click()}><Icon name="upload" size={13} /> 导入设置备份…</button>
        <input ref={backupRef} type="file" accept=".json,application/json" style={{ display: 'none' }}
          onChange={(e) => { const f = (e.target as HTMLInputElement).files?.[0]; if (f) void importBackupFile(f); (e.target as HTMLInputElement).value = ''; }} />
      </div>
      <h3 class="set-h">重置</h3>
      <div class="set-inline-btns">
        <button class="vf-btn" onClick={clearSession}>清空保存的会话</button>
        <button class="vf-btn" onClick={() => app.applySettings({ recent: [], favorites: [], searchHistory: [], replaceHistory: [] }, { persist: true })}>清空最近文件 / 收藏 / 搜索历史</button>
        <button class="vf-btn danger" onClick={resetSettings}>恢复默认设置</button>
      </div>
      <div class="set-note">设置与会话保存在 NAS 上本应用的数据目录（$TRIM_PKGVAR 或 FNPAD_STATE_DIR），随 fnOS 备份一起保留。</div>
    </div>
  );
}

/* ======================= about ======================= */
function AboutTab({ app }: { app: AppApi }) {
  const sys = app.S.sysinfo;
  const [health, setHealth] = useState<Health | null>(null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => { api.health().then(setHealth).catch((e) => setErr(errorMessage(e))); }, []);
  return (
    <div class="set-pane">
      <div class="about-head">
        <img src="./app-icon.svg" alt="" class="about-logo" onError={(e) => { (e.currentTarget as HTMLImageElement).style.display = 'none'; }} />
        <div>
          <div class="about-name">{sys?.name || '肥牛文本'} <span>v{sys?.version || APP_VERSION}</span></div>
          <div class="about-tag">飞牛 fnOS 个人文本编辑器 · 快、低内存、格式全、主题丰富</div>
        </div>
      </div>
      <div class="state-info">
        <div><span>后端版本</span><b>{sys?.version || '—'}（应用 ID：{sys?.app || 'fnpad'}）</b></div>
        <div><span>平台 / 架构</span><b>{sys ? `${sys.platform} / ${sys.arch}` : '—'}</b></div>
        <div><span>运行用户</span><b>{sys?.runUser || '—'} · 访问模式 {sys?.accessMode === 'root' ? 'root（可访问整个 NAS）' : sys?.accessMode || '—'}</b></div>
        <div><span>监听</span><b class="mono break">{sys?.listen || '—'}</b></div>
        <div><span>网关前缀</span><b class="mono">{sys?.gatewayPrefix || '—'}</b></div>
        <div><span>日志文件</span><b class="mono break">{sys?.logFile || '—'}</b></div>
        {health && <>
          <div><span>进程 / 内存</span><b>PID {health.pid} · {health.rssMb.toFixed(2)} MB</b></div>
          <div><span>运行时长</span><b>{fmtUptime(health.uptimeMs)}</b></div>
        </>}
        {err && <div><span>健康检查</span><b class="err">{err}</b></div>}
        <div><span>整文件读取上限</span><b>{fmtBytes(sys?.maxFullReadBytes || 0)}</b></div>
        <div><span>默认分级阈值</span><b>{sys?.defaultThresholds ? `${fmtBytes(sys.defaultThresholds.largeBytes)} / ${fmtBytes(sys.defaultThresholds.hugeBytes)}` : '—'}</b></div>
      </div>
      <h3 class="set-h">快捷键速查</h3>
      <div class="about-keys">
        {[['Ctrl+P', '快速打开文件'], ['Ctrl+Shift+P', '命令面板'], ['Ctrl+F / Ctrl+H', '当前文件查找 / 替换'], ['Ctrl+Shift+F / H', '全局搜索 / 替换'], ['Ctrl+S', '保存'], ['Ctrl+\\', '向右拆分编辑器'], ['Ctrl+Shift+V', 'Markdown 预览分栏'], ['Ctrl+,', '设置'], ['F2 / Delete', '资源管理器重命名 / 删除'], ['Alt+Z', '切换自动换行']].map(([k, d]) => (
          <div key={k} class="ak-row"><span class="ak-keys">{k.split(' ').map((x) => <kbd key={x}>{x}</kbd>)}</span><span>{d}</span></div>
        ))}
      </div>
      <h3 class="set-h">开源许可</h3>
      <div class="set-note">前端基于 Preact、CodeMirror 6、markdown-it、highlight.js、DOMPurify、yaml、fast-xml-parser、PapaParse、sql-formatter；内置主题配色参考各开源主题；文件图标来自 Material Icon Theme、VSCode Icons、Catppuccin Icons（MIT）。完整声明见源码仓库 docs/THIRD_PARTY_NOTICES.md。</div>
    </div>
  );
}

/* ======================= modal shell ======================= */
export function SettingsModal({ m, app }: { m: Extract<ModalState, { type: 'settings' }>; app: AppApi }) {
  const S = app.S;
  const tab = m.tab || S.settingsTab || 'appearance';
  useEffect(() => { if (m.tab) S.settingsTab = m.tab; }, []);
  const switchTab = (id: string) => { S.settingsTab = id; app.S.modal = { type: 'settings', tab: id }; app.force(); };
  return (
    <Modal title="设置" onClose={() => app.closeModal()} width={Math.min(980, window.innerWidth - 24)} className="modal-settings">
      <div class="settings-wrap">
        <nav class="settings-nav">
          {TABS.map((t) => (
            <button key={t.id} class={`settings-nav-item${tab === t.id ? ' on' : ''}`} onClick={() => switchTab(t.id)}><Icon name={t.icon} size={15} /><span>{t.label}</span></button>
          ))}
        </nav>
        <div class="settings-body">
          {tab === 'appearance' && <AppearanceTab app={app} />}
          {tab === 'editor' && <EditorTab app={app} />}
          {tab === 'snippets' && <SnippetsTab app={app} />}
          {tab === 'files' && <FilesTab app={app} />}
          {tab === 'search' && <SearchTab app={app} />}
          {tab === 'large' && <LargeTab app={app} />}
          {tab === 'keyboard' && <KeyboardTab app={app} />}
          {tab === 'themes' && <ThemesTab app={app} />}
          {tab === 'data' && <DataTab app={app} />}
          {tab === 'about' && <AboutTab app={app} />}
        </div>
      </div>
      <div class="modal-actions">
        <span class="modal-hint">设置会立即生效并自动保存</span>
        <div class="flex1" />
        <button class="vf-btn primary" onClick={() => app.closeModal()}>完成</button>
      </div>
    </Modal>
  );
}
