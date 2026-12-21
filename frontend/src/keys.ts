export interface CommandDef {
  id: string;
  title: string;
  category: string;
  keys?: string[];       // default keybindings in our normalized format e.g. "Ctrl+Shift+P" or chords "Ctrl+K Ctrl+T"
  aliases?: string[];
}

function mod(): string { return 'Ctrl'; }

export const COMMANDS: CommandDef[] = [
  { id: 'file.save', title: '保存', category: '文件', keys: [`${mod()}+S`], aliases: ['save'] },
  { id: 'file.saveAll', title: '保存全部', category: '文件', keys: [`${mod()}+K ${mod()}+S`] },
  { id: 'file.saveAs', title: '另存为…', category: '文件', keys: [`${mod()}+Shift+S`] },
  { id: 'file.newUntitled', title: '新建文本文件（未命名）', category: '文件', keys: [`${mod()}+N`] },
  { id: 'file.newFile', title: '新建文件…', category: '文件' },
  { id: 'file.newFolder', title: '新建文件夹…', category: '文件' },
  { id: 'file.upload', title: '上传文件…', category: '文件' },
  { id: 'file.open', title: '打开文件…（快速打开）', category: '文件', keys: [`${mod()}+P`] },
  { id: 'file.revert', title: '还原文件', category: '文件' },
  { id: 'file.compareDisk', title: '与磁盘已保存版本对比', category: '文件' },
  { id: 'file.compareClipboard', title: '与剪贴板内容对比', category: '文件', aliases: ['clipboard', 'diff'] },
  { id: 'file.history', title: '打开历史版本…', category: '文件' },
  { id: 'file.info', title: '文件信息', category: '文件' },
  { id: 'file.download', title: '下载当前文件', category: '文件' },
  { id: 'file.export', title: '导出文档（HTML / 纯文本）…', category: '文件', aliases: ['export', 'html', 'pdf', '导出'] },
  { id: 'file.print', title: '打印 / 导出为 PDF…', category: '文件', aliases: ['print', 'pdf', '打印'] },
  { id: 'file.openInNewPage', title: '在新页面中打开（全页显示）', category: '文件', aliases: ['new page', 'fullscreen', '全页', '新页面', '新窗口'] },

  { id: 'edit.undo', title: '撤销', category: '编辑', keys: [`${mod()}+Z`] },
  { id: 'edit.redo', title: '重做', category: '编辑', keys: [`${mod()}+Y`, `${mod()}+Shift+Z`] },
  { id: 'edit.find', title: '查找', category: '编辑', keys: [`${mod()}+F`] },
  { id: 'edit.replace', title: '替换', category: '编辑', keys: [`${mod()}+H`] },
  { id: 'edit.findNext', title: '查找下一个', category: '编辑', keys: ['F3'] },
  { id: 'edit.findPrev', title: '查找上一个', category: '编辑', keys: ['Shift+F3'] },
  { id: 'edit.toggleLineComment', title: '切换行注释', category: '编辑', keys: [`${mod()}+/`] },
  { id: 'edit.toggleBlockComment', title: '切换块注释', category: '编辑', keys: ['Shift+Alt+A'] },
  { id: 'edit.moveLineUp', title: '上移行', category: '编辑', keys: ['Alt+ArrowUp'] },
  { id: 'edit.moveLineDown', title: '下移行', category: '编辑', keys: ['Alt+ArrowDown'] },
  { id: 'edit.copyLineUp', title: '向上复制行', category: '编辑', keys: ['Shift+Alt+ArrowUp'] },
  { id: 'edit.copyLineDown', title: '向下复制行', category: '编辑', keys: ['Shift+Alt+ArrowDown'] },
  { id: 'edit.deleteLine', title: '删除行', category: '编辑', keys: [`${mod()}+Shift+K`] },
  { id: 'edit.insertLineBefore', title: '在上方插入新行', category: '编辑', keys: [`${mod()}+Shift+Enter`] },
  { id: 'edit.insertLineAfter', title: '在下方插入新行', category: '编辑', keys: [`${mod()}+Enter`] },
  { id: 'edit.indent', title: '增加缩进', category: '编辑', keys: [`${mod()}+]`] },
  { id: 'edit.outdent', title: '减少缩进', category: '编辑', keys: [`${mod()}+[`] },
  { id: 'edit.formatDocument', title: '格式化文档', category: '编辑', keys: ['Shift+Alt+F'] },
  { id: 'edit.formatSelection', title: '格式化选区', category: '编辑', keys: [`${mod()}+K ${mod()}+F`] },
  { id: 'edit.minify', title: '压缩 JSON', category: '编辑' },
  { id: 'edit.transformUpper', title: '转换为大写', category: '编辑' },
  { id: 'edit.transformLower', title: '转换为小写', category: '编辑' },
  { id: 'edit.transformTitle', title: '转换为标题首字母大写', category: '编辑' },
  { id: 'edit.sortAsc', title: '对行升序排序', category: '编辑' },
  { id: 'edit.sortDesc', title: '对行降序排序', category: '编辑' },
  { id: 'edit.deleteDuplicateLines', title: '删除重复行', category: '编辑' },
  { id: 'edit.reverseLines', title: '反转行序', category: '编辑' },
  { id: 'edit.trimTrailing', title: '修剪行尾空白', category: '编辑' },
  { id: 'edit.deleteLeading', title: '删除行首空白', category: '编辑' },
  { id: 'edit.joinLines', title: '合并行', category: '编辑' },
  { id: 'edit.commentStyle', title: '当前语言不支持注释', category: '编辑' },
  { id: 'edit.convertToSpaces', title: '将缩进转换为空格', category: '编辑' },
  { id: 'edit.convertToTabs', title: '将缩进转换为制表符', category: '编辑' },
  { id: 'edit.selectAllMatches', title: '选中全部查找匹配项', category: '编辑', keys: [`${mod()}+Shift+L`] },
  { id: 'edit.addNextMatch', title: '选择下一个匹配项', category: '编辑', keys: [`${mod()}+D`] },

  { id: 'tool.base64Encode', title: 'Base64 编码（选区或全文）', category: '转换', aliases: ['base64', 'encode'] },
  { id: 'tool.base64Decode', title: 'Base64 解码（选区或全文）', category: '转换', aliases: ['base64', 'decode'] },
  { id: 'tool.urlEncode', title: 'URL 编码（encodeURIComponent）', category: '转换', aliases: ['url', 'encode'] },
  { id: 'tool.urlDecode', title: 'URL 解码（decodeURIComponent）', category: '转换', aliases: ['url', 'decode'] },
  { id: 'tool.jsonEscape', title: '转义为 JSON 字符串', category: '转换', aliases: ['escape', 'json'] },
  { id: 'tool.jsonUnescape', title: '反转义 JSON 字符串', category: '转换', aliases: ['unescape', 'json'] },
  { id: 'tool.jsonToYaml', title: 'JSON 转换为 YAML', category: '转换', aliases: ['yaml'] },
  { id: 'tool.yamlToJson', title: 'YAML 转换为 JSON', category: '转换', aliases: ['yaml', 'json'] },
  { id: 'tool.timestampToDate', title: '时间戳转换为日期时间', category: '转换', aliases: ['timestamp'] },
  { id: 'tool.dateToTimestamp', title: '日期时间转换为时间戳', category: '转换', aliases: ['timestamp'] },
  { id: 'tool.insertTimestamp', title: '插入当前 Unix 时间戳', category: '转换', aliases: ['timestamp'] },
  { id: 'tool.insertDateTime', title: '插入当前日期时间', category: '转换', aliases: ['date', 'time'] },
  { id: 'tool.insertUuid', title: '插入 UUID', category: '转换', aliases: ['uuid', 'guid'] },
  { id: 'tool.hashSha1', title: '计算 SHA-1 哈希并复制', category: '转换', aliases: ['sha1', 'hash'] },
  { id: 'tool.hashSha256', title: '计算 SHA-256 哈希并复制', category: '转换', aliases: ['sha256', 'hash'] },

  { id: 'bookmark.toggle', title: '切换行书签', category: '书签', keys: ['Ctrl+Alt+B'], aliases: ['bookmark'] },
  { id: 'bookmark.next', title: '下一个书签', category: '书签', keys: ['Ctrl+F2'], aliases: ['bookmark'] },
  { id: 'bookmark.prev', title: '上一个书签', category: '书签', keys: ['Ctrl+Shift+F2'], aliases: ['bookmark'] },
  { id: 'bookmark.clear', title: '清除所有书签', category: '书签', aliases: ['bookmark'] },

  { id: 'snippet.insert', title: '插入代码片段…', category: '代码片段', aliases: ['snippet', 'template', '片段', '模板'] },
  { id: 'snippet.manage', title: '管理代码片段…', category: '代码片段', aliases: ['snippet', '片段', '模板'] },

  { id: 'md.insertToc', title: 'Markdown: 插入目录（TOC）', category: 'Markdown', aliases: ['toc', '目录', 'markdown'] },
  { id: 'md.formatTables', title: 'Markdown: 格式化文档中的所有表格', category: 'Markdown', aliases: ['table', '表格', 'markdown'] },
  { id: 'md.checkLinks', title: 'Markdown: 检查链接与图片', category: 'Markdown', aliases: ['link', '链接', 'check', 'markdown'] },

  { id: 'go.line', title: '转到行/列…', category: '转到', keys: [`${mod()}+G`] },
  { id: 'go.symbol', title: '转到符号…', category: '转到', keys: [`${mod()}+Shift+O`] },
  { id: 'go.bracket', title: '转到匹配的括号', category: '转到', keys: [`${mod()}+Shift+\\`] },
  { id: 'go.breadcrumb', title: '聚焦到面包屑导航', category: '转到', keys: [`${mod()}+Shift+.`], aliases: ['breadcrumb', '面包屑', '路径'] },
  { id: 'go.back', title: '导航后退', category: '转到', keys: ['Alt+ArrowLeft'] },
  { id: 'go.forward', title: '导航前进', category: '转到', keys: ['Alt+ArrowRight'] },
  { id: 'go.nextProblem', title: '下一个问题', category: '转到', keys: ['F8'] },
  { id: 'go.prevProblem', title: '上一个问题', category: '转到', keys: ['Shift+F8'] },
  { id: 'go.fold', title: '折叠光标处', category: '转到', keys: [`${mod()}+Shift+[`] },
  { id: 'go.unfold', title: '展开光标处', category: '转到', keys: [`${mod()}+Shift+]`] },
  { id: 'go.toggleFold', title: '切换折叠', category: '转到', keys: [`${mod()}+K ${mod()}+L`] },
  { id: 'go.foldAll', title: '折叠全部', category: '转到', keys: [`${mod()}+K ${mod()}+0`] },
  { id: 'go.unfoldAll', title: '展开全部', category: '转到', keys: [`${mod()}+K ${mod()}+J`] },

  { id: 'view.commandPalette', title: '显示所有命令', category: '视图', keys: [`${mod()}+Shift+P`, 'F1'] },
  { id: 'view.toggleSidebar', title: '切换侧栏', category: '视图', keys: [`${mod()}+B`] },
  { id: 'view.explorer', title: '聚焦资源管理器', category: '视图', keys: [`${mod()}+Shift+E`] },
  { id: 'view.outline', title: '显示大纲', category: '视图', keys: [`${mod()}+Shift+U`], aliases: ['outline', 'symbol', '大纲'] },
  { id: 'view.todos', title: 'TODO / FIXME 标记面板', category: '视图', keys: [`${mod()}+Shift+Y`], aliases: ['todo', 'fixme', '标记', '待办'] },
  { id: 'view.search', title: '全局搜索', category: '视图', keys: [`${mod()}+Shift+F`] },
  { id: 'view.replaceGlobal', title: '全局替换', category: '视图', keys: [`${mod()}+Shift+H`] },
  { id: 'view.searchDetails', title: '切换搜索详情', category: '视图', keys: [`${mod()}+Shift+J`] },
  { id: 'view.splitRight', title: '向右拆分编辑器', category: '视图', keys: [`${mod()}+\\`] },
  { id: 'view.splitDown', title: '向下拆分编辑器', category: '视图' },
  { id: 'view.layoutMenu', title: '编辑器布局…', category: '视图', keys: [`${mod()}+K ${mod()}+\\`] },
  { id: 'view.mergeGroups', title: '合并所有编辑器组', category: '视图' },
  { id: 'view.resetLayout', title: '重置布局', category: '视图' },
  { id: 'view.group1', title: '聚焦第 1 个编辑器组', category: '视图', keys: [`${mod()}+1`] },
  { id: 'view.group2', title: '聚焦第 2 个编辑器组', category: '视图', keys: [`${mod()}+2`] },
  { id: 'view.group3', title: '聚焦第 3 个编辑器组', category: '视图', keys: [`${mod()}+3`] },
  { id: 'view.group4', title: '聚焦第 4 个编辑器组', category: '视图', keys: [`${mod()}+4`] },
  { id: 'view.closeTab', title: '关闭当前标签', category: '标签', keys: [`${mod()}+W`] },
  { id: 'view.closeAllTabs', title: '关闭组内全部标签', category: '标签', keys: [`${mod()}+K ${mod()}+W`] },
  { id: 'view.closeOtherGroups', title: '关闭其他编辑器组', category: '视图', keys: [`${mod()}+K U`] },
  { id: 'view.restoreClosed', title: '恢复刚关闭的标签', category: '标签', keys: [`${mod()}+Shift+T`] },
  { id: 'view.nextTab', title: '下一个标签', category: '标签', keys: [`${mod()}+Tab`, `${mod()}+PageDown`] },
  { id: 'view.prevTab', title: '上一个标签', category: '标签', keys: [`${mod()}+Shift+Tab`, `${mod()}+PageUp`] },
  { id: 'view.previewToggle', title: '切换 Markdown 预览分栏', category: '视图', keys: [`${mod()}+Shift+V`] },
  { id: 'view.wordWrap', title: '切换自动换行', category: '视图', keys: ['Alt+Z'] },
  { id: 'view.zoomIn', title: '放大编辑器字号', category: '视图', keys: [`${mod()}+=`] },
  { id: 'view.zoomOut', title: '缩小编辑器字号', category: '视图', keys: [`${mod()}+-`] },
  { id: 'view.zoomReset', title: '重置编辑器字号', category: '视图', keys: [`${mod()}+0`] },
  { id: 'view.notifications', title: '打开通知中心', category: '视图', keys: [`${mod()}+Shift+M`] },
  { id: 'view.whitespace', title: '切换渲染空白字符', category: '视图' },
  { id: 'view.stickyScroll', title: '切换粘性滚动', category: '视图' },
  { id: 'view.wordCount', title: '切换字数统计', category: '视图' },
  { id: 'view.tailFollow', title: '切换日志实时跟随', category: '视图', keys: [`${mod()}+Alt+L`] },
  { id: 'view.trash', title: '打开回收站', category: '视图' },
  { id: 'view.pinTab', title: '固定/取消固定标签', category: '标签' },

  { id: 'pref.settings', title: '打开设置', category: '首选项', keys: [`${mod()}+,`] },
  { id: 'pref.theme', title: '首选项: 颜色主题…', category: '首选项', keys: [`${mod()}+K ${mod()}+T`] },
  { id: 'pref.iconTheme', title: '首选项: 文件图标主题…', category: '首选项' },
  { id: 'pref.language', title: '更改语言模式…', category: '首选项', keys: [`${mod()}+K M`] },
  { id: 'pref.encoding', title: '更改文件编码…', category: '首选项', keys: [`${mod()}+K E`] },
  { id: 'pref.eol', title: '更改行尾序列…', category: '首选项' },
  { id: 'pref.indent', title: '更改缩进…', category: '首选项' },
  { id: 'pref.keyboard', title: '打开键盘快捷方式', category: '首选项' },
  { id: 'pref.copyPath', title: '复制当前文件路径', category: '首选项', keys: ['Shift+Alt+C'] },

  { id: 'workbench.focusExplorer', title: '聚焦到资源管理器', category: '视图', keys: [`${mod()}+Shift+E`] },
  { id: 'workbench.togglePreviewTab', title: '切换预览标签（单击打开）', category: '标签' },
];

