import { dirname, resolveRelative } from './util';
import { apiUrl, buildQuery } from './api';
import type { ThemeDefinition } from './themes';

export interface OutlineItem { level: number; text: string; line: number; id: string; }
export interface MermaidBlock { id: string; code: string; }
export interface MdRenderResult { html: string; outline: OutlineItem[]; stats: { chars: number; cjk: number; words: number }; mermaid: MermaidBlock[]; }

export interface MarkdownOptions {
  /** Enable KaTeX math ($...$, $$...$$, ```math). Default true. */
  math?: boolean;
  /** Render ```mermaid blocks as diagrams. Default true. */
  mermaid?: boolean;
  /** Render task list checkboxes as disabled (read-only preview). */
  readOnly?: boolean;
}

const ALERT_LABELS: Record<string, string> = { note: '备注', tip: '提示', important: '重要', warning: '警告', caution: '注意' };

/** Pull `[^label]: definition` lines out of Markdown (outside fenced code); definition lines are blanked in place to keep line numbers stable. */
function extractFootnotes(text: string): { body: string; defs: Record<string, string> } {
  const lines = text.split('\n');
  const out = lines.slice();
  const defs: Record<string, string> = {};
  let fence: string | null = null;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const fm = /^\s{0,3}(`{3,}|~{3,})/.exec(line);
    if (fm) {
      const marker = fm[1][0];
      if (!fence) fence = marker;
      else if (fence === marker && /^\s{0,3}(`{3,}|~{3,})\s*$/.test(line)) fence = null;
      continue;
    }
    if (fence) continue;
    const dm = /^\[\^([^\]\s]+)\]:[ \t]*(.*)$/.exec(line);
    if (!dm) continue;
    const label = dm[1];
    let content = dm[2];
    out[i] = '';
    let j = i + 1;
    while (j < lines.length && /^(?: {2,}|\t)/.test(lines[j])) {
      content += '\n' + lines[j].replace(/^(?: {2,}|\t)/, '');
      out[j] = '';
      j++;
    }
    if (!(label in defs)) defs[label] = content;
    i = j - 1;
  }
  return { body: out.join('\n'), defs };
}

export interface MermaidRenderOptions {
  theme: ThemeDefinition;
  fontFamily?: string;
  diagramId?: string;
}

type MdLib = {
  md: any;
  purify: any;
  hljs: any;
};

type MdLibs = { plain: MdLib; math: MdLib };

let libPromise: Promise<MdLibs> | null = null;

