import { useEffect, useState } from 'preact/hooks';
import type { AppApi } from '../state';
import { Icon } from '../icons';
import { fmtBytes, fmtShortTime } from '../util';
import { textStats } from '../markdown';

const ENCODING_LABELS: Record<string, string> = {
  'utf-8': 'UTF-8', 'utf-8-bom': 'UTF-8 BOM', 'utf-16le': 'UTF-16 LE', 'utf-16be': 'UTF-16 BE',
  gb18030: 'GB18030', gbk: 'GBK', big5: 'Big5', 'shift_jis': 'Shift JIS', 'euc-jp': 'EUC-JP', 'euc-kr': 'EUC-KR',
  'windows-1252': 'Windows 1252', 'iso-8859-1': 'ISO 8859-1', 'koi8-r': 'KOI8-R', 'windows-1251': 'Windows 1251',
};

export function encodingLabel(id: string | undefined, name?: string): string {
  if (!id) return 'UTF-8';
  return ENCODING_LABELS[id] || name || id.toUpperCase();
}

export function StatusBar({ app }: { app: AppApi }) {
  const S = app.S;
  const g = app.activeGroup();
  const tab = g?.tabs[g.activeTab];
  const doc = tab && !tab.diff ? S.docs.get(app.docKeyOfTab(tab)) : null;
  const ctrl = doc ? app.getController(doc.key) : null;
  const [, tick] = useState(0);
  useEffect(() => {
    // refresh cursor position on edits/selection without forcing whole app re-render
    const c = app.activeController()?.ctrl;
    if (!c) return;
    const id = window.setInterval(() => tick((x) => x + 1), 400);
    return () => window.clearInterval(id);
  }, [doc?.key]);

  const cur = ctrl && !ctrl.destroyed ? ctrl.getCursor() : null;
  const diags = doc ? S.diagnostics.get(doc.key) || [] : [];
  const errCount = diags.filter((d) => d.severity === 'error').length;
  const warnCount = diags.filter((d) => d.severity === 'warning').length;
  const textDoc = doc && !doc.binary && !doc.image;
  const stats = textDoc && doc.largeMode === 'normal' && doc.text.length < 3 * 1024 * 1024 ? textStats(doc.text) : null;
  const words = stats ? stats.cjk + (stats.words - stats.cjk) : 0;
  const chars = stats ? stats.chars : 0;
  const tabSize = doc?.tabSize ?? S.settings.tabSize;
  const useSpaces = doc?.insertSpaces ?? true;
  const lang = doc && textDoc ? app.langForDoc(doc, (doc.text.split('\n', 1)[0] || '')) : null;
  const isLogDoc = !!doc && !!textDoc && !doc.missing && doc.largeMode !== 'giant' && (lang?.id === 'log' || doc.name.toLowerCase().endsWith('.log'));
  const wrap = ctrl && !ctrl.destroyed ? ctrl.currentWrap() : false;
  const ti = g?.activeTab ?? 0;
  const gid = g?.id || S.activeGroup;

  const posText = () => {
    if (!doc || !textDoc) return '';
    if (!cur) return '';
    if (cur.selLength > 0) {
      const sel = cur.selLength;
      return `已选择 ${sel} 个字符${cur.selLines > 1 ? `（${cur.selLines} 行）` : ''} · 行 ${cur.line}, 列 ${cur.ch}`;
    }
    return `行 ${cur.line}, 列 ${cur.ch}${cur.cursors > 1 ? `（${cur.cursors} 个光标）` : ''}`;
  };

  const saveText = () => {
    if (!doc) return '';
    if (doc.readonly || doc.largeMode === 'giant') return '只读';
    if (S.saveState === 'saving') return '保存中…';
    if (S.saveState === 'error') return '保存失败';
    if (doc.dirty) return '未保存';
    return doc.mtimeMs ? `已保存 ${fmtShortTime(doc.mtimeMs).slice(11)}` : '已保存';
  };

  const onCursorClick = () => app.openModal({ type: 'gotoLine', groupId: gid });

  const docSize = doc ? (doc.binary || doc.image || doc.truncated ? doc.totalBytes || doc.size : (doc.text ? new Blob([doc.text]).size : doc.size)) : 0;

  return (
    <footer class="va-status" role="contentinfo">
      <button class="sg status-side" title="切换侧栏 (Ctrl+B)" onClick={() => app.toggleSidebar()}><Icon name="sidebar" size={14} /></button>
      <button class="sg" title="打开设置 (Ctrl+,)" onClick={() => { S.settingsTab = 'appearance'; app.openModal({ type: 'settings' }); }}><Icon name="sliders" size={13} /></button>
      {doc && textDoc && !doc.missing && (
        <>
          <button class="sg" title="选择文件编码（点击更改）" onClick={() => app.openPicker('encoding', gid, ti)}>
            {encodingLabel(doc.encoding, doc.encodingName)}{doc.bom ? ' BOM' : ''}{doc.encodingManual ? ' •' : ''}
          </button>
          <button class="sg" title="选择行尾序列（点击更改）" onClick={() => app.openPicker('eol', gid, ti)}>
            {doc.eol === 'crlf' ? 'CRLF' : doc.eol === 'cr' ? 'CR' : 'LF'}{doc.eolManual ? ' •' : ''}
          </button>
          <button class="sg" title="选择缩进（点击更改）" onClick={() => app.openPicker('indent', gid, ti)}>
            {useSpaces ? `空格: ${tabSize}` : `制表符: ${tabSize}`}{doc.indentManual ? ' •' : ''}
          </button>
          <button class="sg status-lang" title="选择语言模式 (Ctrl+K M)" onClick={() => app.openPicker('language', gid, ti)}>
            {lang?.name || '纯文本'}
          </button>
          <button class={`sg status-wrap${wrap ? ' on' : ''}`} title={`自动换行：${wrap ? '开' : '关'} (Alt+Z)`} onClick={() => app.toggleWordWrapForTab()}>
            <Icon name="wrap" size={13} /><span>{wrap ? '换行' : '不换行'}</span>
          </button>
        </>
      )}
      {doc?.largeMode === 'large' && <span class="sg badge warn" title="大文件模式：已关闭部分高亮与折叠以提升性能">大文件</span>}
      {isLogDoc && doc?.logBarHidden && (
        <button class="sg" title="显示日志过滤栏" onClick={() => { if (doc) { doc.logBarHidden = false; app.force(); } }}>
          <Icon name="list" size={13} /><span>日志过滤</span>
        </button>
      )}
      {doc?.largeMode === 'huge' && <span class="sg badge warn" title="超大文件模式：已关闭语法高亮、折叠与诊断">超大文件</span>}
      {doc?.largeMode === 'giant' && (
        <button class="sg badge danger" title={doc.giant ? `只读分页浏览：第 ${doc.giant.firstLine}–${doc.giant.lastLine} 行（共 ${doc.giant.totalLines} 行），点击重新读取当前分页` : '只读分页浏览'} onClick={() => app.giantReload(doc)}>只读分页</button>
      )}
      {doc?.tailMode && <button class="sg badge info" title="点击停止实时跟随" onClick={() => app.stopTailFollow(doc)}>● 跟随中</button>}
      {doc?.replacementCount ? <span class="sg badge warn" title="文件中存在无法用当前编码表示的字符，已用 � 替代；保存前请更改编码">替换字符 ×{doc.replacementCount}</span> : null}
      {(errCount > 0 || warnCount > 0) && (
        <button class="sg status-diag" title="点击跳到下一个问题" onClick={() => { const c = app.activeController()?.ctrl; if (c && !c.gotoDiagnostic(1)) app.notify('没有问题', 'info', { timeout: 1200 }); }}>
          {errCount > 0 && <span class="diag-err"><Icon name="error" size={12} /> {errCount}</span>}
          {warnCount > 0 && <span class="diag-warn"><Icon name="warn" size={12} /> {warnCount}</span>}
        </button>
      )}
      <div class="flex1" />
      {doc && textDoc && !doc.missing && cur && (
        <button class="sg" title="转到行/列 (Ctrl+G)" onClick={onCursorClick}>{posText()}</button>
      )}
      {doc && textDoc && !doc.missing && S.settings.showWordCount && (
        <span class="sg" title={`${chars} 个字符 · ${words} 字/词`}>{words} 字</span>
      )}
      {doc && !doc.missing && (
        <span class="sg" title={`文件大小 ${fmtBytes(docSize)}${doc.giant && doc.largeMode === 'giant' ? `（当前分页 ${fmtBytes(doc.giant.end - doc.giant.offset)}，第 ${doc.giant.firstLine}–${doc.giant.lastLine} 行）` : doc.truncated ? `（已加载 ${fmtBytes(doc.loadedBytes)}）` : ''}`}>{fmtBytes(docSize)}</span>
      )}
      {doc?.image && S.imageInfo && (
        <span class="sg">{S.imageInfo.width} × {S.imageInfo.height}</span>
      )}
      {doc && !doc.missing && (
        <button class={`sg status-save ${doc.dirty ? 'dirty' : ''} ${S.saveState === 'error' ? 'err' : ''}`} title={doc.dirty ? '有未保存的修改 · 点击保存 (Ctrl+S)' : '已保存到磁盘；点击与磁盘版本对比'}
          onClick={() => { if (doc.dirty) void app.saveDoc(doc, {}); else if (!doc.binary && !doc.image && !doc.untitled) void app.compareWithDiskForDoc(doc); }}>
          {doc.dirty ? <span class="tdirty" /> : <Icon name={S.saveState === 'error' ? 'warn' : 'check'} size={12} />}
          <span>{saveText()}</span>
        </button>
      )}
      {doc && doc.externalConflict && (
        <button class="sg badge warn" title="磁盘上的文件已被其他程序修改" onClick={() => { const c = doc.externalConflict; if (!c) return; S.modal = null; void app.reloadTabFromDiskAny(doc, true); app.notify(`磁盘文件已变更（${fmtShortTime(c.mtimeMs)}）`, 'info', { timeout: 2000 }); }}>
          <Icon name="warn" size={12} /> 外部已修改
        </button>
      )}
      <button class="sg status-bell" title="通知中心 (Ctrl+Shift+M)" onClick={() => app.openModal({ type: 'notifications' })}>
        <Icon name="bell" size={13} />
        {S.toasts.length > 0 && <span class="bell-count">{S.toasts.length > 9 ? '9+' : S.toasts.length}</span>}
      </button>
    </footer>
  );
}