export const COMMAND_MAP = new Map(COMMANDS.map((c) => [c.id, c]));

/** Normalize a KeyboardEvent into our key string e.g. "Ctrl+Shift+P", "Alt+ArrowUp", "F3". */
export function keyEventToString(e: KeyboardEvent): string {
  const parts: string[] = [];
  const isMac = /Mac|iPhone|iPad/.test(navigator.platform || '');
  const modKey = isMac ? e.metaKey : e.ctrlKey;
  if (modKey) parts.push('Ctrl');
  if (e.altKey) parts.push('Alt');
  if (e.shiftKey) parts.push('Shift');
  let k = e.key;
  if (k === ' ') k = 'Space';
  else if (k === 'Escape') k = 'Esc';
  else if (k === 'ArrowUp') k = 'ArrowUp';
  // letters uppercase, but keep punctuation
  if (k.length === 1 && /[a-z]/.test(k)) k = k.toUpperCase();
  if (k === 'Dead' || k === 'Unidentified' || k === 'Process') return '';
  // Shift + digit yields symbols like '*' — use e.code for digits when shift is held
  if (e.shiftKey && /^Digit\d$/.test(e.code)) k = e.code.slice(5);
  if (e.code === 'Backslash') k = '\\';
  if (e.code === 'Comma') k = ',';
  if (e.code === 'Period') k = '.';
  if (e.code === 'Equal' || e.code === 'NumpadAdd') k = e.key === '+' || e.code === 'NumpadAdd' ? '=' : '=';
  if (e.code === 'Minus' || e.code === 'NumpadSubtract') k = '-';
  if (e.code === 'BracketLeft') k = '[';
  if (e.code === 'BracketRight') k = ']';
  if (e.code === 'Slash') k = '/';
  if (e.code === 'Backquote') k = '`';
  if (e.code === 'Semicolon') k = ';';
  if (e.code === 'Quote') k = "'";
  if (e.code === 'Tab') k = 'Tab';
  if (e.code === 'Enter') k = 'Enter';
  if (e.code === 'Space') k = 'Space';
  parts.push(k);
  return parts.join('+');
}