async function loadLibs(): Promise<MdLibs> {
  if (libPromise) return libPromise;
  libPromise = (async () => {
    const [mdMod, taskMod, purifyMod, hljsMod, katexMod, katexPluginMod] = await Promise.all([
      import('markdown-it'),
      import('markdown-it-task-lists'),
      import('dompurify'),
      import('highlight.js/lib/common'),
      import('katex'),
      import('@vscode/markdown-it-katex'),
    ]);
    await import('katex/dist/katex.min.css');
    const MarkdownIt = (mdMod as any).default || mdMod;
    const taskLists = (taskMod as any).default || taskMod;
    const DOMPurify = (purifyMod as any).default || purifyMod;
    const hljs = (hljsMod as any).default || hljsMod;
    const katex = (katexMod as any).default || katexMod;
    const katexPlugin = (katexPluginMod as any).default || katexPluginMod;

    const configure = (withMath: boolean): MdLib => {
      const md = new MarkdownIt({
        html: true,
        linkify: true,
        breaks: false,
        typographer: false,
        highlight(str: string, lang: string) {
          if (lang && hljs.getLanguage(lang)) {
            try {
              return `<pre class="hljs"><code class="language-${escapeAttr(lang)}">${hljs.highlight(str, { language: lang, ignoreIllegals: true }).value}</code></pre>`;
            } catch { /* fallthrough */ }
          }
          try {
            const auto = hljs.highlightAuto(str);
            return `<pre class="hljs"><code>${auto.value}</code></pre>`;
          } catch {
            return `<pre class="hljs"><code>${md.utils.escapeHtml(str)}</code></pre>`;
          }
        },
      });
      md.use(taskLists, { enabled: true, label: true });
      md.core.ruler.before('inline', 'github-alerts', (state: any) => {
        const tokens = state.tokens;
        for (let i = 0; i < tokens.length - 2; i++) {
          if (tokens[i].type !== 'blockquote_open' || tokens[i + 1].type !== 'paragraph_open' || tokens[i + 2].type !== 'inline') continue;
          const m = /^\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\][ \t]*(?:\n|$)/i.exec(tokens[i + 2].content);
          if (!m) continue;
          const type = m[1].toLowerCase();
          tokens[i].attrSet('class', `md-alert md-alert-${type}`);
          tokens[i].attrSet('data-alert-title', ALERT_LABELS[type] || type);
          tokens[i + 2].content = tokens[i + 2].content.slice(m[0].length);
        }
      });
      md.inline.ruler.before('link', 'footnote_ref', (state: any, silent: boolean) => {
        const start = state.pos;
        const src = state.src;
        if (src.charCodeAt(start) !== 0x5b || src[start + 1] !== '^') return false;
        const close = src.indexOf(']', start + 2);
        if (close < 0) return false;
        const label = src.slice(start + 2, close);
        if (!label || /[\s\[\]]/.test(label)) return false;
        const defs = state.env?.fnDefs as Record<string, string> | undefined;
        if (!defs || !(label in defs)) return false;
        if (!silent) {
          const orders: string[] = (state.env.fnOrder ||= []);
          let idx = orders.indexOf(label);
          if (idx < 0) { orders.push(label); idx = orders.length - 1; }
          const tok = state.push('html_inline', '', 0);
          tok.content = `<sup class="md-fn-ref" id="fnref-${escapeAttr(label)}"><a href="#fn-${escapeAttr(label)}">${idx + 1}</a></sup>`;
        }
        state.pos = close + 1;
        return true;
      });
      if (withMath) {
        md.use(katexPlugin, { katex, throwOnError: false, enableFencedBlocks: true });
      }
      const defaultFence = md.renderer.rules.fence;
      md.renderer.rules.fence = (tokens: any[], idx: number, options: any, env: any, self: any) => {
        const token = tokens[idx];
        const info = (token.info || '').trim();
        const langName = info.split(/\s+/)[0].toLowerCase();
        if (langName === 'mermaid') {
          if (env?.noMermaid) {
            return `<pre class="hljs"><code class="language-mermaid">${md.utils.escapeHtml(token.content)}</code></pre>\n`;
          }
          const id = 'md-mermaid-' + (++mermaidSeq);
          const list: MermaidBlock[] = (env.mermaid ||= []);
          list.push({ id, code: token.content });
          return `<div class="mermaid-block" data-mermaid-id="${id}" data-mermaid-state="pending"><div class="mermaid-view"><div class="mermaid-loading"><span class="spinner sm"></span> 正在渲染 Mermaid 图表…</div></div><pre class="mermaid-src">${md.utils.escapeHtml(token.content)}</pre></div>\n`;
        }
        const rendered = defaultFence(tokens, idx, options, env, self);
        return `<div class="md-code-block"><button type="button" class="md-copy-btn" data-md-copy="1" title="复制代码">复制</button>${rendered}</div>\n`;
      };
      const defaultCodeBlock = md.renderer.rules.code_block;
      md.renderer.rules.code_block = (tokens: any[], idx: number, options: any, env: any, self: any) => {
        const rendered = defaultCodeBlock ? defaultCodeBlock(tokens, idx, options, env, self) : self.renderToken(tokens, idx, options);
        return `<div class="md-code-block"><button type="button" class="md-copy-btn" data-md-copy="1" title="复制代码">复制</button>${rendered}</div>\n`;
      };
      const defaultLinkOpen = md.renderer.rules.link_open || ((tokens: any[], idx: number, options: any, _env: any, self: any) => self.renderToken(tokens, idx, options));
      md.renderer.rules.link_open = (tokens: any[], idx: number, options: any, env: any, self: any) => {
        const href = tokens[idx].attrGet('href') || '';
        if (/^https?:\/\//i.test(href)) {
          tokens[idx].attrSet('target', '_blank');
          tokens[idx].attrSet('rel', 'noopener noreferrer');
        }
        return defaultLinkOpen(tokens, idx, options, env, self);
      };
      return { md, purify: DOMPurify, hljs };
    };
    return { plain: configure(false), math: configure(true) };
  })();
  return libPromise;
}

