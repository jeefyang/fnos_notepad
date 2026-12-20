(() => {
  /* ---------- icons ---------- */
  const ICONS = {
    chevronR: 'M9 6l6 6-6 6',
    chevronD: 'M6 9l6 6 6-6',
    close: 'M6 6l12 12M18 6L6 18',
    plus: 'M12 5v14M5 12h14',
    folder: 'M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7z',
    fileplus: 'M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8l-5-5zM14 3v5h5M12 11v6M9 14h6',
    folderplus: 'M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7zM12 10v6M9 13h6',
    upload: 'M12 17V5M7 10l5-5 5 5M4 19h16',
    download: 'M12 5v12M7 12l5 5 5-5M4 19h16',
    search: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM21 21l-4.3-4.3',
    sliders: 'M4 21v-7M4 10V3M12 21v-9M12 8V3M20 21v-5M20 12V3M1 14h6M9 8h6M17 16h6',
    palette: ['M12 3a9 9 0 1 0 0 18c1.1 0 1.8-.9 1.8-1.9 0-.5-.2-.9-.5-1.3-.3-.4-.5-.8-.5-1.3 0-1 .8-1.9 1.9-1.9H17a4 4 0 0 0 4-4c0-4.2-4-8.2-9-8.2z', '<circle cx="7.5" cy="10.5" r="1" fill="currentColor" stroke="none"/><circle cx="12" cy="7.5" r="1" fill="currentColor" stroke="none"/><circle cx="16.5" cy="10.5" r="1" fill="currentColor" stroke="none"/>'],
    save: 'M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2zM7 3v6h8V3M7 21v-7h10v7',
    menu: 'M3 6h18M3 12h18M3 18h18',
    more: '<circle cx="5" cy="12" r="1.6" fill="currentColor" stroke="none"/><circle cx="12" cy="12" r="1.6" fill="currentColor" stroke="none"/><circle cx="19" cy="12" r="1.6" fill="currentColor" stroke="none"/>',
    refresh: 'M21 12a9 9 0 1 1-2.6-6.4M21 3v6h-6',
    sidebar: 'M3 4h18v16H3zM9 4v16',
    undo: 'M9 14L4 9l5-5M4 9h11a5 5 0 0 1 0 10h-3',
    redo: 'M15 14l5-5-5-5M20 9H9a5 5 0 0 0 0 10h3',
    eye: ['M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z', '<circle cx="12" cy="12" r="3"/>'],
    check: 'M20 6L9 17l-5-5',
    clock: ['<circle cx="12" cy="12" r="9"/>', 'M12 7v5l3 2'],
    collapse: 'M7 14l5-5 5 5M7 20l5-5 5 5',
    list: 'M8 6h13M8 12h13M8 18h13M3.5 6h.01M3.5 12h.01M3.5 18h.01',
    copy: '<rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>',
    cut: ['<circle cx="6" cy="6" r="3"/>', '<circle cx="6" cy="18" r="3"/>', 'M20 4L8.12 15.88M14.47 14.48L20 20M8.12 8.12L12 12'],
    paste: '<rect x="8" y="2" width="8" height="4" rx="1"/><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/>',
    rename: 'M4 20h4l10.5-10.5a2.1 2.1 0 0 0-3-3L5 17v3zM13.5 6.5l3 3',
    trash: 'M3 6h18M8 6V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2M6 6l1 14a1 1 0 0 0 1 1h8a1 1 0 0 0 1-1l1-14M10 11v6M14 11v6',
    star: 'M12 3l2.8 5.7 6.2.9-4.5 4.4 1.1 6.2L12 17.3 6.4 20.2 7.5 14 3 9.6l6.2-.9L12 3z',
    history: 'M3 12a9 9 0 1 0 3-6.7M3 4v5h5M12 7v5l3 2',
    external: 'M14 4h6v6M20 4l-8 8M10 6H6a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-4',
    chevronRight: 'M9 6l6 6-6 6',
  };

  const icon = (name, cls = '') => {
    const def = ICONS[name];
    if (!def) return '';
    const inner = Array.isArray(def) ? def.join('') : def;
    return `<svg class="ic ${cls}" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${inner}</svg>`;
  };

  const checkSvg = '<svg class="ck" viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6L9 17l-5-5"/></svg>';

  /* ---------- status bar switch menus (encoding / eol / indent / language) ---------- */
  const MENU_DATA = {
    enc: {
      title: '文件编码',
      subtitle: '探测结果：UTF-8（无 BOM）',
      searchable: true,
      searchPlaceholder: '搜索编码或别名…',
      value: 'UTF-8',
      sections: [
        { label: '常用', items: [
          { id: 'auto', name: '自动探测', desc: '每次打开重新检测' },
          { id: 'utf8', name: 'UTF-8', desc: '当前', sel: true },
          { id: 'utf8bom', name: 'UTF-8 with BOM', desc: 'EF BB BF' },
          { id: 'gb18030', name: 'GB18030', desc: '兼容 GBK / GB2312' },
          { id: 'big5', name: 'Big5', desc: '繁体中文' },
          { id: 'shiftjis', name: 'Shift_JIS', desc: '日文' },
          { id: 'eucjp', name: 'EUC-JP', desc: '日文' },
          { id: 'iso2022jp', name: 'ISO-2022-JP', desc: '日文邮件' },
          { id: 'euckr', name: 'EUC-KR', desc: '韩文' },
          { id: 'utf16le', name: 'UTF-16 LE', desc: 'Windows 记事本' },
          { id: 'utf16be', name: 'UTF-16 BE', desc: '无 BOM 时需手动指定' },
          { id: 'win1252', name: 'Windows-1252', desc: '西欧 · ISO-8859-1 兼容' },
        ] },
        { label: '其他单字节编码（27 种）', items: [
          { id: 'win1250', name: 'Windows-1250', desc: '中欧' },
          { id: 'win1251', name: 'Windows-1251', desc: '西里尔 / 俄文' },
          { id: 'win1253', name: 'Windows-1253', desc: '希腊' },
          { id: 'win1254', name: 'Windows-1254', desc: '土耳其' },
          { id: 'win1255', name: 'Windows-1255', desc: '希伯来' },
          { id: 'win1256', name: 'Windows-1256', desc: '阿拉伯' },
          { id: 'win1257', name: 'Windows-1257', desc: '波罗的海' },
          { id: 'win1258', name: 'Windows-1258', desc: '越南' },
          { id: 'win874', name: 'Windows-874', desc: '泰文' },
          { id: 'koi8r', name: 'KOI8-R', desc: '俄文' },
          { id: 'koi8u', name: 'KOI8-U', desc: '乌克兰文' },
          { id: 'iso8859_2', name: 'ISO-8859-2', desc: '中欧' },
          { id: 'iso8859_3', name: 'ISO-8859-3', desc: '南欧' },
          { id: 'iso8859_4', name: 'ISO-8859-4', desc: '波罗的海' },
          { id: 'iso8859_5', name: 'ISO-8859-5', desc: '西里尔' },
          { id: 'iso8859_6', name: 'ISO-8859-6', desc: '阿拉伯' },
          { id: 'iso8859_7', name: 'ISO-8859-7', desc: '希腊' },
          { id: 'iso8859_8', name: 'ISO-8859-8', desc: '希伯来' },
          { id: 'iso8859_8i', name: 'ISO-8859-8-I', desc: '希伯来（逻辑序）' },
          { id: 'iso8859_10', name: 'ISO-8859-10', desc: '北欧' },
          { id: 'iso8859_13', name: 'ISO-8859-13', desc: '波罗的海' },
          { id: 'iso8859_14', name: 'ISO-8859-14', desc: '凯尔特' },
          { id: 'iso8859_15', name: 'ISO-8859-15', desc: '西欧（含 €）' },
          { id: 'iso8859_16', name: 'ISO-8859-16', desc: '东南欧' },
          { id: 'macintosh', name: 'Macintosh', desc: 'MacRoman 西欧' },
          { id: 'xmaccyrillic', name: 'x-mac-cyrillic', desc: 'MacCyrillic 俄文' },
          { id: 'ibm866', name: 'IBM866', desc: 'DOS 西里尔' },
        ] },
      ],
      modes: [
        { id: 'transcode', label: '保存时转为该编码', desc: '不改当前内容，保存时按新编码写回', on: true },
        { id: 'reload', label: '按该编码重新解码', desc: '重新读取文件并纠正乱码（丢弃未保存修改）' },
      ],
      foot: '覆盖 encoding_rs 全部常用文本编码：GBK/GB2312 兼容于 GB18030，ISO-8859-1 按浏览器惯例等同 Windows-1252；手动指定后显示 • 标记',
    },
    eol: {
      title: '换行符',
      value: 'LF',
      sections: [ { label: '行尾序列', items: [
        { id: 'lf', name: 'LF', desc: '\\n · Linux / NAS', sel: true },
        { id: 'crlf', name: 'CRLF', desc: '\\r\\n · Windows' },
        { id: 'cr', name: 'CR', desc: '\\r · 旧 Mac' },
      ] } ],
      foot: '切换时转换当前文档并标记未保存。',
    },
    ind: {
      title: '缩进',
      value: '空格: 2',
      sections: [ { label: '缩进方式', items: [
        { id: 'sp2', name: '空格: 2', desc: '检测结果', sel: true },
        { id: 'sp4', name: '空格: 4', desc: '' },
        { id: 'sp8', name: '空格: 8', desc: '' },
        { id: 'tab', name: 'Tab', desc: '制表符宽度 4' },
      ] } ],
      foot: '仅影响当前文件与之后新输入的内容。',
    },
    lang: {
      title: '语言模式',
      subtitle: '自动探测：Markdown',
      searchable: true,
      value: 'Markdown',
      sections: [
        { label: '自动', items: [ { id: 'auto', name: '自动探测', desc: '按文件名 / 扩展名 / shebang' } ] },
        { label: '常用', items: [
          { id: 'plain', name: '纯文本', desc: '无高亮' },
          { id: 'md', name: 'Markdown', desc: '.md .markdown', sel: true },
          { id: 'json', name: 'JSON', desc: '.json .jsonc' },
          { id: 'yaml', name: 'YAML', desc: '.yml .yaml' },
          { id: 'toml', name: 'TOML', desc: '.toml' },
          { id: 'xml', name: 'XML', desc: '.xml' },
          { id: 'html', name: 'HTML', desc: '.html .htm' },
          { id: 'js', name: 'JavaScript', desc: '.js .mjs .cjs' },
          { id: 'ts', name: 'TypeScript', desc: '.ts .tsx' },
          { id: 'py', name: 'Python', desc: '.py' },
          { id: 'sh', name: 'Shell / Bash', desc: '.sh .bash' },
          { id: 'sql', name: 'SQL', desc: '.sql' },
          { id: 'ini', name: 'INI / Properties', desc: '.ini .conf .properties' },
          { id: 'log', name: '日志', desc: '.log .out .err' },
          { id: 'dockerfile', name: 'Dockerfile', desc: 'Dockerfile' },
          { id: 'nginx', name: 'Nginx 配置', desc: 'nginx.conf' },
        ] },
      ],
      foot: '全部 140+ 语言可搜索（列表占位 16 项）；切换立即生效，重开文件后保持。',
    },
  };
  const MENU_OPEN = { enc: false, eol: false, ind: false, lang: false };

  const menuItemHTML = (m, it) => `
    <button class="sm-item${it.sel ? ' on' : ''}" data-menu-item="${m}" data-id="${it.id}"><span class="sm-ck">${it.sel ? checkSvg : ''}</span><span class="sm-name">${it.name}</span><span class="sm-desc">${it.desc || ''}</span></button>`;

  const statusMenuHTML = (m) => {
    const d = MENU_DATA[m];
    const secs = d.sections.map((s) => `
      <div class="sm-sec"><div class="sm-label">${s.label}</div>${s.items.map((it) => menuItemHTML(m, it)).join('')}</div>`).join('');
    const modes = d.modes ? `
      <div class="sm-sec sm-modes"><div class="sm-label">选择编码后的处理方式</div>
        ${d.modes.map((x) => `<button class="sm-mode${x.on ? ' on' : ''}" data-menu-mode="${x.id}"><span class="rad"></span><span class="sm-mode-main"><span class="sm-name">${x.label}</span><span class="sm-desc">${x.desc}</span></span></button>`).join('')}
      </div>` : '';
    const search = d.searchable ? `<div class="sm-search"><span class="sr-ic">${icon('search', 'sm')}</span><input class="sm-input" placeholder="${d.searchPlaceholder || '搜索语言或扩展名…'}" spellcheck="false"></div>` : '';
    return `
    <div class="sm-pop" data-menu="${m}">
      <div class="sm-head"><span class="sm-title">${d.title}</span>${d.subtitle ? `<span class="sm-sub">${d.subtitle}</span>` : ''}</div>
      ${search}
      <div class="sm-list">${secs}</div>
      ${modes}
      <div class="sm-foot">${d.foot}</div>
    </div>`;
  };

  const statusItemsHTML = (state) => `
      <span class="sg-wrap" data-menu="enc">
        <button class="sg sg-btn${state.manual.enc ? ' manual' : ''}" title="文件编码：点击切换（Ctrl+K E）"><span class="sg-label">${state.enc}</span><i class="mdot"></i></button>
        ${statusMenuHTML('enc')}
      </span>
      <span class="sg-wrap" data-menu="eol">
        <button class="sg sg-btn${state.manual.eol ? ' manual' : ''}" title="换行符：点击切换"><span class="sg-label">${state.eol}</span><i class="mdot"></i></button>
        ${statusMenuHTML('eol')}
      </span>
      <span class="sg-wrap" data-menu="ind">
        <button class="sg sg-btn${state.manual.ind ? ' manual' : ''}" title="缩进：点击切换"><span class="sg-label">${state.ind}</span><i class="mdot"></i></button>
        ${statusMenuHTML('ind')}
      </span>
      <span class="sg-wrap" data-menu="lang">
        <button class="sg sg-btn${state.manual.lang ? ' manual' : ''}" title="语言模式：点击切换（Ctrl+K M）"><span class="sg-label">${state.lang}</span><i class="mdot"></i></button>
        ${statusMenuHTML('lang')}
      </span>`;

  const VF_STATUS_INIT = {
    enc: 'UTF-8', eol: 'LF', ind: '空格: 2', lang: 'Markdown',
    manual: { enc: false, eol: false, ind: false, lang: false },
  };

  /* ---------- markdown sample -> highlighted lines ---------- */
  const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

  const inline = (s) => {
    s = s.replace(/`([^`]+)`/g, '<span class="tk-str">`$1`</span>');
    s = s.replace(/\*\*([^*]+)\*\*/g, '<span class="tk-strong">**$1**</span>');
    s = s.replace(/\[([^\]]+)\]\(([^)]+)\)/g, '<span class="tk-hd">[$1]</span><span class="tk-cm">($2)</span>');
    return s;
  };

  const highlightMarkdown = (src) => {
    const out = [];
    let fence = false;
    for (const raw of src.split('\n')) {
      let line;
      if (/^```/.test(raw)) {
        line = `<span class="tk-cm">${esc(raw)}</span>`;
        fence = !fence;
      } else if (fence) {
        if (/^\s*#/.test(raw)) {
          line = `<span class="tk-cm">${esc(raw)}</span>`;
        } else {
          let h = esc(raw);
          h = h.replace(/^(\s*)([a-z][\w-]*)/, '$1<span class="tk-fn">$2</span>');
          h = h.replace(/(\s)(-[\w-]+)/g, '$1<span class="tk-type">$2</span>');
          h = h.replace(/(\$\([^)]*\))/g, '<span class="tk-str">$1</span>');
          line = h;
        }
      } else {
        let m;
        if ((m = raw.match(/^(#{1,6})(\s+)(.*)$/))) {
          line = `<span class="tk-op">${m[1]}</span>${m[2]}<span class="tk-hd">${inline(esc(m[3]))}</span>`;
        } else if (/^\s*>/.test(raw)) {
          line = `<span class="tk-cm">${inline(esc(raw))}</span>`;
        } else if (/^\s*\|/.test(raw)) {
          if (/^\s*\|[\s\-:|]+\|\s*$/.test(raw)) {
            line = `<span class="tk-cm">${esc(raw)}</span>`;
          } else {
            const cells = raw.split('|');
            line = cells.map((c, i) => {
              if (i === 0 || i === cells.length - 1) return esc(c);
              const t = i === 1 ? 'tk-prop' : 'tk-str';
              return `<span class="${t}">${inline(esc(c))}</span>`;
            }).join('<span class="tk-punct">|</span>');
          }
        } else if ((m = raw.match(/^(\s*)([-*+])(\s+)(.*)$/))) {
          line = `${m[1]}<span class="tk-kw">${m[2]}</span>${m[3]}${inline(esc(m[4]))}`;
        } else {
          line = inline(esc(raw));
        }
      }
      out.push(line);
    }
    return out;
  };

  const SAMPLE = document.getElementById('sample-md').textContent.trim();
  const LINES = highlightMarkdown(SAMPLE);
  const codeHTML = (active = 7) => LINES.map((h, i) =>
    `<div class="line${i + 1 === active ? ' active' : ''}"><span class="ln">${i + 1}</span><span class="lc">${h || ' '}</span></div>`
  ).join('');

  /* ---------- file icon engine (VS Code icon themes: Material Icon Theme / VSCode Icons / Catppuccin Icons) ---------- */
  const ICON_PACK_IDS = ['material', 'vscode', 'catppuccin'];
  let iconPackId = 'material';
  let iconPackCache = null;
  const iconPack = () => {
    if (iconPackCache) return iconPackCache;
    const all = (typeof window !== 'undefined' && window.FNPAD_ICON_PACKS) || {};
    iconPackCache = all[iconPackId] || null;
    return iconPackCache;
  };
  const iconFileId = (name, pack = iconPack()) => {
    if (!pack) return '';
    const { map, icons } = pack;
    const lower = name.toLowerCase();
    const pick = (id) => (id && icons[id] ? id : '');
    let id = pick(map.files[lower]) || pick(map.files[name]);
    if (!id) {
      const parts = lower.split('.');
      if (parts.length > 2 && map.ext2) id = pick(map.ext2[parts.slice(-2).join('.')]);
      if (!id) {
        const ext = parts.length > 1 ? parts.pop() : '';
        if (ext) id = pick(map.ext[ext]);
      }
    }
    return id || map.file;
  };
  const iconFolderId = (name, open, pack = iconPack()) => {
    if (!pack) return '';
    const { map, icons } = pack;
    const key = name.toLowerCase();
    const pick = (id) => (id && icons[id] ? id : '');
    if (open) {
      const o = pick(map.fno?.[key]) || pick(map.fno?.[name]);
      if (o) return o;
    }
    return pick(map.fn?.[key]) || pick(map.fn?.[name]) || (open ? map.folderOpen : map.folder);
  };
  // monochrome tinting for light themes — disabled: all three packs are full-colour and readable on light backgrounds
  const iconNeedsTint = () => false;
  const fileIconSVG = (name, { size = 15 } = {}) => {
    const pack = iconPack();
    const id = iconFileId(name, pack);
    const def = pack && pack.icons[id];
    if (!def) return `<span class="fi dir">${icon('folder')}</span>`;
    const [body, vb] = def;
    return `<span class="fi ficon" data-icon-name="${esc(name)}" data-icon-kind="file" data-icon-size="${size}" data-icon-id="${esc(id)}"><svg viewBox="0 0 ${vb} ${vb}" width="${size}" height="${size}" aria-hidden="true">${body}</svg></span>`;
  };
  const folderIconSVG = (name, open, { size = 15 } = {}) => {
    const pack = iconPack();
    const id = iconFolderId(name, open, pack);
    const def = pack && pack.icons[id];
    if (!def) return `<span class="fi dir">${icon('folder')}</span>`;
    const [body, vb] = def;
    return `<span class="fi ficon dir" data-icon-name="${esc(name)}" data-icon-kind="${open ? 'dir-open' : 'dir'}" data-icon-size="${size}" data-icon-id="${esc(id)}"><svg viewBox="0 0 ${vb} ${vb}" width="${size}" height="${size}" aria-hidden="true">${body}</svg></span>`;
  };
  // swap every rendered icon span in place after the user switches icon pack
  const refreshRenderedIcons = () => {
    document.querySelectorAll('.ficon[data-icon-name]').forEach((el) => {
      const name = el.dataset.iconName;
      const kind = el.dataset.iconKind;
      const size = Number(el.dataset.iconSize) || 15;
      const html = kind === 'file' ? fileIconSVG(name, { size }) : folderIconSVG(name, kind === 'dir-open', { size });
      const tmp = document.createElement('span');
      tmp.innerHTML = html;
      const next = tmp.firstElementChild;
      if (next) el.replaceWith(next);
    });
  };
  const folderIconHTML = (name, open, opts) => folderIconSVG(name, open, opts);
  const fileIconHTML = (name, opts) => fileIconSVG(name, opts);
  window.FNPAD_ICON = { file: fileIconHTML, folder: folderIconHTML, pack: () => iconPackId, setPack: (id) => { if (ICON_PACK_IDS.includes(id)) { iconPackId = id; iconPackCache = null; } } };

  /* ---------- file tree ---------- */
  const BADGE = { md: 'M', yaml: 'Y', env: 'E', log: 'L', txt: 'T' };
  const TREE = [{
    name: 'vol1', dir: true, open: true, root: true, children: [
      { name: '@appcenter', dir: true, closed: true },
      {
        name: 'docker', dir: true, open: true, children: [
          { name: 'compose.yaml', kind: 'yaml' },
          { name: '.env', kind: 'env' },
          {
            name: 'very-long-project-name', dir: true, closed: true, children: [{
              name: 'deploy', dir: true, children: [{
                name: 'production', dir: true, children: [{
                  name: 'configs', dir: true, children: [{
                    name: 'nginx', dir: true, children: [{
                      name: 'conf.d', dir: true, children: [
                        { name: 'default.conf', kind: 'txt' },
                        { name: '2026-生产环境-上游服务-负载均衡与健康检查配置.conf', kind: 'txt' },
                      ]
                    }]
                  }]
                }]
              }]
            }]
          },
        ]
      },
      {
        name: 'notes', dir: true, open: true, children: [
          { name: 'README.md', kind: 'md', active: true },
          { name: '2026-年度服务器部署与备份配置说明-最终版.md', kind: 'md' },
          { name: '周报-2026-W51.md', kind: 'md' },
          { name: 'ideas.md', kind: 'md' },
        ]
      },
      { name: 'logs', dir: true, open: true, children: [{ name: 'app.log', kind: 'log', dirty: true }] },
      { name: 'media', dir: true, closed: true },
    ]
  }];

  /* ---------- tree compaction + indentation (shared by static mockups and the interactive explorer) ---------- */
  const TREE_INDENTS = [8, 20, 32, 44, 56, 61, 66, 71, 76]; // progressive indent: 12px per level, then 5px, capped at depth 8
  const treeIndentX = (depth) => TREE_INDENTS[Math.min(depth, TREE_INDENTS.length - 1)];
  const treeGuideXs = (depth) => {
    const xs = [];
    for (let k = 1; k < depth; k += 1) xs.push(TREE_INDENTS[Math.min(k, TREE_INDENTS.length - 1)] + 7);
    return xs;
  };
  // VS Code-style compact folders: fold a chain of single-child directories into one row
  const compactDirChain = (n) => {
    const chain = [n];
    if (n.root) return chain;
    let cur = n;
    while (cur.dir && Array.isArray(cur.children) && cur.children.length === 1 && cur.children[0].dir && !cur.children[0].temp) {
      cur = cur.children[0];
      chain.push(cur);
    }
    return chain;
  };
  const chainLabelHTML = (chain, leaf) => {
    const names = chain.map((c) => c.name);
    return `<span class="tname tchain"><span class="tchain-pre">${esc(names.slice(0, -1).join('/'))}/</span><span class="tchain-leaf">${esc(leaf.name)}</span></span>`;
  };

  const treeHTML = (opts = {}) => {
    const interactive = !!opts.interactive;   // the fusion explorer is interactive; the other mockup panes are static
    let out = '';
    const walk = (nodes, depth) => {
      for (const n of nodes) {
        const chain = n.dir ? compactDirChain(n) : [n];
        const leaf = chain[chain.length - 1];
        const isDir = !!n.dir;
        const hasKids = isDir && !!leaf.children;
        const isOpen = isDir ? ('open' in n ? n.open : !n.closed) : false;
        const path = leaf.path || '';
        const interactiveCls = interactive ? ' vf-node' : '';
        const chev = hasKids
          ? `<span class="tw${interactive ? ' twist' : ''}">${icon(isOpen ? 'chevronD' : 'chevronR')}</span>`
          : '<span class="tw"></span>';
        const badge = isDir
          ? folderIconHTML(leaf.name, isOpen)
          : fileIconHTML(n.name);
        const pad = treeIndentX(depth);
        const guides = treeGuideXs(depth).map((x) => `<span class="tguide" style="left:${x}px"></span>`).join('');
        const data = interactive ? ` data-path="${esc(path)}"` : '';
        const extra = interactive
          ? `${n.selected ? ' selected' : ''}${n.editing ? ' editing' : ''}${isOpen ? ' is-open' : ''}`
          : (n.active ? ' active' : '');
        const nameHTML = isDir && chain.length > 1
          ? chainLabelHTML(chain, leaf)
          : `<span class="tname">${esc(n.name)}</span>`;
        out += `<div class="trow${interactiveCls}${extra}"${data} style="padding-left:${pad}px" title="${esc(path || n.name)}"${interactive ? ' draggable="true"' : ''}>${guides}${chev}${badge}${nameHTML}${n.dirty ? '<span class="tdirty"></span>' : ''}</div>`;
        if (isDir && hasKids && isOpen) walk(leaf.children, depth + 1);
      }
    };
    walk(TREE, 0);
    return out;
  };

  /* path index + lookups (shared by the VS Code-style explorer) */
  const reindexPaths = (nodes = TREE, parentPath = '') => {
    for (const n of nodes) {
      n.path = parentPath ? `${parentPath}/${n.name}` : `/${n.name}`;
      if (n.children) reindexPaths(n.children, n.path);
    }
  };
  const findNode = (path, nodes = TREE) => {
    if (!path) return null;
    for (const n of nodes) {
      if (n.path === path) return n;
      if (n.children) { const r = findNode(path, n.children); if (r) return r; }
    }
    return null;
  };
  const findParent = (path, nodes = TREE, parent = null) => {
    for (let i = 0; i < nodes.length; i += 1) {
      const n = nodes[i];
      if (n.path === path) return { list: nodes, index: i, parent };
      if (n.children) { const r = findParent(path, n.children, n); if (r) return r; }
    }
    return null;
  };
  const isDirOpen = (n) => ('open' in n ? n.open : !n.closed);
  const kindForName = (name) => {
    const lower = name.toLowerCase();
    if (lower.endsWith('.md') || lower.endsWith('.markdown')) return 'md';
    if (lower.endsWith('.yaml') || lower.endsWith('.yml')) return 'yaml';
    if (lower === '.env' || lower.startsWith('.env.')) return 'env';
    if (lower.endsWith('.log') || lower.endsWith('.out') || lower.endsWith('.err')) return 'log';
    return 'txt';
  };
  const splitExt = (name) => {
    const i = name.lastIndexOf('.');
    return i > 0 ? [name.slice(0, i), name.slice(i)] : [name, ''];
  };
  reindexPaths();
  const initialTreeSel = findNode('/vol1/notes/README.md');
  if (initialTreeSel) initialTreeSel.selected = true;

  /* ---------- tabs ---------- */
  const TABS = [
    { name: 'README.md', kind: 'md', active: true },
    { name: 'compose.yaml', kind: 'yaml' },
    { name: 'app.log', kind: 'log', dirty: true },
  ];

  const badge = (k, name) => (name ? fileIconSVG(name, { size: 14 }) : `<span class="fi fbadge ${k}">${BADGE[k]}</span>`);
  const dirty = (t) => (t.dirty ? '<span class="tdirty"></span>' : '');

  const tabsClassic = () => TABS.map((t) =>
    `<div class="tab${t.active ? ' active' : ''}">${badge(t.kind, t.name)}<span class="tab-name">${t.name}</span>${dirty(t)}<span class="tab-x">${icon('close')}</span></div>`).join('');

  const tabsBrowser = () => TABS.map((t) =>
    `<div class="ctab${t.active ? ' active' : ''}">${badge(t.kind, t.name)}<span class="tab-name">${t.name}</span>${dirty(t)}<span class="tab-x">${icon('close')}</span></div>`).join('');

  const tabsPill = () => TABS.map((t) =>
    `<div class="btab${t.active ? ' active' : ''}">${badge(t.kind, t.name)}<span class="tab-name">${t.name}</span>${dirty(t)}${t.active ? `<span class="tab-x">${icon('close')}</span>` : ''}</div>`).join('');

  const tabsCard = () => TABS.map((t) =>
    `<div class="dtab${t.active ? ' active' : ''}">${badge(t.kind, t.name)}<span class="tab-name">${t.name}</span>${dirty(t)}</div>`).join('');

  const FUSION_TABS = [
    { name: 'README.md', kind: 'md', active: true, path: '/vol1/notes/README.md' },
    { name: 'compose.yaml', kind: 'yaml', path: '/vol1/docker/compose.yaml' },
    { name: 'app.log', kind: 'log', dirty: true, path: '/vol1/logs/app.log' },
    { name: '2026-年度服务器部署与备份配置说明-最终版.md', kind: 'md', longOnly: true, path: '/vol1/notes/2026-年度服务器部署与备份配置说明-最终版.md' },
  ];

  const tabsFusion = () => FUSION_TABS.map((t) =>
    `<div class="f-tab${t.active ? ' active' : ''}${t.longOnly ? ' long-tab' : ''}" title="${t.name}" data-tab-path="${esc(t.path)}">${badge(t.kind, t.name)}<span class="tab-name">${t.name}</span>${dirty(t)}<span class="tab-x">${icon('close')}</span></div>`).join('');

  const LONG_PATH = '/vol1/1000/docker/very-long-project-name/deploy/production/configs/nginx/conf.d/2026-年度服务器部署与备份配置说明-最终版.md';

  const srHit = (ln, code) => `<div class="sr-hit"><span class="sr-ln">${ln}</span><span class="sr-code">${code}</span></div>`;
  const srGroup = (kind, name, dir, count, hits) => `
    <div class="sr-group">
      <div class="sr-file"><span class="tw">${icon('chevronD')}</span>${badge(kind, name)}<span class="tname">${name}</span><span class="sr-path">${dir}</span><span class="sr-count">${count}</span></div>
      ${hits.join('')}
    </div>`;

  const searchPanel = () => `
      <div class="vf-panel vf-panel-search" data-panel="search">
        <div class="vf-head">
          <span class="vf-title">搜索与替换</span>
          <div class="vf-head-acts"><button class="ibtn side-collapse" title="收起侧栏 (Ctrl+B)">${icon('sidebar')}</button></div>
        </div>
        <div class="sr-body">
          <div class="sr-field">
            <span class="sr-ic">${icon('search', 'sm')}</span>
            <input class="sr-input" value="内存" aria-label="搜索" spellcheck="false">
            <div class="sr-opts" title="区分大小写 / 全字匹配 / 正则">
              <button class="sr-opt" title="区分大小写">Aa</button>
              <button class="sr-opt" title="全字匹配">ab</button>
              <button class="sr-opt" title="使用正则表达式">.*</button>
            </div>
          </div>
          <div class="sr-field">
            <span class="sr-ic">${icon('refresh', 'sm')}</span>
            <input class="sr-input" value="memory" aria-label="替换" spellcheck="false">
            <button class="sr-go" title="替换全部（会先弹确认）">替换全部</button>
          </div>
          <div class="sr-scope">
            <span class="sr-scope-label">范围</span>
            <span class="sr-chip">vol1</span>
            <span class="sr-chip">*.md</span>
            <span class="sr-chip sr-chip-add">+ 包含/排除</span>
          </div>
          <div class="sr-summary">2 个文件中有 5 个结果<span>· 跳过二进制与 &gt;8MB 文件</span></div>
          <div class="sr-results">
            ${srGroup('md', 'README.md', 'notes', 3, [
              srHit(3, '&gt; 快、低<mark>内存</mark>的肥牛文本编辑器 — 单二进制后端，常驻<mark>内存</mark>约 8 MB。'),
              srHit(8, '- **低<mark>内存</mark>** — 后端常驻 6–12 MB，无运行时依赖'),
            ])}
            ${srGroup('md', '周报-2026-W51.md', 'notes', 2, [
              srHit(12, '- 将编辑器后端<mark>内存</mark>从 42 MB 降到 9 MB'),
              srHit(18, '- 补充<mark>内存</mark>压测脚本，覆盖 10MB / 50MB 文件'),
            ])}
          </div>
        </div>
        <div class="sr-foot">Enter 下一个 · Ctrl+Shift+H 替换 · Esc 返回编辑器</div>
      </div>`;

  const recentPanel = () => `
      <div class="vf-panel vf-panel-recent" data-panel="recent">
        <div class="vf-head">
          <span class="vf-title">最近文件</span>
          <div class="vf-head-acts"><button class="ibtn" title="清空最近文件">${icon('close')}</button></div>
        </div>
        <div class="vf-panel-list">
          <div class="rp-item active">${badge('md', 'README.md')}<div class="rp-main"><span class="rp-name">README.md</span><span class="rp-path" title="/vol1/notes/README.md">notes/README.md</span></div><span class="rp-time">刚刚</span></div>
          <div class="rp-item">${badge('yaml', 'compose.yaml')}<div class="rp-main"><span class="rp-name">compose.yaml</span><span class="rp-path" title="/vol1/docker/compose.yaml">docker/compose.yaml</span></div><span class="rp-time">5 分钟前</span></div>
          <div class="rp-item">${badge('log', 'app.log')}<div class="rp-main"><span class="rp-name">app.log</span><span class="rp-path" title="/vol1/logs/app.log">logs/app.log</span></div><span class="rp-time">1 小时前</span></div>
          <div class="rp-item">${badge('md', '周报-2026-W51.md')}<div class="rp-main"><span class="rp-name">周报-2026-W51.md</span><span class="rp-path" title="/vol1/notes/周报-2026-W51.md">notes/周报-2026-W51.md</span></div><span class="rp-time">昨天</span></div>
        </div>
      </div>`;

  const themePanel = () => `
      <div class="vf-panel vf-panel-theme" data-panel="theme">
        <div class="vf-head">
          <span class="vf-title">主题</span>
          <div class="vf-head-acts"><button class="ibtn" title="打开完整主题设置">${icon('sliders')}</button></div>
        </div>
        <div class="vf-panel-list">
          <div class="rp-item active"><span class="sw" style="background:#282c34;border-color:#61afef"></span><div class="rp-main"><span class="rp-name">One Dark</span><span class="rp-path">暗色 · 当前</span></div></div>
          <div class="rp-item"><span class="sw" style="background:#282a36;border-color:#bd93f9"></span><div class="rp-main"><span class="rp-name">Dracula</span><span class="rp-path">暗色</span></div></div>
          <div class="rp-item"><span class="sw" style="background:#2e3440;border-color:#88c0d0"></span><div class="rp-main"><span class="rp-name">Nord</span><span class="rp-path">暗色</span></div></div>
          <div class="rp-item"><span class="sw" style="background:#1a1b26;border-color:#7aa2f7"></span><div class="rp-main"><span class="rp-name">Tokyo Night</span><span class="rp-path">暗色</span></div></div>
          <div class="rp-item"><span class="sw" style="background:#ffffff;border-color:#0969da"></span><div class="rp-main"><span class="rp-name">GitHub Light</span><span class="rp-path">亮色</span></div></div>
        </div>
        <div class="sr-foot">共 40 套内置主题 · 支持导入 VS Code 主题</div>
      </div>`;

  const settingsPanel = () => `
      <div class="vf-panel vf-panel-settings" data-panel="settings">
        <div class="vf-head">
          <span class="vf-title">设置</span>
          <div class="vf-head-acts"><button class="ibtn" title="打开设置">${icon('sliders')}</button></div>
        </div>
        <div class="vf-panel-list">
          <div class="rp-item rp-col"><div class="rp-main"><span class="rp-name">文件图标主题</span><span class="rp-path">来自 VS Code 热门图标包 · 亮/暗主题通吃</span></div>
            <div class="icon-pack-row" role="radiogroup" aria-label="文件图标主题">
              <button class="icon-pack-chip on" data-icon-pack="material">Material<span>1065 图标</span></button>
              <button class="icon-pack-chip" data-icon-pack="vscode">VSCode Icons<span>513 图标</span></button>
              <button class="icon-pack-chip" data-icon-pack="catppuccin">Catppuccin<span>390 图标</span></button>
            </div>
          </div>
          <div class="rp-item"><div class="rp-main"><span class="rp-name">编辑器字号</span><span class="rp-path">14px · 行高 25px</span></div></div>
          <div class="rp-item"><div class="rp-main"><span class="rp-name">自动换行</span><span class="rp-path">开 (Alt+Z)</span></div></div>
          <div class="rp-item"><div class="rp-main"><span class="rp-name">大文件阈值</span><span class="rp-path">2 / 16 / 64 MB</span></div></div>
          <div class="rp-item"><div class="rp-main"><span class="rp-name">外观</span><span class="rp-path">跟随系统</span></div></div>
        </div>
        <div class="sr-foot">完整设置：Ctrl+,</div>
      </div>`;

  const renderF = () => `
  <div class="vf-statebar" id="vfStatebar">
    <span class="sl">融合方案交互状态：</span>
    <button class="fs-btn on" data-fs="side"><span class="dot"></span>侧栏展开</button>
    <button class="fs-btn" data-fs="search"><span class="dot"></span>搜索替换面板</button>
    <button class="fs-btn on" data-fs="preview"><span class="dot"></span>预览分栏</button>
    <button class="fs-btn" data-fs="long"><span class="dot"></span>长路径示例</button>
    <button class="fs-btn" data-fs="narrow"><span class="dot"></span>窄屏模拟</button>
  </div>
  <div class="app vf" id="vfApp">
    <div class="vf-body">
      <nav class="vf-activity" aria-label="功能入口">
        <button class="act on" data-act="files" title="资源管理器 (Ctrl+B)">${icon('folder')}</button>
        <button class="act" data-act="search" title="全局搜索替换 (Ctrl+Shift+F / Ctrl+Shift+H)">${icon('search')}</button>
        <button class="act" data-act="recent" title="最近文件">${icon('clock')}</button>
        <button class="act" data-act="theme" title="主题">${icon('palette')}</button>
        <div class="flex1"></div>
        <button class="act" data-act="settings" title="设置 (Ctrl+,)">${icon('sliders')}</button>
      </nav>
      <aside class="vf-side">
        <div class="vf-panel vf-panel-files on" data-panel="files">
          <div class="vf-head">
            <span class="vf-title">资源管理器</span>
            <div class="vf-head-acts">
              <button class="ibtn" data-explorer-act="newfile" title="新建文件">${icon('fileplus')}</button>
              <button class="ibtn" data-explorer-act="newfolder" title="新建文件夹">${icon('folderplus')}</button>
              <button class="ibtn" data-explorer-act="upload" title="上传文件">${icon('upload')}</button>
              <button class="ibtn" data-explorer-act="refresh" title="刷新">${icon('refresh')}</button>
              <button class="ibtn side-collapse" title="收起侧栏 (Ctrl+B)">${icon('sidebar')}</button>
            </div>
          </div>
          <button class="root-pill" title="/vol1">${icon('folder')}<span class="tname">vol1</span>${icon('chevronD', 'sm')}</button>
          <div class="vf-tree-filter"><span class="sr-ic">${icon('search', 'sm')}</span><input class="vf-tree-filter-input" placeholder="过滤文件（如 *.md）" spellcheck="false" aria-label="过滤文件"></div>
          <div class="tree explorer-tree" id="vfTree" tabindex="0" role="tree" aria-label="资源管理器文件树">${treeHTML({ interactive: true })}</div>
          <div class="vf-side-foot">
            <label class="chk"><span class="chkbox"></span>显示隐藏文件</label>
            <button class="vf-trash-btn" data-explorer-act="trash" title="打开回收站">${icon('trash', 'sm')}<span>回收站</span><span class="vf-trash-count" id="vfTrashCount">1</span></button>
          </div>
        </div>
        ${searchPanel()}
        ${recentPanel()}
        ${themePanel()}
        ${settingsPanel()}
      </aside>
      <main class="vf-main">
        <div class="vf-tabsbar">
          <div class="vf-tabs">${tabsFusion()}<button class="vf-plus" title="新建标签页">${icon('plus')}</button></div>
          <div class="sp"></div>
          <div class="vf-narrow-seg"><button class="on">编辑</button><button>预览</button></div>
          <button class="vf-tool preview-toggle" title="预览分栏 (Ctrl+Shift+V)">${icon('eye')}<span>预览</span></button>
          <button class="ibtn" title="更多操作">${icon('more')}</button>
        </div>
        <div class="vf-crumb">
          <span class="crumb-short">
            <span class="seg first" title="/vol1">vol1</span>${icon('chevronR', 'sm')}<span class="seg" title="/vol1/notes">notes</span>${icon('chevronR', 'sm')}<span class="seg cur" title="/vol1/notes/README.md">README.md</span>
          </span>
          <span class="crumb-long">
            <span class="seg first" title="/vol1">vol1</span>${icon('chevronR', 'sm')}
            <button class="crumb-more" title="展开中间 7 级目录">···</button>${icon('chevronR', 'sm')}
            <span class="seg" title="/vol1/1000/docker/very-long-project-name/deploy/production/configs/nginx/conf.d">conf.d</span>${icon('chevronR', 'sm')}
            <span class="seg cur" title="${LONG_PATH}">2026-年度服务器部署与备份配置说明-最终版.md</span>
          </span>
          <div class="sp"></div>
          <span class="vf-mode">语言：Markdown</span>
          <button class="vf-mode-btn" id="vfLangQuick" title="更改语言模式（Ctrl+K M）">更改语言 ▾</button>
          <div class="path-pop">
            <span class="pp-label">完整路径</span>
            <div class="pp-path">${LONG_PATH}</div>
            <div class="pp-foot"><span>中间目录已在面包屑中折叠，悬停任意段可看全名</span><button class="pp-copy">${icon('copy', 'sm')}<span>复制完整路径</span></button></div>
          </div>
        </div>
        <div class="vf-content">
          <div class="vf-editor"><div class="code">${codeHTML(7)}</div></div>
          <section class="vf-preview">
            <div class="vf-prev-head"><span>预览</span><span class="vd-chip">Markdown</span><span class="vd-words" title="字数统计">412 字</span><div class="sp"></div><button class="ibtn" title="大纲">${icon('list')}</button></div>
            <div class="vf-prev-body">${previewBody()}</div>
          </section>
        </div>
      </main>
    </div>
    <footer class="va-status" id="vfStatus">
      <button class="sg status-side" title="切换侧栏 (Ctrl+B)">${icon('sidebar')}</button>
      ${statusItemsHTML(VF_STATUS_INIT)}
      <div class="flex1"></div>
      <span class="sg">行 7, 列 12</span><span class="sg">1.3 KB</span><span class="sg">${icon('check')} 已保存 14:03</span>
    </footer>
  </div>`;

  /* ---------- rendered markdown preview ---------- */
  const previewBody = (extra = '') => `
  <div class="md-body ${extra}">
    <h1>肥牛文本 使用说明</h1>
    <blockquote><p>快、低内存的肥牛文本编辑器 — 单二进制后端，常驻内存约 8 MB。</p></blockquote>
    <h2>核心特性</h2>
    <ul class="md-list">
      <li><strong>极速</strong> — 点击卡片到可编辑 &lt; 500ms</li>
      <li><strong>低内存</strong> — 后端常驻 6–12 MB，无运行时依赖</li>
      <li><strong>格式全</strong> — 100+ 语言按需加载，Markdown 实时预览</li>
      <li><strong>主题多</strong> — 40 套内置配色，支持导入 VS Code 主题</li>
    </ul>
    <h2>快速开始</h2>
    <p>在飞牛桌面点击卡片即可打开，也可以右键文件选择 <strong>用肥牛文本打开</strong>。</p>
    <pre class="md-pre"><code><span class="tk-cm"># 查看后端内存占用</span>
<span class="tk-fn">ps</span> <span class="tk-type">-o</span> rss,cmd <span class="tk-type">-p</span> <span class="tk-str">$(cat /var/apps/fnpad/var/fnpad.pid)</span></code></pre>
    <h2>快捷键</h2>
    <table class="md-table">
      <thead><tr><th>快捷键</th><th>功能</th></tr></thead>
      <tbody>
        <tr><td><code>Ctrl+S</code></td><td>保存</td></tr>
        <tr><td><code>Ctrl+P</code></td><td>快速打开</td></tr>
        <tr><td><code>Ctrl+B</code></td><td>切换侧栏</td></tr>
      </tbody>
    </table>
  </div>`;

  /* ---------- variants ---------- */
  const renderA = () => `
  <div class="app va">
    <div class="va-body">
      <aside class="va-side">
        <div class="va-head">
          <span class="va-title">资源管理器</span>
          <div class="va-head-acts">
            <button class="ibtn" title="新建文件">${icon('fileplus')}</button>
            <button class="ibtn" title="刷新">${icon('refresh')}</button>
            <button class="ibtn" title="折叠全部">${icon('collapse')}</button>
          </div>
        </div>
        <button class="root-pill">${icon('folder')}<span>vol1</span>${icon('chevronD', 'sm')}</button>
        <div class="tree">${treeHTML()}</div>
        <div class="va-side-foot"><label class="chk"><span class="chkbox"></span>显示隐藏文件</label></div>
      </aside>
      <main class="va-main">
        <div class="va-tabs">${tabsClassic()}<button class="tab-plus" title="新建标签页">${icon('plus')}</button><div class="flex1"></div><button class="ibtn" title="Markdown 预览">${icon('eye')}</button><button class="ibtn" title="更多操作">${icon('more')}</button></div>
        <div class="va-crumb"><span>vol1</span>${icon('chevronR', 'sm')}<span>notes</span>${icon('chevronR', 'sm')}<span class="cur">README.md</span><div class="flex1"></div><span class="va-mode">Markdown</span></div>
        <div class="va-editor"><div class="code">${codeHTML(7)}</div></div>
      </main>
    </div>
    <footer class="va-status">
      <span class="sg">${icon('sidebar')}</span>
      <span class="sg">UTF-8</span><span class="sg">LF</span><span class="sg">空格: 2</span><span class="sg">Markdown</span>
      <div class="flex1"></div>
      <span class="sg">行 7, 列 12</span><span class="sg">1.3 KB</span><span class="sg">${icon('check')} 已保存 14:03</span>
    </footer>
  </div>`;

  const renderB = () => `
  <div class="app vb">
    <aside class="vb-rail">
      <div class="vb-logo">f</div>
      <div class="vb-rail-mid">
        <button class="rb on" title="文件">${icon('folder')}</button>
        <button class="rb" title="快速打开 (Ctrl+P)">${icon('search')}</button>
        <button class="rb" title="最近文件">${icon('clock')}</button>
        <button class="rb" title="主题">${icon('palette')}</button>
      </div>
      <div class="vb-rail-bot">
        <button class="rb" title="设置">${icon('sliders')}</button>
      </div>
    </aside>
    <div class="vb-main">
      <header class="vb-top">
        <div class="vb-tabs">${tabsPill()}<button class="btab-plus" title="新建标签页">${icon('plus')}</button></div>
        <div class="flex1"></div>
        <button class="vb-tool">${icon('eye')}<span>分屏预览</span></button>
        <button class="ibtn" title="更多操作">${icon('more')}</button>
      </header>
      <div class="vb-content">
        <div class="vb-crumb"><span>vol1</span><span>/</span><span>notes</span><span>/</span><span>README.md</span></div>
        <div class="vb-editor"><div class="code">${codeHTML(7)}</div></div>
      </div>
      <div class="vb-status"><span>UTF-8</span><i>·</i><span>LF</span><i>·</i><span>行 7, 列 12</span><i>·</i><span class="ok">${icon('check', 'sm')} 已保存 14:03</span></div>
    </div>
  </div>`;

  const renderC = () => `
  <div class="app vc">
    <header class="vc-top">
      <div class="vc-brand"><span class="vc-mark">肥</span><span>肥牛文本</span></div>
      <div class="vc-tabs">${tabsBrowser()}</div>
      <button class="vc-plus" title="新建标签页">${icon('plus')}</button>
      <div class="flex1"></div>
      <button class="vc-quick">${icon('search')}<span>快速打开或执行命令…</span><kbd>Ctrl</kbd><kbd>P</kbd></button>
      <button class="ibtn" title="切换主题">${icon('palette')}</button>
      <button class="ibtn" title="设置">${icon('sliders')}</button>
    </header>
    <div class="vc-body">
      <aside class="vc-side">
        <div class="vc-side-top">
          <button class="root-pill compact">${icon('folder')}<span>vol1</span>${icon('chevronD', 'sm')}</button>
          <button class="ibtn" title="新建文件">${icon('fileplus')}</button>
          <button class="ibtn" title="刷新">${icon('refresh')}</button>
        </div>
        <div class="tree">${treeHTML()}</div>
      </aside>
      <main class="vc-main">
        <div class="vc-crumb"><span>vol1</span>${icon('chevronR', 'sm')}<span>notes</span>${icon('chevronR', 'sm')}<span class="cur">README.md</span><div class="flex1"></div><button class="vc-mini">${icon('eye')}<span>预览</span></button></div>
        <div class="vc-editor"><div class="code">${codeHTML(7)}</div></div>
      </main>
    </div>
    <footer class="vc-status">
      <span class="sg">${icon('sidebar')}</span>${statusItemsHTML(VF_STATUS_INIT)}
      <div class="flex1"></div>
      <span class="sg">行 7, 列 12</span><span class="sg">1.3 KB</span><span class="sg ok">${icon('check')} 已保存 14:03</span>
    </footer>
  </div>`;

  const renderD = () => `
  <div class="app vd">
    <div class="vd-wrap">
      <aside class="vd-card vd-files">
        <div class="vd-files-head"><span>文件</span><div><button class="ibtn" title="新建文件">${icon('fileplus')}</button><button class="ibtn" title="刷新">${icon('refresh')}</button></div></div>
        <button class="root-pill">${icon('folder')}<span>vol1</span>${icon('chevronD', 'sm')}</button>
        <div class="tree">${treeHTML()}</div>
      </aside>
      <section class="vd-card vd-editor">
        <div class="vd-ed-head"><div class="vd-tabs">${tabsCard()}</div><button class="ibtn" title="新建标签页">${icon('plus')}</button></div>
        <div class="vd-ed-body"><div class="code">${codeHTML(7)}</div></div>
        <div class="vd-ed-foot"><span>UTF-8</span><span>LF</span><span>Markdown</span><div class="flex1"></div><span>行 7, 列 12</span><span>已保存 14:03</span></div>
      </section>
      <section class="vd-card vd-preview">
        <div class="vd-prev-head"><span>预览</span><span class="vd-chip">Markdown</span><span class="vd-words">412 字</span><div class="flex1"></div><button class="ibtn" title="大纲">${icon('list')}</button></div>
        <div class="vd-prev-body">${previewBody()}</div>
      </section>
    </div>
  </div>`;

  const mobileBar = () => `
    <div class="ph-bar">
      <button class="pbtn" title="撤销">${icon('undo')}</button>
      <button class="pbtn" title="重做">${icon('redo')}</button>
      <button class="pbtn save" title="保存">${icon('save')}</button>
      <button class="pbtn" title="查找">${icon('search')}</button>
      <span class="ph-pos">7:12</span>
    </div>`;

  const renderM = () => `
  <div class="mob-row">
    <div class="ph-cell">
      <div class="phone">
        <div class="ph-top"><button class="pbtn">${icon('menu')}</button><div class="ph-title">${badge('md', 'README.md')}README.md<span class="tdirty"></span></div><button class="pbtn">${icon('more')}</button></div>
        <div class="ph-editor"><div class="code">${codeHTML(7)}</div></div>
        ${mobileBar()}
        <div class="ph-home"></div>
      </div>
      <div class="ph-cap"><b>编辑态</b> · 顶栏 + 底部工具栏</div>
    </div>
    <div class="ph-cell">
      <div class="phone">
        <div class="ph-under">
          <div class="ph-top"><button class="pbtn">${icon('menu')}</button><div class="ph-title">${badge('md', 'README.md')}README.md</div><button class="pbtn">${icon('more')}</button></div>
          <div class="ph-editor"><div class="code">${codeHTML(7)}</div></div>
          ${mobileBar()}
          <div class="ph-home"></div>
        </div>
        <div class="ph-scrim"></div>
        <aside class="ph-drawer">
          <div class="ph-drawer-head"><span>文件</span><button class="pbtn">${icon('close')}</button></div>
          <button class="root-pill compact">${icon('folder')}<span>vol1</span>${icon('chevronD', 'sm')}</button>
          <div class="tree">${treeHTML()}</div>
          <div class="ph-recent-title">最近文件</div>
          <div class="ph-recent">
            <div class="ph-recent-item">${badge('md', 'README.md')}README.md<span class="path">notes</span></div>
            <div class="ph-recent-item">${badge('yaml', 'compose.yaml')}compose.yaml<span class="path">docker</span></div>
            <div class="ph-recent-item">${badge('log', 'app.log')}app.log<span class="path">logs</span></div>
          </div>
        </aside>
      </div>
      <div class="ph-cap"><b>文件抽屉</b> · 左上角 ☰ 打开</div>
    </div>
    <div class="ph-cell">
      <div class="phone">
        <div class="ph-top"><button class="pbtn">${icon('menu')}</button><div class="ph-title">${badge('md', 'README.md')}README.md</div><button class="pbtn on">${icon('eye')}</button></div>
        <div class="ph-preview">${previewBody('small')}</div>
        <div class="ph-seg"><div class="seg"><button>编辑</button><button class="on">预览</button></div></div>
        <div class="ph-home"></div>
      </div>
      <div class="ph-cap"><b>Markdown 预览</b> · 顶栏按钮切换</div>
    </div>
  </div>`;

  /* ---------- theme + view meta ---------- */
  const THEMES = [
    { id: 'one-dark', name: 'One Dark', bg: '#282c34', accent: '#61afef' },
    { id: 'dracula', name: 'Dracula', bg: '#282a36', accent: '#bd93f9' },
    { id: 'nord', name: 'Nord', bg: '#2e3440', accent: '#88c0d0' },
    { id: 'tokyo-night', name: 'Tokyo Night', bg: '#1a1b26', accent: '#7aa2f7' },
    { id: 'github-light', name: 'GitHub Light', bg: '#ffffff', accent: '#0969da' },
    { id: 'catppuccin-latte', name: 'Catppuccin Latte', bg: '#eff1f5', accent: '#8839ef' },
  ];

  const VIEW_NOTES = {
    f: {
      tag: '选定方案',
      title: '融合方案 · A 骨架 + B 胶囊标签与宽松排版 + D 大屏预览分栏',
      desc: 'A 的信息骨架，B 的视觉语言，D 的大屏预览能力；左侧常驻功能活动栏（搜索替换/最近/主题/设置），侧栏可收起，长路径在面包屑与文件树中均有降级；状态栏编码/换行/缩进/语言均可手动切换。',
      cols: [
        ['布局与活动栏', ['最左 48px 常驻活动栏：资源管理器 / 全局搜索替换 / 最近文件 / 主题，底部设置', '活动栏切换侧栏面板；点当前项、Ctrl+B 或面板右上角按钮收起侧栏，活动栏常驻', '胶囊标签 + 面包屑 + 强调色状态栏沿用 A 的结构；标签无上限，过多时横向滚动（可切换换行）', '飞牛桌面右键打开的临时标签：未编辑时复用且不随会话恢复，编辑后转为普通标签']],
        ['资源管理器（VS Code 风格）', ['单击选中、双击打开 / 展开、点箭头折叠；↑↓←→ 移动与展开折叠、Home/End、Enter 打开', 'F2 内联重命名（自动选中主文件名）· Delete 删除（确认后进回收站）· Ctrl+C/X/V 复制/剪切/粘贴 · 拖拽文件到文件夹移动', '右键菜单：打开、新建文件/文件夹、上传、剪切/复制/粘贴、复制路径/相对路径、重命名、删除、下载、历史版本、收藏、刷新', '顶部过滤框（支持 *.md 通配符）、头部新建/上传/刷新按钮、底部回收站入口']],
        ['大屏预览分栏', ['仅 ≥ 1024px 可开启，按钮在标签栏右侧（Ctrl+Shift+V）', '预览宽 30%–50% 可拖拽，可单独关闭；<1024px 按钮变灰并提示', '窄屏改为「编辑 / 预览」分段切换；<820px 侧栏默认收起、点活动栏以浮层展开']],
        ['长路径处理', ['面包屑折叠中间目录：首段 + ··· + 末两段，悬停/点击 ··· 弹出完整路径浮层并复制', '文件树路径段压缩（单子目录链合并为 a/…/d）+ 缩进封顶 70px，名称省略 + 悬停全名', '标签与最近文件单行省略 + title；根目录只显示卷名 vol1']],
        ['编码与语言手动切换', ['点击状态栏 UTF-8 / LF / 空格 / Markdown 弹出切换菜单；手动指定后带 • 标记，可恢复自动探测', '编码菜单：常用置顶 + 自动探测；选择后可「保存时转为该编码」或「按该编码重新解码」（纠正乱码）', '语言模式菜单：可搜索 140+ 语言（顶部也可点面包屑右侧「更改语言 ▾」或 Ctrl+K M）；切换立即生效，重开文件后保持', '所有区域（页面 / 面板 / 菜单 / 编辑器 / 预览）滚动条统一：10px 透明轨道 + 主题色胶囊滑块，悬停变强调色']],
      ],
      combo: '点击上方状态按钮或窗口内活动栏按钮试用：活动栏切换面板（文件/搜索替换/最近/主题/设置）、侧栏收起、预览开关、长路径示例、窄屏模拟；点击底部状态栏的编码 / 换行 / 缩进 / 语言或面包屑「更改语言」试用切换菜单；在资源管理器里单击 / 双击 / 右键 / F2 / Delete / 方向键 / Ctrl+C·X·V 试用 VS Code 风格文件操作。',
    },
    a: {
      tag: '方案 A',
      title: '经典 IDE 紧凑型',
      desc: '最接近 VS Code 的肌肉记忆：文件树常驻左侧，标签栏位于编辑区上方，底部一条强调色状态栏收口。',
      cols: [
        ['定位', ['信息密度最高，一屏同时看文件树与代码', '适合作为默认主方案长期使用']],
        ['亮点', ['顶部标签 + 面包屑 + 状态栏三层结构清晰', '文件树常驻，可拖拽调宽、可 Ctrl+B 收起', '强调色状态栏一眼看到编码 / 换行 / 行列 / 保存状态']],
        ['取舍', ['侧栏占用约 236px 横向宽度', '小屏或手机上需要收起为抽屉（见移动端方案）']],
      ],
      combo: '结构最直白，可作为基线；把状态栏换成 B 的悬浮胶囊、顶部加 C 的快速打开入口都很自然。',
    },
    b: {
      tag: '方案 B',
      title: '极简聚焦型',
      desc: '去掉常驻侧栏，只留 52px 图标栏；编辑区居中、行高更宽松，状态信息收进底部悬浮胶囊。',
      cols: [
        ['定位', ['以编辑区为中心，界面安静、干扰最少', '适合写作、阅读 Markdown 与中小屏']],
        ['亮点', ['胶囊标签 + 圆角图标按钮，视觉更现代', '内容列居中，字号 14px / 行高 25px，久看不累', '状态胶囊悬浮不占布局，带轻微毛玻璃']],
        ['取舍', ['文件树需点图标栏或 Ctrl+P 弹出，不在视野内', '大屏下两侧留白较多，信息密度低于 A']],
      ],
      combo: '可与 A 组合：保留 A 的常驻文件树，借用 B 的胶囊标签、悬浮状态胶囊与更宽松的排版。',
    },
    c: {
      tag: '方案 C',
      title: '浏览器顶栏风',
      desc: '顶部一条主栏同时承载 logo、浏览器式标签、快速打开入口和设置，侧栏与编辑区在其下方。',
      cols: [
        ['定位', ['像浏览器一样管理多个打开的文件', '经常同时开 5 个以上文件时切换最顺手']],
        ['亮点', ['标签从顶部栏自然延伸进编辑区，层次感强', '快速打开（Ctrl+P）常驻顶部，可发现性最好', '设置、主题入口固定在右上角']],
        ['取舍', ['顶部栏承载较多，窗口较窄时需隐藏部分操作', '标签多时需要横向滚动']],
      ],
      combo: '顶部的常驻快速打开入口很实用，可以移植到 A 或 B 的顶部区域。',
    },
    d: {
      tag: '方案 D',
      title: '卡片分屏 · 沉浸写作',
      desc: '圆角卡片三栏：文件、编辑、实时预览并排，各卡片独立圆角与阴影，观感最精致。',
      cols: [
        ['定位', ['面向 Markdown / 文档写作，边写边看渲染结果', '最能把主题配色和 Markdown 能力展示出来的一版']],
        ['亮点', ['编辑 + 预览双栏直接可见，无需额外操作', '卡片化布局层次分明，更接近 Linear / Obsidian 气质', '预览区有自己的标题栏（大纲、字数统计）']],
        ['取舍', ['三栏占横向空间，小屏下预览需折叠为切换按钮', '圆角与留白让信息密度略低于 A']],
      ],
      combo: '预览卡片可只在大屏出现；小屏自动切换为「编辑 / 预览」分段切换（参考移动端第三屏）。',
    },
    m: {
      tag: '移动端',
      title: '手机 / 平板（飞牛 App）形态',
      desc: '触屏优先：顶栏精简为菜单 + 文件名 + 更多，操作收到底部工具栏，文件树改为左侧抽屉。',
      cols: [
        ['编辑态', ['顶栏 48px：☰ / 文件名 / ⋯', '底部工具栏：撤销、重做、保存（强调色）、查找 + 行列胶囊']],
        ['文件抽屉', ['左上角 ☰ 打开 84% 宽抽屉，带遮罩', '上半部文件树，下半部最近文件（按目录标注）']],
        ['Markdown 预览', ['顶栏右侧眼睛按钮一键切换', '底部「编辑 / 预览」分段控件，排版针对窄屏收紧']],
      ],
      combo: '平板横屏（≥ 768px）可回退到桌面方案 A / D 的布局；三屏共用同一套主题变量。',
    },
  };

  /* ---------- mount ---------- */
  document.getElementById('paneF').innerHTML = renderF();
  document.getElementById('paneA').innerHTML = renderA();
  document.getElementById('paneB').innerHTML = renderB();
  document.getElementById('paneC').innerHTML = renderC();
  document.getElementById('paneD').innerHTML = renderD();
  document.getElementById('paneM').innerHTML = renderM();

  const themeRow = document.getElementById('themeRow');
  themeRow.innerHTML = THEMES.map((t) =>
    `<button class="theme-chip" data-theme="${t.id}"><span class="sw" style="background:${t.bg};border-color:${t.accent}"></span>${t.name}</button>`).join('');

  const notesEl = document.getElementById('notes');
  const stage = document.querySelector('.stage');
  const stageInner = document.getElementById('stageInner');
  const viewTabs = document.getElementById('viewTabs');
  const panes = [...document.querySelectorAll('.pane')];

  const currentViewRef = { view: 'f' };
  const writeHash = (v, t) => {
    try { history.replaceState(null, '', `#${v}:${t}`); } catch (_) { /* file:// 或沙箱环境忽略 */ }
  };

  const setView = (v, sync = true) => {
    if (!VIEW_NOTES[v]) v = 'f';
    currentViewRef.view = v;
    viewTabs.querySelectorAll('button').forEach((b) => b.classList.toggle('on', b.dataset.view === v));
    panes.forEach((p) => p.classList.toggle('on', p.dataset.pane === v));
    notesEl.innerHTML = notesHTML(v);
    fitStage();
    if (sync) writeHash(v, document.body.dataset.theme || 'one-dark');
  };

  const setTheme = (t, sync = true) => {
    if (!THEMES.some((x) => x.id === t)) t = 'one-dark';
    document.body.dataset.theme = t;
    themeRow.querySelectorAll('.theme-chip').forEach((b) => b.classList.toggle('on', b.dataset.theme === t));
    if (sync) writeHash(currentViewRef.view, t);
  };

  const notesHTML = (v) => {
    const n = VIEW_NOTES[v];
    const cols = n.cols.map(([h, items]) =>
      `<div class="ncard"><h3>${h}</h3><ul>${items.map((i) => `<li>${i}</li>`).join('')}</ul></div>`).join('');
    return `<div class="notes-head"><h2>${n.title}</h2><span class="tag">${n.tag}</span><p>${n.desc}</p></div><div class="notes-grid">${cols}</div><div class="notes-combo"><b>组合建议</b><span>${n.combo}</span></div>`;
  };

  const fitStage = () => {
    const scale = Math.min(1, stage.clientWidth / 1220);
    stageInner.style.transform = `scale(${scale})`;
    stage.style.height = `${Math.ceil(stageInner.offsetHeight * scale)}px`;
  };

  const vfApp = document.getElementById('vfApp');
  const vfStatebar = document.getElementById('vfStatebar');
  const VF_WIDE = { on: 1220, narrow: 1100, mid: 900, small: 760 };
  let vfNarrowStep = 0;

  /* status bar switch menus (encoding / eol / indent / language) */
  const VF_STATUS = {
    enc: 'UTF-8', eol: 'LF', ind: '空格: 2', lang: 'Markdown',
    manual: { enc: false, eol: false, ind: false, lang: false },
    langMode: 'transcode',
  };
  const VF_DETECTED = { enc: 'UTF-8', eol: 'LF', ind: '空格: 2', lang: 'Markdown' };
  let vfToastTimer;
  let vfToastHost = null;

  const vfToast = (msg, host) => {
    const app = host || vfToastHost || vfApp;
    if (!app) return;
    let t = app.querySelector('.vf-toast');
    if (!t) { t = document.createElement('div'); t.className = 'vf-toast'; app.appendChild(t); }
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(vfToastTimer);
    vfToastTimer = setTimeout(() => t.classList.remove('show'), 2400);
  };

  const vfStatusApply = () => {
    if (!vfApp) return;
    document.querySelectorAll('.sg-wrap[data-menu]').forEach((wrap) => {
      const m = wrap.dataset.menu;
      const label = wrap.querySelector('.sg-label');
      if (label) label.textContent = VF_STATUS[m];
      const btn = wrap.querySelector('.sg-btn');
      if (btn) btn.classList.toggle('manual', !!VF_STATUS.manual[m]);
    });
    const modeEl = vfApp.querySelector('.vf-mode');
    if (modeEl) modeEl.textContent = `语言：${VF_STATUS.lang}${VF_STATUS.manual.lang ? '（手动）' : ''}`;
  };

  const closeStatusMenus = () => {
    document.querySelectorAll('.sg-wrap.open').forEach((w) => w.classList.remove('open'));
  };

  const toggleStatusMenu = (wrap) => {
    const wasOpen = wrap.classList.contains('open');
    closeStatusMenus();
    if (!wasOpen) {
      vfToastHost = wrap.closest('.app');
      wrap.classList.add('open');
      const pop = wrap.querySelector('.sm-pop');
      if (pop) pop.scrollTop = 0;
    }
  };

  const applyStatusItem = (menu, id, wrap) => {
    const d = MENU_DATA[menu];
    let item = null;
    d.sections.forEach((s) => s.items.forEach((it) => { if (it.id === id) item = it; }));
    if (!item) return;
    if (id === 'auto') {
      VF_STATUS[menu] = VF_DETECTED[menu];
      VF_STATUS.manual[menu] = false;
      vfToast(menu === 'enc' ? '已恢复自动探测编码（示例）' : menu === 'lang' ? '语言模式已恢复自动探测（示例）' : '已恢复自动检测（示例）');
    } else {
      VF_STATUS[menu] = item.name;
      VF_STATUS.manual[menu] = true;
      if (menu === 'enc') {
        const reload = VF_STATUS.langMode === 'reload';
        vfToast(reload ? `已按 ${item.name} 重新解码（示例）` : `保存时将转码为 ${item.name}（示例）`);
      } else if (menu === 'lang') {
        vfToast(item.name === 'Markdown' ? '语言模式：Markdown · 预览可用（示例）' : `语言模式已切换为 ${item.name}（示例）`);
      } else {
        vfToast(`${d.title}已切换为 ${item.name}（示例）`);
      }
    }
    document.querySelectorAll(`.sg-wrap[data-menu="${menu}"]`).forEach((w) => {
      w.querySelectorAll('.sm-item').forEach((el) => {
        const on = el.dataset.id === id;
        el.classList.toggle('on', on);
        const ck = el.querySelector('.sm-ck');
        if (ck) ck.innerHTML = on ? checkSvg : '';
      });
    });
    vfStatusApply();
    closeStatusMenus();
  };

  let vfActivePanel = 'files';

  const applyFusionPanel = () => {
    const collapsed = vfApp.classList.contains('side-collapsed');
    const searchOn = vfActivePanel === 'search' && !collapsed;
    const sb = vfStatebar.querySelector('[data-fs="search"]');
    if (sb) sb.classList.toggle('on', searchOn);
    const sideBtn = vfStatebar.querySelector('[data-fs="side"]');
    if (sideBtn) {
      sideBtn.classList.toggle('on', !collapsed);
      sideBtn.lastChild.textContent = collapsed ? '侧栏已收起' : (vfActivePanel === 'search' ? '侧栏（搜索中）' : '侧栏展开');
    }
    vfApp.querySelectorAll('.vf-activity .act').forEach((b) => b.classList.toggle('on', b.dataset.act === vfActivePanel && !collapsed));
    vfApp.querySelectorAll('.vf-panel').forEach((p) => p.classList.toggle('on', p.dataset.panel === vfActivePanel));
  };

  const setFusionPanel = (name) => {
    vfActivePanel = name;
    vfApp.classList.remove('side-collapsed');
    applyFusionPanel();
  };

  const setFusionToggle = (key, on) => {
    if (!vfApp) return;
    if (key === 'side') { vfApp.classList.toggle('side-collapsed', !on); applyFusionPanel(); }
    if (key === 'search') {
      if (on) setFusionPanel('search');
      else if (vfActivePanel === 'search') setFusionPanel('files');
    }
    if (key === 'preview') vfApp.classList.toggle('no-preview', !on);
    if (key === 'long') vfApp.classList.toggle('long', on);
    if (key === 'narrow') {
      if (on) {
        vfNarrowStep = (vfNarrowStep % 3) + 1;
        vfApp.style.width = `${VF_WIDE[{ 1: 'narrow', 2: 'mid', 3: 'small' }[vfNarrowStep]]}px`;
        vfApp.classList.toggle('is-narrow', vfNarrowStep >= 2);
        vfApp.classList.toggle('is-small', vfNarrowStep === 3);
        vfApp.dataset.narrowStep = vfNarrowStep;
      } else {
        vfNarrowStep = 0;
        vfApp.style.width = '';
        vfApp.classList.remove('is-narrow', 'is-small');
        vfApp.dataset.narrowStep = 0;
      }
    }
    if (key !== 'narrow' && key !== 'search') {
      const btn = vfStatebar.querySelector(`[data-fs="${key}"]`);
      if (btn) btn.classList.toggle('on', on);
    }
    if (key === 'narrow') {
      const btn = vfStatebar.querySelector('[data-fs="narrow"]');
      if (btn) {
        btn.classList.toggle('on', vfNarrowStep > 0);
        const steps = ['窄屏模拟', '1100px', '900px · 预览按钮禁用', '760px · 标签折叠'];
        btn.lastChild.textContent = steps[vfNarrowStep];
      }
    }
    fitStage();
  };

  const toggleFusion = (key) => {
    if (key === 'narrow') {
      // 0 → 1100 → 900 → 760 → 0 循环
      setFusionToggle('narrow', vfNarrowStep < 3);
      return;
    }
    if (key === 'search') {
      const active = vfActivePanel === 'search' && !vfApp.classList.contains('side-collapsed');
      setFusionToggle('search', !active);
      return;
    }
    if (key === 'side') {
      const collapsed = vfApp.classList.contains('side-collapsed');
      setFusionToggle('side', collapsed);
      return;
    }
    const btn = vfStatebar.querySelector(`[data-fs="${key}"]`);
    if (!btn) return;
    setFusionToggle(key, !btn.classList.contains('on'));
  };

  /* ---------- VS Code-style explorer (fusion pane) ---------- */
  const VF = {
    selected: '/vol1/notes/README.md',
    renaming: null,            // { path, value, isNew?: 'file'|'dir', error?: string }
    clipboard: null,           // { mode: 'copy'|'cut', path }
    trashCount: 1,
    filter: '',
    focusPath: '/vol1/notes/README.md',
    expanded: new Set(['/vol1', '/vol1/docker', '/vol1/notes', '/vol1/logs']),
    dirty: new Set(['/vol1/logs/app.log']),
    favorites: new Set(['/vol1/notes']),
  };
  const VF_KIND = { md: 'md', yaml: 'yaml', env: 'env', log: 'log', txt: 'txt' };

  const vfTreeEl = () => document.getElementById('vfTree');

  const vfVisibleNodes = () => {
    const out = [];
    const walk = (nodes, depth) => {
      for (const n of nodes) {
        if (n.dir) {
          const chain = compactDirChain(n);
          const leaf = chain[chain.length - 1];
          out.push({ n: leaf, chain, depth });
          if (leaf.children && VF.expanded.has(leaf.path)) walk(leaf.children, depth + 1);
        } else {
          out.push({ n, chain: [n], depth });
        }
      }
    };
    walk(TREE, 0);
    return out;
  };
  const vfChainHead = (n) => {
    if (!n || !n.dir) return n;
    let cur = n;
    let curLoc = findParent(n.path);
    while (curLoc && curLoc.parent && !curLoc.parent.root && curLoc.list.length === 1 && cur.dir) {
      cur = curLoc.parent;
      curLoc = findParent(cur.path);
    }
    return cur;
  };
  const vfChainLen = (n) => (n && n.dir ? compactDirChain(vfChainHead(n)).length : 1);
  const vfIsCompactLeaf = (n) => vfChainLen(n) > 1;

  const vfSelect = (path) => {
    VF.selected = path;
    VF.focusPath = path;
    vfRenderTree();
  };

  const vfToggleDir = (path) => {
    if (VF.expanded.has(path)) VF.expanded.delete(path);
    else VF.expanded.add(path);
    vfRenderTree();
  };

  const vfBasename = (p) => p.slice(p.lastIndexOf('/') + 1);
  const vfDirname = (p) => { const i = p.lastIndexOf('/'); return i <= 0 ? '/' : p.slice(0, i); };
  const vfKindOf = (n) => (n.dir ? 'dir' : (n.kind || 'txt'));

  const vfRenderTree = () => {
    const el = vfTreeEl();
    if (!el) return;
    let out = '';
    const q = VF.filter.trim().toLowerCase();
    const match = (n) => {
      if (!q) return true;
      if (q.includes('*')) {
        const re = new RegExp(`^${q.split('*').map((s) => s.replace(/[.+?^${}()|[\]\\]/g, '\\$&')).join('.*')}$`);
        return re.test(n.name.toLowerCase());
      }
      return n.name.toLowerCase().includes(q);
    };
    const rows = vfVisibleNodes();
    rows.forEach(({ n, chain, depth }) => {
      const isCompact = chain.length > 1;
      if (q && !n.dir && !match(n)) return;
      const hasKids = n.dir && !!n.children;
      const isOpen = VF.expanded.has(n.path);
      const selected = VF.selected === n.path;
      const editing = VF.renaming && VF.renaming.path === n.path;
      const pad = treeIndentX(depth);
      const guides = treeGuideXs(depth).map((x) => `<span class="tguide" style="left:${x}px"></span>`).join('');
      const chev = hasKids
        ? `<span class="tw twist">${icon(isOpen ? 'chevronD' : 'chevronR')}</span>`
        : '<span class="tw"></span>';
      const badge = n.dir
        ? folderIconHTML(n.name, isOpen)
        : fileIconHTML(n.name);
      let nameHTML;
      if (editing) {
        nameHTML = `<input class="tname-input" value="${esc(VF.renaming.value)}" spellcheck="false" autocomplete="off">`;
      } else if (isCompact) {
        nameHTML = chainLabelHTML(chain, n);
      } else {
        nameHTML = `<span class="tname">${esc(n.name)}</span>`;
      }
      const dirty = VF.dirty.has(n.path) ? '<span class="tdirty"></span>' : '';
      const fav = VF.favorites.has(n.path) ? `<span class="tfav" title="已收藏">${icon('star')}</span>` : '';
      const cls = `trow vf-node${selected ? ' selected' : ''}${editing ? ' editing' : ''}${n.dir ? ' is-dir' : ''}${isOpen ? ' is-open' : ''}${isCompact ? ' compact-row' : ''}`;
      out += `<div class="${cls}" data-path="${esc(n.path)}" style="padding-left:${pad}px" title="${esc(n.path)}" draggable="${n.root ? 'false' : 'true'}">${guides}${chev}${badge}${nameHTML}${fav}${dirty}</div>`;
    });
    if (!out) out = '<div class="tree-empty">没有匹配的文件</div>';
    else out = `<div class="tree-inner">${out}</div>`;
    const prevTop = el.scrollTop;
    const prevLeft = el.scrollLeft;
    el.innerHTML = out;
    el.scrollTop = prevTop;
    el.scrollLeft = prevLeft;
    if (VF.renaming) {
      const input = el.querySelector('.tname-input');
      if (input) {
        input.focus();
        const dot = VF.renaming.isNew ? -1 : VF.renaming.value.lastIndexOf('.');
        if (dot > 0) input.setSelectionRange(0, dot); else input.select();
      }
    }
  };

  const vfEnsureVisible = (path) => {
    let cur = vfDirname(path);
    while (cur && cur !== '/') { VF.expanded.add(cur); cur = vfDirname(cur); }
  };

  // reveal a file (from tab click / quick open): expand ancestors, select its row, scroll both vertically and horizontally
  const vfRevealPath = (path, opts = {}) => {
    const n = findNode(path);
    if (!n) return;
    const target = n.dir && vfIsCompactLeaf(n) ? vfChainHead(n) : n;
    if (target.dir) VF.expanded.add(target.path);
    let cur = vfDirname(target.path);
    while (cur && cur !== '/') { VF.expanded.add(cur); cur = vfDirname(cur); }
    VF.selected = target.path;
    VF.focusPath = target.path;
    if (vfApp && vfApp.classList.contains('side-collapsed') && opts.openSide !== false) {
      vfApp.classList.remove('side-collapsed');
      applyFusionPanel();
    }
    if (VF.filter) {
      VF.filter = '';
      const fi = vfApp && vfApp.querySelector('.vf-tree-filter-input');
      if (fi) fi.value = '';
    }
    vfRenderTree();
    const el = vfTreeEl();
    const row = el && [...el.querySelectorAll('.trow')].find((r) => r.dataset.path === target.path);
    if (row) vfScrollRowIntoView(el, row);
    return row;
  };
  const vfScrollRowIntoView = (el, row) => {
    if (!el || !row) return;
    const er = el.getBoundingClientRect();
    // the stage may be CSS-scaled; convert rect deltas back to scroll-container pixels
    const scale = el.offsetWidth ? er.width / el.offsetWidth : 1;
    const toScroll = (rect) => ({
      left: (rect.left - er.left) / scale + el.scrollLeft,
      right: (rect.right - er.left) / scale + el.scrollLeft,
      top: (rect.top - er.top) / scale + el.scrollTop,
      bottom: (rect.bottom - er.top) / scale + el.scrollTop,
    });
    const rr = toScroll(row.getBoundingClientRect());
    const padY = 4;
    if (rr.top < el.scrollTop + padY) el.scrollTop = rr.top - padY;
    else if (rr.bottom > el.scrollTop + el.clientHeight - padY) el.scrollTop = rr.bottom - el.clientHeight + padY;
    // horizontal: keep the name visible; if the name itself is wider than the pane, show its beginning
    const name = row.querySelector('.tname') || row;
    const nr = toScroll(name.getBoundingClientRect());
    const padX = 10;
    const avail = el.clientWidth - padX * 2;
    if (nr.right - nr.left > avail) el.scrollLeft = nr.left - padX;
    else if (nr.right > el.scrollLeft + el.clientWidth - padX) el.scrollLeft = nr.right - el.clientWidth + padX;
    else if (nr.left < el.scrollLeft + padX) el.scrollLeft = nr.left - padX;
    const maxLeft = Math.max(0, el.scrollWidth - el.clientWidth);
    el.scrollLeft = Math.max(0, Math.min(maxLeft, el.scrollLeft));
  };

  const vfOpenNode = (n) => {
    if (!n || n.dir) return;
    vfToast(`打开文件：${n.name}（示例）`);
  };
  const vfValidateName = (value, parentList, self) => {
    const name = value.trim();
    if (!name) return '名称不能为空';
    if (/[\\/:*?"<>|]/.test(name)) return '名称不能包含 \\ / : * ? " < > |';
    if (name === '.' || name === '..') return '名称无效';
    if (parentList.some((x) => x !== self && x.name === name)) return '已存在同名文件或文件夹';
    return '';
  };

  const vfRemapPath = (oldPath, newPath) => {
    if (!oldPath || !newPath || oldPath === newPath) return;
    const remap = (p) => {
      if (p === oldPath) return newPath;
      if (p.startsWith(oldPath + '/')) return newPath + p.slice(oldPath.length);
      return p;
    };
    VF.selected = remap(VF.selected);
    VF.focusPath = remap(VF.focusPath);
    [VF.expanded, VF.dirty, VF.favorites].forEach((set) => {
      [...set].forEach((p) => {
        const m = remap(p);
        if (m !== p) { set.delete(p); set.add(m); }
      });
    });
    if (VF.clipboard) VF.clipboard.path = remap(VF.clipboard.path);
  };

  const vfCommitRename = (value) => {
    const r = VF.renaming;
    if (!r) return;
    const name = value.trim();
    const loc = findParent(r.path);
    if (!loc) { VF.renaming = null; vfRenderTree(); return; }
    const self = loc.list[loc.index];
    if (r.isNew) {
      if (!name) { vfCancelRename(); return; }
      const err = vfValidateName(name, loc.list, self);
      if (err) { r.value = value; vfRenderTree(); vfToast(err, vfApp); return; }
      const oldPath = self.path;
      self.temp = false;
      self.name = name;
      if (!self.dir) self.kind = kindForName(name);
      const newPath = `${vfDirname(oldPath)}/${name}`.replace(/^\/\//, '/');
      vfRemapPath(oldPath, newPath);
      reindexPaths(TREE);
      VF.renaming = null;
      VF.selected = newPath;
      VF.focusPath = newPath;
      vfRenderTree();
      vfToast(self.dir ? `已新建文件夹：${name}（示例）` : `已新建文件：${name}（示例）`, vfApp);
      return;
    }
    if (!name || name === self.name) { VF.renaming = null; vfRenderTree(); return; }
    const err = vfValidateName(name, loc.list, self);
    if (err) { r.value = value; vfRenderTree(); vfToast(err, vfApp); return; }
    const oldPath = self.path;
    const newPath = `${vfDirname(oldPath)}/${name}`.replace(/^\/\//, '/');
    self.name = name;
    if (!self.dir) self.kind = kindForName(name);
    if (self.label) self.label = name;
    vfRemapPath(oldPath, newPath);
    reindexPaths(TREE);
    VF.renaming = null;
    vfRenderTree();
    vfToast(`已重命名为 ${name}（示例）`, vfApp);
  };

  const vfCancelRename = () => {
    const r = VF.renaming;
    VF.renaming = null;
    if (r && r.isNew) {
      const loc = findParent(r.path);
      if (loc && loc.list[loc.index] && loc.list[loc.index].temp) {
        loc.list.splice(loc.index, 1);
        VF.selected = loc.parent ? loc.parent.path : '/vol1';
        VF.focusPath = VF.selected;
      }
    }
    vfRenderTree();
  };

  const vfStartRename = (path) => {
    const n = findNode(path);
    if (!n || n.root || n.compact) return;
    // compacted rows show a chain; F2 renames the last segment (the highlighted leaf)
    vfEnsureVisible(vfDirname(n.path));
    VF.selected = n.path;
    VF.focusPath = n.path;
    VF.renaming = { path: n.path, value: n.name };
    vfRenderTree();
  };

  const vfStartCreate = (kind) => {
    const sel = findNode(VF.selected);
    let dirNode;
    if (sel && sel.dir) dirNode = sel;
    else if (sel) dirNode = findNode(vfDirname(sel.path));
    if (!dirNode || !dirNode.dir) dirNode = findNode('/vol1');
    if (!dirNode) return;
    if (!dirNode.children) dirNode.children = [];
    vfEnsureVisible(dirNode.path);
    VF.expanded.add(dirNode.path);
    const existing = new Set(dirNode.children.map((x) => x.name));
    let name = kind === 'dir' ? '新建文件夹' : '未命名.md';
    let i = 1;
    if (kind === 'dir') {
      while (existing.has(name)) { i += 1; name = `新建文件夹 ${i}`; }
    } else {
      const [stem, ext] = splitExt(name);
      while (existing.has(name)) { i += 1; name = `${stem} ${i}${ext}`; }
    }
    const tmp = kind === 'dir'
      ? { name, dir: true, open: true, children: [], temp: true }
      : { name, kind: kindForName(name), temp: true };
    tmp.path = `${dirNode.path === '/' ? '' : dirNode.path}/${name}`;
    dirNode.children.unshift(tmp);
    VF.selected = tmp.path;
    VF.focusPath = tmp.path;
    VF.renaming = { path: tmp.path, value: name, isNew: kind };
    vfRenderTree();
  };

  const vfDeleteNode = (path) => {
    const loc = findParent(path);
    if (!loc) return;
    const node = loc.list[loc.index];
    if (node.root) return;
    const removed = loc.list.splice(loc.index, 1)[0];
    const trashPath = removed.path;
    VF.trashCount += 1;
    const trashEl = document.getElementById('vfTrashCount');
    if (trashEl) trashEl.textContent = String(VF.trashCount);
    VF.expanded.delete(removed.path);
    VF.dirty.delete(removed.path);
    VF.favorites.delete(removed.path);
    if (VF.selected === removed.path || VF.selected.startsWith(removed.path + '/')) VF.selected = vfDirname(removed.path);
    if (VF.focusPath === removed.path || VF.focusPath.startsWith(removed.path + '/')) VF.focusPath = VF.selected;
    vfRenderTree();
    vfToast(`已移入回收站：${removed.name}（示例）`, vfApp);
  };

  let vfDialogEl = null;
  const closeVfDialog = () => { if (vfDialogEl) { vfDialogEl.remove(); vfDialogEl = null; } };
  const vfRequestDelete = (path) => {
    const n = findNode(path);
    if (!n || n.root) return;
    closeVfMenu();
    closeVfDialog();
    // deleting a compacted row targets the whole chain from its head
    const target = vfIsCompactLeaf(n) ? vfChainHead(n) : n;
    vfDialogEl = document.createElement('div');
    vfDialogEl.className = 'vf-dialog-backdrop';
    const childCount = target.dir && target.children ? target.children.length : 0;
    const extra = target !== n ? `<br><span>该行由 ${compactDirChain(target).length} 级单链目录合并显示，将删除最上层目录 <b>${esc(target.name)}</b> 及其下全部内容。</span>` : '';
    vfDialogEl.innerHTML = `<div class="vf-dialog" role="dialog" aria-modal="true" aria-label="删除">
      <div class="vf-dialog-title">删除</div>
      <div class="vf-dialog-msg">确定要将 <b>${esc(target.name)}</b> 移到回收站吗？${extra}${childCount ? `<br><span>其中包含 ${childCount} 个项目。</span>` : ''}<br><span>可在资源管理器底部「回收站」中还原。</span></div>
      <div class="vf-dialog-actions"><button class="vf-btn" data-vd="cancel">取消</button><button class="vf-btn danger" data-vd="ok">移到回收站</button></div>
    </div>`;
    document.body.appendChild(vfDialogEl);
    vfDialogEl.addEventListener('click', (e) => {
      if (e.target === vfDialogEl) { closeVfDialog(); return; }
      const btn = e.target.closest('[data-vd]');
      if (!btn) return;
      const ok = btn.dataset.vd === 'ok';
      closeVfDialog();
      if (ok) vfDeleteNode(target.path);
    });
    const cancelBtn = vfDialogEl.querySelector('[data-vd="cancel"]');
    if (cancelBtn) cancelBtn.focus();
  };

  const vfDuplicateName = (list, name, isDir) => {
    const names = new Set(list.map((x) => x.name));
    if (!names.has(name)) return name;
    if (isDir) {
      let i = 1; let n = `${name} (${i})`;
      while (names.has(n)) { i += 1; n = `${name} (${i})`; }
      return n;
    }
    const [stem, ext] = splitExt(name);
    let i = 1; let n = `${stem} (${i})${ext}`;
    while (names.has(n)) { i += 1; n = `${stem} (${i})${ext}`; }
    return n;
  };

  const vfCloneNode = (node, name) => {
    const clone = JSON.parse(JSON.stringify(node));
    clone.name = name;
    if (clone.dir) { clone.open = true; if (!clone.children) clone.children = []; }
    if (clone.label) delete clone.label;
    if (clone.title) delete clone.title;
    const reindex = (n, parent) => {
      n.path = `${parent === '/' ? '' : parent}/${n.name}`;
      if (n.children) n.children.forEach((c) => reindex(c, n.path));
    };
    return clone;
  };

  const vfPaste = (targetPath) => {
    const clip = VF.clipboard;
    if (!clip) { vfToast('剪贴板为空，先 Ctrl+C 或 Ctrl+X 复制文件'); return; }
    const src = findNode(clip.path);
    if (!src) { vfToast('剪贴板中的文件已不存在'); VF.clipboard = null; return; }
    const target = findNode(targetPath);
    let destDir = target && target.dir ? target.path : vfDirname(targetPath || VF.selected || '/vol1');
    if (clip.mode === 'cut' && destDir === vfDirname(src.path)) { vfToast('已在目标目录中'); return; }
    if (clip.mode === 'cut' && (destDir === src.path || destDir.startsWith(src.path + '/'))) { vfToast('不能移动到自身或其子目录'); return; }
    const destNode = findNode(destDir);
    if (!destNode || !destNode.dir) { vfToast('目标不是文件夹'); return; }
    if (!destNode.children) destNode.children = [];
    const name = vfDuplicateName(destNode.children, src.name, !!src.dir);
    if (clip.mode === 'cut') {
      const oldPath = clip.path;
      const loc = findParent(clip.path);
      if (loc) loc.list.splice(loc.index, 1);
      const moved = src;
      moved.name = name;
      destNode.children.push(moved);
      VF.expanded.add(destDir);
      const newPath = `${destDir === '/' ? '' : destDir}/${name}`;
      vfRemapPath(oldPath, newPath);
      reindexPaths(TREE);
      VF.selected = newPath;
      VF.focusPath = newPath;
      VF.clipboard = null;
      vfRenderTree();
      vfToast(`已移动到 ${destDir}（示例）`, vfApp);
    } else {
      const clone = vfCloneNode(src, name);
      destNode.children.push(clone);
      VF.expanded.add(destDir);
      reindexPaths(TREE);
      VF.selected = clone.path;
      VF.focusPath = clone.path;
      vfRenderTree();
      vfToast(`已复制为 ${name}（示例）`, vfApp);
    }
  };

  const vfMoveNode = (srcPath, destDirPath) => {
    if (!srcPath || srcPath === destDirPath || destDirPath.startsWith(srcPath + '/')) return;
    if (vfDirname(srcPath) === destDirPath) return;
    const dest = findNode(destDirPath);
    if (!dest || !dest.dir) return;
    const loc = findParent(srcPath);
    if (!loc) return;
    const [node] = loc.list.splice(loc.index, 1);
    if (!dest.children) dest.children = [];
    const name = vfDuplicateName(dest.children, node.name, !!node.dir);
    node.name = name;
    dest.children.push(node);
    VF.expanded.add(destDirPath);
    const newPath = `${destDirPath === '/' ? '' : destDirPath}/${name}`;
    vfRemapPath(srcPath, newPath);
    reindexPaths(TREE);
    VF.selected = newPath;
    VF.focusPath = newPath;
    vfRenderTree();
    vfToast(`已移动 ${node.name} 到 ${dest.name || destDirPath}（示例）`, vfApp);
  };

  const VF_MENU = () => {
    const n = findNode(VF.selected);
    const isDir = !!(n && n.dir);
    const isRoot = !!(n && n.root);
    const isFile = !!(n && !n.dir);
    const compactHead = vfIsCompactLeaf(n);
    const actionNode = compactHead ? vfChainHead(n) : n; // cut/copy act on the chain head, not just the leaf
    const locked = !n || isRoot;
    const items = [];
    if (isDir) {
      items.push({ id: 'newfile', label: '新建文件…', key: '', group: 0 });
      items.push({ id: 'newfolder', label: '新建文件夹…', key: '', group: 0 });
      items.push({ id: 'upload', label: '上传到此处…', key: '', group: 0 });
    } else if (isFile) {
      items.push({ id: 'open', label: '打开', key: 'Enter', group: 0 });
      items.push({ id: 'download', label: '下载', key: '', group: 0 });
    }
    if (n && !isRoot) {
      items.push({ id: 'cut', label: '剪切', key: 'Ctrl+X', group: 1 });
      items.push({ id: 'copy', label: '复制', key: 'Ctrl+C', group: 1 });
    }
    if (isDir) items.push({ id: 'paste', label: '粘贴', key: 'Ctrl+V', group: 1, disabled: !VF.clipboard });
    if (n) {
      items.push({ id: 'copypath', label: '复制路径', key: 'Shift+Alt+C', group: 2 });
      items.push({ id: 'copyrel', label: '复制相对路径', key: '', group: 2 });
    }
    if (!locked) {
      items.push({ id: 'rename', label: compactHead ? '重命名末段…' : '重命名…', key: 'F2', group: 3 });
      items.push({ id: 'delete', label: compactHead ? '删除整条目录链…' : '删除', key: 'Del', group: 3, danger: true });
    }
    if (isFile) items.push({ id: 'history', label: '历史版本…', key: '', group: 4 });
    if (isDir) items.push({ id: 'favorite', label: VF.favorites.has(n.path) ? '取消收藏' : '收藏此目录', key: '', group: 4, disabled: isRoot });
    if (isDir) items.push({ id: 'refresh', label: '刷新', key: '', group: 5 });
    return items;
  };

  let vfMenuEl = null;
  const closeVfMenu = () => { if (vfMenuEl) { vfMenuEl.remove(); vfMenuEl = null; } };
  const openVfMenu = (x, y) => {
    closeVfMenu();
    const items = VF_MENU();
    let html = '';
    let lastGroup = -1;
    items.forEach((it) => {
      if (it.group !== lastGroup && lastGroup !== -1) html += '<div class="vm-sep"></div>';
      lastGroup = it.group;
      html += `<button class="vm-item${it.danger ? ' danger' : ''}${it.disabled ? ' disabled' : ''}" data-vm="${it.id}" ${it.disabled ? 'disabled' : ''}><span class="vm-label">${it.label}</span>${it.key ? `<span class="vm-key">${it.key}</span>` : ''}</button>`;
    });
    vfMenuEl = document.createElement('div');
    vfMenuEl.className = 'vf-ctxmenu';
    vfMenuEl.innerHTML = html;
    document.body.appendChild(vfMenuEl);
    const w = vfMenuEl.offsetWidth || 194;
    const h = vfMenuEl.offsetHeight || 300;
    const left = Math.min(x, window.innerWidth - w - 8);
    const top = Math.min(y, window.innerHeight - h - 8);
    vfMenuEl.style.left = `${Math.max(4, left)}px`;
    vfMenuEl.style.top = `${Math.max(4, top)}px`;
    const first = vfMenuEl.querySelector('.vm-item:not(.disabled)');
    if (first) first.focus({ preventScroll: true });
  };

  const vfRunMenu = (id) => {
    closeVfMenu();
    const n = findNode(VF.selected);
    const isDir = !!(n && n.dir);
    const compactHead = vfIsCompactLeaf(n);
    const actionPath = compactHead ? vfChainHead(n).path : VF.selected;
    switch (id) {
      case 'newfile': vfStartCreate('file'); break;
      case 'newfolder': vfStartCreate('dir'); break;
      case 'open': vfOpenNode(n); break;
      case 'upload': vfToast('打开上传文件对话框（示例）', vfApp); break;
      case 'rename': vfStartRename(VF.selected); break;
      case 'delete': vfRequestDelete(VF.selected); break;
      case 'cut': VF.clipboard = { mode: 'cut', path: actionPath }; vfToast(`已剪切 ${vfBasename(actionPath)}（示例）`, vfApp); break;
      case 'copy': VF.clipboard = { mode: 'copy', path: actionPath }; vfToast(`已复制 ${vfBasename(actionPath)}（示例）`, vfApp); break;
      case 'paste': vfPaste(isDir ? VF.selected : vfDirname(VF.selected)); break;
      case 'download': vfToast(`开始下载 ${vfBasename(VF.selected)}（示例）`, vfApp); break;
      case 'favorite': {
        if (VF.favorites.has(VF.selected)) { VF.favorites.delete(VF.selected); vfToast('已取消收藏', vfApp); }
        else { VF.favorites.add(VF.selected); vfToast('已收藏到侧栏（示例）', vfApp); }
        vfRenderTree();
        break;
      }
      case 'history': vfToast(`打开 ${vfBasename(VF.selected)} 的历史版本（示例）`, vfApp); break;
      case 'copypath': vfToast(`已复制路径：${VF.selected}（示例）`, vfApp); break;
      case 'copyrel': vfToast(`已复制相对路径：${VF.selected.replace(/^\/vol1\//, '')}（示例）`, vfApp); break;
      case 'refresh': vfRenderTree(); vfToast('已刷新（示例）', vfApp); break;
      default: break;
    }
  };

  let vfDragPath = null;
  let vfTreeElRef = null;

  const vfInstallExplorer = () => {
    const el = vfTreeEl();
    if (!el || el.dataset.wired) return;
    el.dataset.wired = '1';
    vfTreeElRef = el;

    el.addEventListener('click', (e) => {
      if (e.target.closest('.tname-input')) return;
      const twist = e.target.closest('.twist');
      const row = e.target.closest('.trow');
      if (!row) { el.focus({ preventScroll: true }); return; }
      const path = row.dataset.path;
      if (twist) {
        el.focus({ preventScroll: true });
        vfToggleDir(path);
        return;
      }
      VF.selected = path;
      VF.focusPath = path;
      vfRenderTree();
      el.focus({ preventScroll: true });
    });

    el.addEventListener('dblclick', (e) => {
      const row = e.target.closest('.trow');
      if (!row || e.target.closest('.tname-input') || e.target.closest('.twist')) return;
      const path = row.dataset.path;
      const n = findNode(path);
      if (!n) return;
      if (n.dir) vfToggleDir(path);
      else vfOpenNode(n);
    });

    el.addEventListener('contextmenu', (e) => {
      const row = e.target.closest('.trow');
      e.preventDefault();
      if (VF.renaming) return;
      if (row) {
        VF.selected = row.dataset.path;
        VF.focusPath = row.dataset.path;
      } else {
        VF.selected = '/vol1';
        VF.focusPath = '/vol1';
      }
      vfRenderTree();
      openVfMenu(e.clientX, e.clientY);
    });

    el.addEventListener('keydown', (e) => {
      if (e.target.closest('.tname-input')) return; // rename input owns its keys
      if (e.target.closest('.vf-tree-filter-input')) { if (e.key === 'Escape') { e.target.value = ''; VF.filter = ''; vfRenderTree(); el.focus(); } return; }
      const rows = vfVisibleNodes();
      if (!rows.length) return;
      const curIdx = Math.max(0, rows.findIndex((r) => r.n.path === VF.focusPath));
      const cur = rows[curIdx];
      const move = (idx) => {
        const t = rows[Math.max(0, Math.min(rows.length - 1, idx))];
        if (!t) return;
        VF.selected = t.n.path;
        VF.focusPath = t.n.path;
        vfRenderTree();
        const treeEl = vfTreeEl();
        const row = treeEl && [...treeEl.querySelectorAll('.trow')].find((r) => r.dataset.path === t.n.path);
        if (row && row.scrollIntoView) row.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      };
      if (e.key === 'ArrowDown') { e.preventDefault(); move(curIdx + 1); return; }
      if (e.key === 'ArrowUp') { e.preventDefault(); move(curIdx - 1); return; }
      if (e.key === 'Home') { e.preventDefault(); move(0); return; }
      if (e.key === 'End') { e.preventDefault(); move(rows.length - 1); return; }
      if (e.key === 'ArrowRight') {
        e.preventDefault();
        if (cur && cur.n.dir) {
          if (!VF.expanded.has(cur.n.path)) { VF.expanded.add(cur.n.path); vfRenderTree(); }
          else move(curIdx + 1);
        }
        return;
      }
      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        if (cur && cur.n.dir && VF.expanded.has(cur.n.path)) { VF.expanded.delete(cur.n.path); vfRenderTree(); }
        else if (cur && cur.n.path !== '/vol1') {
          const parent = vfDirname(cur.chain.length > 1 ? cur.chain[0].path : cur.n.path);
          if (findNode(parent)) { VF.selected = parent; VF.focusPath = parent; vfRenderTree(); }
        }
        return;
      }
      if (e.key === 'F2') { e.preventDefault(); if (cur && !cur.n.root) vfStartRename(cur.n.path); return; }
      if (e.key === 'Delete') { e.preventDefault(); if (cur && !cur.n.root) vfRequestDelete(cur.n.path); return; }
      if (e.key === 'Enter') { e.preventDefault(); if (cur) { if (cur.n.dir) vfToggleDir(cur.n.path); else vfOpenNode(cur.n); } return; }
      if (e.key === 'Escape') { closeVfMenu(); return; }
      if ((e.ctrlKey || e.metaKey) && !e.altKey) {
        const k = e.key.toLowerCase();
        const actionPath = cur && vfIsCompactLeaf(cur.n) ? vfChainHead(cur.n).path : (cur ? cur.n.path : '');
        if (k === 'c' && cur && !cur.n.root) { e.preventDefault(); VF.clipboard = { mode: 'copy', path: actionPath }; vfToast(`已复制 ${vfBasename(actionPath)}（示例）`); return; }
        if (k === 'x' && cur && !cur.n.root) { e.preventDefault(); VF.clipboard = { mode: 'cut', path: actionPath }; vfToast(`已剪切 ${vfBasename(actionPath)}（示例）`); return; }
        if (k === 'v') { e.preventDefault(); vfPaste(cur ? (cur.n.dir ? cur.n.path : vfDirname(cur.n.path)) : '/vol1'); return; }
        if (k === 'a') { e.preventDefault(); return; }
      }
    });

    el.addEventListener('dragstart', (e) => {
      const row = e.target.closest('.trow');
      if (!row || row.dataset.path === '/vol1') { e.preventDefault(); return; }
      const dn = findNode(row.dataset.path);
      vfDragPath = dn && vfIsCompactLeaf(dn) ? vfChainHead(dn).path : row.dataset.path;
      row.classList.add('dragging');
      if (e.dataTransfer) { e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', vfDragPath); }
    });
    el.addEventListener('dragend', () => {
      vfDragPath = null;
      el.querySelectorAll('.trow.dragging, .trow.drop-into').forEach((r) => r.classList.remove('dragging', 'drop-into'));
    });
    el.addEventListener('dragover', (e) => {
      if (!vfDragPath) return;
      const row = e.target.closest('.trow');
      if (!row) return;
      const n = findNode(row.dataset.path);
      if (!n || !n.dir || row.dataset.path === vfDragPath || row.dataset.path.startsWith(vfDragPath + '/')) return;
      e.preventDefault();
      if (e.dataTransfer) e.dataTransfer.dropEffect = 'move';
      el.querySelectorAll('.trow.drop-into').forEach((r) => { if (r !== row) r.classList.remove('drop-into'); });
      row.classList.add('drop-into');
    });
    el.addEventListener('drop', (e) => {
      const row = e.target.closest('.trow');
      if (!row || !vfDragPath) return;
      e.preventDefault();
      const src = vfDragPath;
      vfDragPath = null;
      const dest = findNode(row.dataset.path);
      if (dest && dest.dir) vfMoveNode(src, dest.path);
    });
  };

  vfInstallExplorer();
  vfRenderTree();

  document.addEventListener('mousedown', (e) => {
    if (vfMenuEl && !e.target.closest('.vf-ctxmenu')) closeVfMenu();
  });
  document.addEventListener('click', (e) => {
    const vm = e.target.closest('.vf-ctxmenu .vm-item');
    if (vm) { e.preventDefault(); if (!vm.disabled) vfRunMenu(vm.dataset.vm); return; }
  });
  document.addEventListener('keydown', (e) => {
    const f = e.target.closest && e.target.closest('.vf-tree-filter-input');
    if (f && e.key === 'Escape') { f.value = ''; VF.filter = ''; vfRenderTree(); vfTreeEl()?.focus(); }
    if (vfDialogEl) {
      if (e.key === 'Escape') { e.preventDefault(); closeVfDialog(); return; }
      if (e.key === 'Tab') {
        const btns = [...vfDialogEl.querySelectorAll('.vf-btn')];
        const idx = btns.indexOf(document.activeElement);
        e.preventDefault();
        btns[(idx + (e.shiftKey ? -1 : 1) + btns.length) % btns.length]?.focus();
        return;
      }
    }
    if (vfMenuEl) {
      const items = [...vfMenuEl.querySelectorAll('.vm-item:not(.disabled)')];
      const idx = items.indexOf(document.activeElement);
      if (e.key === 'ArrowDown') { e.preventDefault(); items[(idx + 1 + items.length) % items.length]?.focus(); return; }
      if (e.key === 'ArrowUp') { e.preventDefault(); items[(idx - 1 + items.length) % items.length]?.focus(); return; }
      if (e.key === 'Escape') { e.preventDefault(); closeVfMenu(); return; }
      if (e.key === 'Enter' && document.activeElement?.classList.contains('vm-item')) { e.preventDefault(); document.activeElement.click(); return; }
    }
    const input = e.target.closest && e.target.closest('.tname-input');
    if (input) {
      const r = VF.renaming;
      if (!r) return;
      if (e.key === 'Enter') { e.preventDefault(); vfCommitRename(input.value); }
      else if (e.key === 'Escape') { e.preventDefault(); vfCancelRename(); vfTreeEl()?.focus(); }
      return;
    }
  });
  document.addEventListener('focusout', (e) => {
    const input = e.target.closest && e.target.closest('.tname-input');
    if (!input || !VF.renaming) return;
    if (!input.isConnected) return; // re-render replaced the input; ignore the synthetic blur
    vfCommitRename(input.value);
  });
  document.addEventListener('input', (e) => {
    const f = e.target.closest && e.target.closest('.vf-tree-filter-input');
    if (!f) return;
    VF.filter = f.value;
    vfRenderTree();
  });

  document.addEventListener('click', (e) => {
    const packChip = e.target.closest('.icon-pack-chip');
    if (packChip) {
      const id = packChip.dataset.iconPack;
      window.FNPAD_ICON.setPack(id);
      document.querySelectorAll('.icon-pack-chip').forEach((b) => b.classList.toggle('on', b === packChip));
      refreshRenderedIcons();
      vfRenderTree();
      vfToast(`文件图标主题已切换：${packChip.firstChild.textContent}（示例）`, vfApp);
      return;
    }
    const exAct = e.target.closest('[data-explorer-act]');
    if (exAct) {
      const act = exAct.dataset.explorerAct;
      if (act === 'newfile') vfStartCreate('file');
      else if (act === 'newfolder') vfStartCreate('dir');
      else if (act === 'upload') vfToast('打开上传文件对话框（示例）');
      else if (act === 'refresh') { vfRenderTree(); vfToast('已刷新（示例）'); }
      else if (act === 'trash') vfToast(`打开回收站：当前 ${VF.trashCount} 项（示例）`);
      return;
    }
    const langQuick = e.target.closest('#vfLangQuick');
    if (langQuick) {
      const wrap = vfApp.querySelector('.sg-wrap[data-menu="lang"]');
      if (wrap) toggleStatusMenu(wrap);
      return;
    }
    const sgWrap = e.target.closest('.sg-wrap[data-menu]');
    if (sgWrap) {
      if (e.target.closest('.sm-item')) {
        applyStatusItem(sgWrap.dataset.menu, e.target.closest('.sm-item').dataset.id, sgWrap);
        return;
      }
      if (e.target.closest('.sm-mode')) {
        const mode = e.target.closest('.sm-mode');
        VF_STATUS.langMode = mode.dataset.menuMode;
        document.querySelectorAll('.sm-mode').forEach((m) => m.classList.toggle('on', m.dataset.menuMode === VF_STATUS.langMode));
        vfToast(`编码处理方式：${mode.querySelector('.sm-name').textContent}`);
        return;
      }
      if (e.target.closest('.sm-pop')) return;
      if (e.target.closest('.sg-btn')) toggleStatusMenu(sgWrap);
      return;
    }
    if (e.target.closest('.vf-toast')) return;
    closeStatusMenus();
    const fsBtn = e.target.closest('.fs-btn');
    if (fsBtn) { toggleFusion(fsBtn.dataset.fs); return; }
    const actBtn = e.target.closest('.vf-activity .act');
    if (actBtn) {
      const name = actBtn.dataset.act;
      if (name === vfActivePanel) setFusionToggle('side', vfApp.classList.contains('side-collapsed'));
      else setFusionPanel(name);
      return;
    }
    if (e.target.closest('.side-collapse, .status-side')) { toggleFusion('side'); return; }
    if (e.target.closest('.rail-expand')) { toggleFusion('side'); return; }
    if (e.target.closest('.preview-toggle')) {
      if (vfApp.classList.contains('is-narrow')) return;
      toggleFusion('preview');
      return;
    }
    const nseg = e.target.closest('.vf-narrow-seg button');
    if (nseg) {
      const btns = [...nseg.parentElement.children];
      btns.forEach((b) => b.classList.toggle('on', b === nseg));
      if (nseg.textContent === '预览') vfApp.classList.remove('no-preview');
      else vfApp.classList.add('no-preview');
      return;
    }
    if (e.target.closest('.path-pop .pp-copy')) {
      const p = e.target.closest('.path-pop .pp-copy');
      p.lastChild.textContent = '已复制';
      setTimeout(() => { p.lastChild.textContent = '复制完整路径'; }, 1400);
      return;
    }
    const viewBtn = e.target.closest('#viewTabs button');
    if (viewBtn) { setView(viewBtn.dataset.view); return; }
    const fTab = e.target.closest('.vf .f-tab');
    if (fTab && !e.target.closest('.f-tab .tab-x')) {
      const tpath = fTab.dataset.tabPath;
      vfApp.querySelectorAll('.vf .f-tab').forEach((t) => t.classList.toggle('active', t === fTab));
      if (tpath) {
        if (!vfApp.classList.contains('is-small')) vfRevealPath(tpath);
        else vfToast(`已定位到 ${tpath}（示例）`);
      }
      return;
    }
    const themeBtn = e.target.closest('#themeRow .theme-chip');
    if (themeBtn) { setTheme(themeBtn.dataset.theme); return; }
    const row = e.target.closest('.tree .trow');
    if (row) {
      if (row.classList.contains('vf-node')) return; // interactive explorer manages its own selection
      const tree = row.closest('.tree');
      tree.querySelectorAll('.trow.active').forEach((r) => r.classList.remove('active'));
      row.classList.add('active');
      return;
    }
    const tab = e.target.closest('.tab, .btab, .ctab, .dtab');
    if (tab && !e.target.closest('.tab-x')) {
      const box = tab.closest('.va-tabs, .vb-tabs, .vc-tabs, .vd-tabs');
      if (box) {
        box.querySelectorAll('.active').forEach((t) => t.classList.remove('active'));
        tab.classList.add('active');
      }
    }
  });

  document.addEventListener('input', (e) => {
    const input = e.target.closest('.sm-input');
    if (!input) return;
    const q = input.value.trim().toLowerCase();
    const list = input.closest('.sm-pop').querySelector('.sm-list');
    list.querySelectorAll('.sm-sec').forEach((sec) => {
      let shown = 0;
      sec.querySelectorAll('.sm-item').forEach((it) => {
        const hit = !q || it.textContent.toLowerCase().includes(q);
        it.style.display = hit ? '' : 'none';
        if (hit) shown += 1;
      });
      sec.style.display = shown ? '' : 'none';
    });
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') closeStatusMenus();
  });

  const fromHash = () => {
    const parts = location.hash.slice(1).split(':');
    const view = VIEW_NOTES[parts[0]] ? parts[0] : 'f';
    const theme = THEMES.some((x) => x.id === parts[1]) ? parts[1] : 'one-dark';
    setView(view, false);
    setTheme(theme, false);
  };
  window.addEventListener('hashchange', fromHash);
  fromHash();

  window.addEventListener('resize', fitStage);
  window.addEventListener('load', fitStage);
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(fitStage);
})();