export function normalizeKeyString(s: string): string {
  return s.split(' ').map((combo) => {
    const parts = combo.split('+').map((p) => p.trim()).filter(Boolean);
    const mods: string[] = [];
    let key = '';
    for (const p of parts) {
      const lp = p.toLowerCase();
      if (lp === 'ctrl' || lp === 'control' || lp === 'cmdorctrl' || lp === 'mod') mods.push('Ctrl');
      else if (lp === 'shift') mods.push('Shift');
      else if (lp === 'alt' || lp === 'option') mods.push('Alt');
      else if (lp === 'meta' || lp === 'cmd' || lp === 'win') mods.push('Meta');
      else key = p.length === 1 ? p.toUpperCase() : p;
    }
    // canonical modifier order: Ctrl, Shift, Alt, Meta
    const order = ['Ctrl', 'Shift', 'Alt', 'Meta'];
    mods.sort((a, b) => order.indexOf(a) - order.indexOf(b));
    return [...mods, key].join('+');
  }).join(' ');
}

export function prettyKey(s: string): string {
  return s.split(' ').map((combo) => combo.split('+').map((p) => {
    switch (p) {
      case 'Ctrl': return 'Ctrl';
      case 'ArrowUp': return '↑';
      case 'ArrowDown': return '↓';
      case 'ArrowLeft': return '←';
      case 'ArrowRight': return '→';
      case 'Backslash': return '\\';
      default: return p;
    }
  }).join('+')).join(' ');
}