function escapeAttr(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
}

let headingSeq = 0;
let mermaidSeq = 0;

/** Compute word/char statistics. */
export function textStats(text: string): { chars: number; cjk: number; words: number } {
  const cjk = (text.match(/[\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff\u3040-\u30ff\uac00-\ud7af]/g) || []).length;
  const noCjk = text.replace(/[\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff\u3040-\u30ff\uac00-\ud7af]/g, ' ');
  const words = (noCjk.match(/[A-Za-z0-9_]+(?:['’-][A-Za-z0-9_]+)*/g) || []).length;
  return { chars: [...text].length, cjk, words: words + cjk };
}

export async function renderMarkdown(text: string, docPath: string | null, opts: MarkdownOptions = {}): Promise<MdRenderResult> {
  const libs = await loadLibs();
  const withMath = opts.math !== false;
  const withMermaid = opts.mermaid !== false;
  const { md, purify } = withMath ? libs.math : libs.plain;
  const baseDir = docPath ? dirname(docPath) : '/';
  const { body: mdText, defs: fnDefs } = extractFootnotes(text);
  const env: { outline: OutlineItem[]; mermaid: MermaidBlock[]; noMermaid?: boolean; fnDefs: Record<string, string>; fnOrder: string[] } = { outline: [], mermaid: [], noMermaid: !withMermaid, fnDefs, fnOrder: [] };
  headingSeq = 0;
  mermaidSeq = 0;
  const defaultHeadingOpen = md.renderer.rules.heading_open || ((tokens: any[], idx: number, options: any, _env: any, self: any) => self.renderToken(tokens, idx, options));
  md.renderer.rules.heading_open = (tokens: any[], idx: number, options: any, env2: any, self: any) => {
    const tag = tokens[idx].tag as string;
    const level = Number(tag.slice(1)) || 1;
    const inline = tokens[idx + 1];
    const title = inline && inline.type === 'inline' ? inline.content : '';
    const id = 'md-h-' + (++headingSeq);
    tokens[idx].attrSet('id', id);
    env2.outline.push({ level, text: title.trim(), line: 0, id });
    return defaultHeadingOpen(tokens, idx, options, env2, self);
  };
  const defaultImage = md.renderer.rules.image;
  md.renderer.rules.image = (tokens: any[], idx: number, options: any, env2: any, self: any) => {
    const token = tokens[idx];
    const src = token.attrGet('src') || '';
    if (src && !/^(https?:|data:|blob:|\/)/i.test(src) && !src.startsWith('/api/')) {
      const resolved = resolveRelative(baseDir, decodeURIComponent(src.replace(/^\.\//, '')));
      token.attrSet('src', apiUrl('/api/file/raw') + buildQuery({ path: resolved }));
      token.attrSet('data-raw-path', resolved);
      token.attrSet('data-raw-src', src);
    }
    token.attrSet('loading', 'lazy');
    if (defaultImage) return defaultImage(tokens, idx, options, env2, self);
    return self.renderToken(tokens, idx, options);
  };
  let html = md.render(mdText, env);
  if (env.fnOrder.length) {
    const items = env.fnOrder.map((label) => {
      const def = fnDefs[label] ?? '';
      let rendered = '';
      try { rendered = md.renderInline(def, { ...env, fnOrder: [...env.fnOrder] }); } catch { rendered = escapeAttr(def); }
      return `<li id="fn-${escapeAttr(label)}">${rendered}<a class="md-fn-back" href="#fnref-${escapeAttr(label)}" title="返回引用">↩</a></li>`;
    }).join('');
    html += `<section class="md-footnotes"><div class="md-footnotes-title">脚注</div><ol>${items}</ol></section>`;
  }
  // sanitize (keep data-* attrs and target/rel; allow MathML produced by KaTeX)
  try {
    html = purify.sanitize(html, {
      ADD_ATTR: ['target', 'rel', 'data-raw-path', 'data-raw-src', 'loading', 'id', 'valign', 'linebreak'],
      ADD_TAGS: ['input', 'semantics', 'annotation'],
      FORBID_TAGS: ['style', 'form', 'iframe', 'object', 'embed', 'script'],
      ALLOW_DATA_ATTR: true,
    });
  } catch { /* keep unsanitized if purify fails */ }
  if (opts.readOnly) {
    html = html.replace(/<input class="task-list-item-checkbox"/g, '<input class="task-list-item-checkbox" disabled');
  }
  // map heading outline line numbers from source by matching heading text in order
  const lines = text.split('\n');
  let from = 0;
  for (const item of env.outline) {
    for (let i = from; i < lines.length; i++) {
      const m = /^(#{1,6})\s+(.*)$/.exec(lines[i]);
      if (m && m[2].replace(/[#*_`~\[\]]/g, '').trim().startsWith(item.text.replace(/[#*_`~\[\]]/g, '').trim().slice(0, 12))) {
        item.line = i + 1; from = i; break;
      }
    }
  }
  return { html, outline: env.outline, stats: textStats(text), mermaid: env.mermaid };
}

let mermaidLibPromise: Promise<any> | null = null;
let mermaidQueue: Promise<unknown> = Promise.resolve();

async function loadMermaid(): Promise<any> {
  if (mermaidLibPromise) return mermaidLibPromise;
  mermaidLibPromise = (async () => {
    const mod: any = await import('mermaid');
    const mermaid = mod.default || mod;
    mermaid.initialize({ startOnLoad: false, securityLevel: 'strict', theme: 'base' });
    return mermaid;
  })();
  return mermaidLibPromise;
}

function mermaidConfig(o: MermaidRenderOptions): Record<string, unknown> {
  const t = o.theme;
  const dark = t.type === 'dark';
  const vars: Record<string, string> = {
    darkMode: dark ? 'true' : 'false',
    background: t.bg,
    primaryColor: t.panel2,
    primaryTextColor: t.text,
    primaryBorderColor: t.border,
    secondaryColor: t.panel,
    secondaryTextColor: t.text,
    secondaryBorderColor: t.border,
    tertiaryColor: t.panel2,
    tertiaryTextColor: t.text,
    tertiaryBorderColor: t.border,
    lineColor: t.muted,
    textColor: t.text,
    titleColor: t.strong,
    mainBkg: t.panel2,
    nodeBorder: t.accent,
    nodeTextColor: t.text,
    clusterBkg: t.panel,
    clusterBorder: t.border,
    edgeLabelBackground: t.bg,
    labelTextColor: t.text,
    noteBkgColor: t.panel2,
    noteTextColor: t.text,
    noteBorderColor: t.accent,
    actorBkg: t.panel2,
    actorBorder: t.accent,
    actorTextColor: t.text,
    actorLineColor: t.border,
    signalColor: t.text,
    signalTextColor: t.text,
    labelBoxBkgColor: t.panel2,
    labelBoxBorderColor: t.accent,
    loopTextColor: t.text,
    activationBkgColor: t.panel,
    activationBorderColor: t.border,
    sequenceNumberColor: t.accentFg,
  };
  return {
    startOnLoad: false,
    theme: 'base',
    darkMode: dark,
    themeVariables: vars,
    fontFamily: o.fontFamily || 'var(--sans)',
    suppressErrorRendering: true,
    securityLevel: 'strict',
  };
}

/** Render a single Mermaid diagram to SVG markup. */
export async function renderMermaid(code: string, opts: MermaidRenderOptions): Promise<{ svg: string; diagramType: string; bindFunctions?: (el: Element) => void }> {
  if (!code.trim()) throw new Error('Mermaid 代码为空');
  const run = async () => {
    const mermaid = await loadMermaid();
    mermaid.initialize(mermaidConfig(opts));
    const id = 'mmd-' + (opts.diagramId || 'x') + '-' + Math.random().toString(36).slice(2, 8);
    try {
      const r = await mermaid.render(id, code);
      if (!r || typeof r.svg !== 'string') throw new Error('Mermaid 未返回 SVG');
      return { svg: r.svg, diagramType: String(r.diagramType || ''), bindFunctions: typeof r.bindFunctions === 'function' ? r.bindFunctions : undefined };
    } finally {
      try { document.getElementById(id)?.remove(); } catch { /* ignore */ }
      try { document.querySelectorAll('[id^="d' + id + '"]').forEach((el) => el.remove()); } catch { /* ignore */ }
    }
  };
  const p = mermaidQueue.then(run, run);
  mermaidQueue = p.catch(() => undefined);
  return p;
}

export async function highlightCode(code: string, lang: string): Promise<string> {
  try {
    const hljs = (await import('highlight.js/lib/common')).default as any;
    if (lang && hljs.getLanguage(lang)) return hljs.highlight(code, { language: lang, ignoreIllegals: true }).value;
    return hljs.highlightAuto(code).value;
  } catch {
    return escapeAttr(code);
  }
}

/** Extract simple symbols for "Go to Symbol" when no language service is available. */
export function extractSymbols(text: string, langId: string): { name: string; kind: string; line: number; column: number }[] {
  const out: { name: string; kind: string; line: number; column: number }[] = [];
  const lines = text.split('\n');
  if (langId === 'markdown') {
    lines.forEach((l, i) => {
      const m = /^(#{1,6})\s+(.+?)\s*#*\s*$/.exec(l);
      if (m) out.push({ name: m[2], kind: 'h' + m[1].length, line: i + 1, column: 1 });
    });
    return out;
  }
  const patterns: [RegExp, string][] = [
    [/^\s*(?:export\s+)?(?:default\s+)?(?:async\s+)?function\s*\*?\s*([A-Za-z_$][\w$]*)/, 'function'],
    [/^\s*(?:export\s+)?(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=\s*(?:async\s*)?(?:\([^)]*\)|[A-Za-z_$][\w$]*)\s*=>/, 'function'],
    [/^\s*(?:export\s+)?(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*(?::[^=]+)?=\s*[^=>]/, 'constant'],
    [/^\s*(?:export\s+)?(?:abstract\s+)?class\s+([A-Za-z_$][\w$]*)/, 'class'],
    [/^\s*(?:export\s+)?(?:interface|type|enum)\s+([A-Za-z_$][\w$]*)/, 'type'],
    [/^\s*(?:export\s+)?(?:struct|trait|enum|impl(?:<[^>]*>)?)\s+(?:for\s+)?([A-Za-z_][\w]*)/, 'type'],
    [/^\s*(?:pub\s+)?(?:async\s+)?fn\s+([A-Za-z_][\w]*)/, 'function'],
    [/^\s*(?:pub\s+)?(?:const|static|let)\s+(?:mut\s+)?([A-Za-z_][\w]*)/, 'constant'],
    [/^\s*(?:async\s+)?def\s+([A-Za-z_]\w*)/, 'function'],
    [/^\s*class\s+([A-Za-z_]\w*)/, 'class'],
    [/^\s*(?:public|private|protected|static|final|abstract|\s)*\s*(?:class|interface|enum|record)\s+([A-Za-z_$][\w$]*)/, 'class'],
    [/^\s*(?:public|private|protected|static|final|synchronized|abstract|\s)+[\w<>\[\],\s]+\s+([A-Za-z_$][\w$]*)\s*\([^;]*\)\s*(?:throws[^{]*)?\{/, 'method'],
    [/^\s*func\s+(?:\([^)]*\)\s*)?([A-Za-z_]\w*)/, 'function'],
    [/^\s*type\s+([A-Za-z_]\w*)/, 'type'],
    [/^\s*([A-Za-z_][\w]*)\s*[:=]\s*function\b/, 'function'],
    [/^\s*(?:local\s+)?function\s+([A-Za-z_][\w]*)/, 'function'],
    [/^\s*([A-Za-z_][\w.-]*)\s*\(\)\s*\{/, 'method'],
    [/^\s*([A-Za-z_][\w]*)\s*:\s*(?:string|number|boolean|any|void)\b/, 'property'],
    [/^\s*\{?\s*"([^"]+)"\s*:\s*/, 'property'],
    [/^([A-Za-z_][\w.-]*)\s*[:=]\s*$/, 'property'],
    [/^\s*(?:CREATE|ALTER)\s+(?:TABLE|VIEW|INDEX|FUNCTION|PROCEDURE)\s+(?:IF\s+NOT\s+EXISTS\s+)?([`"\[]?[\w.]+[`"\]]?)/i, 'class'],
  ];
  lines.forEach((l, i) => {
    for (const [re, kind] of patterns) {
      const m = re.exec(l);
      if (m && m[1] && m[1].length < 120) {
        out.push({ name: m[1], kind, line: i + 1, column: (m.index || 0) + 1 });
        break;
      }
    }
  });
  return out.slice(0, 500);
}
