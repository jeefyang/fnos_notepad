import { apiUrl, buildQuery } from './api';
import { dirname, resolveRelative } from './util';
import { renderMarkdown, renderMermaid } from './markdown';
import type { ThemeDefinition } from './themes';
import katexCssRaw from 'katex/dist/katex.min.css?raw';
import font0 from 'katex/dist/fonts/KaTeX_AMS-Regular.woff2?inline';
import font1 from 'katex/dist/fonts/KaTeX_Caligraphic-Bold.woff2?inline';
import font2 from 'katex/dist/fonts/KaTeX_Caligraphic-Regular.woff2?inline';
import font3 from 'katex/dist/fonts/KaTeX_Fraktur-Bold.woff2?inline';
import font4 from 'katex/dist/fonts/KaTeX_Fraktur-Regular.woff2?inline';
import font5 from 'katex/dist/fonts/KaTeX_Main-Bold.woff2?inline';
import font6 from 'katex/dist/fonts/KaTeX_Main-BoldItalic.woff2?inline';
import font7 from 'katex/dist/fonts/KaTeX_Main-Italic.woff2?inline';
import font8 from 'katex/dist/fonts/KaTeX_Main-Regular.woff2?inline';
import font9 from 'katex/dist/fonts/KaTeX_Math-BoldItalic.woff2?inline';
import font10 from 'katex/dist/fonts/KaTeX_Math-Italic.woff2?inline';
import font11 from 'katex/dist/fonts/KaTeX_SansSerif-Bold.woff2?inline';
import font12 from 'katex/dist/fonts/KaTeX_SansSerif-Italic.woff2?inline';
import font13 from 'katex/dist/fonts/KaTeX_SansSerif-Regular.woff2?inline';
import font14 from 'katex/dist/fonts/KaTeX_Script-Regular.woff2?inline';
import font15 from 'katex/dist/fonts/KaTeX_Size1-Regular.woff2?inline';
import font16 from 'katex/dist/fonts/KaTeX_Size2-Regular.woff2?inline';
import font17 from 'katex/dist/fonts/KaTeX_Size3-Regular.woff2?inline';
import font18 from 'katex/dist/fonts/KaTeX_Size4-Regular.woff2?inline';
import font19 from 'katex/dist/fonts/KaTeX_Typewriter-Regular.woff2?inline';

const KATEX_FONTS: Record<string, string> = {
  'KaTeX_AMS-Regular.woff2': font0,
  'KaTeX_Caligraphic-Bold.woff2': font1,
  'KaTeX_Caligraphic-Regular.woff2': font2,
  'KaTeX_Fraktur-Bold.woff2': font3,
  'KaTeX_Fraktur-Regular.woff2': font4,
  'KaTeX_Main-Bold.woff2': font5,
  'KaTeX_Main-BoldItalic.woff2': font6,
  'KaTeX_Main-Italic.woff2': font7,
  'KaTeX_Main-Regular.woff2': font8,
  'KaTeX_Math-BoldItalic.woff2': font9,
  'KaTeX_Math-Italic.woff2': font10,
  'KaTeX_SansSerif-Bold.woff2': font11,
  'KaTeX_SansSerif-Italic.woff2': font12,
  'KaTeX_SansSerif-Regular.woff2': font13,
  'KaTeX_Script-Regular.woff2': font14,
  'KaTeX_Size1-Regular.woff2': font15,
  'KaTeX_Size2-Regular.woff2': font16,
  'KaTeX_Size3-Regular.woff2': font17,
  'KaTeX_Size4-Regular.woff2': font18,
  'KaTeX_Typewriter-Regular.woff2': font19,
};

const MAX_IMG_BYTES = 8 * 1024 * 1024;
const MAX_TOTAL_EMBED = 30 * 1024 * 1024;

export interface ExportBuildOptions {
  format: 'html' | 'text';
  title: string;
  theme: ThemeDefinition;
  markdown: boolean;
  math: boolean;
  mermaid: boolean;
  embedImages: boolean;
  sourceName: string;
  docPath: string | null;
  onProgress?: (message: string) => void;
}

export interface ExportBuildResult {
  content: string;
  warnings: string[];
  mermaidCount: number;
  imageCount: number;
  embeddedImages: number;
  katexIncluded: boolean;
}

function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
}

function cssValue(s: string): string {
  return String(s ?? '').replace(/<\/style/gi, '').replace(/[\r\n]/g, ' ');
}

function errorText(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const fr = new FileReader();
    fr.onload = () => resolve(String(fr.result || ''));
    fr.onerror = () => reject(fr.error || new Error('读取失败'));
    fr.readAsDataURL(blob);
  });
}

function katexCssWithFonts(): string {
  return katexCssRaw.replace(
    /src:url\(fonts\/([^)]+\.woff2)\) format\("woff2"\),url\([^)]*\) format\("woff"\),url\([^)]*\) format\("truetype"\)/g,
    (m, name: string) => KATEX_FONTS[name] ? `src:url(${KATEX_FONTS[name]}) format("woff2")` : m,
  );
}

function themeVarsCss(theme: ThemeDefinition): string {
  const syn = theme.syntax;
  const vars: Record<string, string> = {
    '--bg': theme.bg,
    '--panel': theme.panel,
    '--panel-2': theme.panel2,
    '--border': theme.border,
    '--line': theme.line,
    '--text': theme.text,
    '--strong': theme.strong,
    '--muted': theme.muted,
    '--accent': theme.accent,
    '--accent-fg': theme.accentFg,
    '--accent-soft': theme.accentSoft,
    '--dirty': theme.dirty,
    '--ins': syn.inserted,
    '--del': syn.deleted,
    '--kw': syn.keyword,
    '--str': syn.string,
    '--num': syn.number,
    '--cm': syn.comment,
    '--fn': syn.function,
    '--type': syn.type,
    '--hd': syn.heading,
    '--prop': syn.property,
    '--op': syn.operator,
    '--tag': syn.tag,
    '--attr': syn.attribute,
    '--bool': syn.bool,
    '--mono': "'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, Consolas, 'Liberation Mono', monospace",
    '--sans': "system-ui, -apple-system, 'Segoe UI', 'PingFang SC', 'Microsoft YaHei', 'Noto Sans CJK SC', sans-serif",
  };
  const lines = Object.entries(vars).map(([k, v]) => `${k}:${cssValue(v)};`);
  const type = theme.type;
  return `:root{${lines.join('')}color-scheme:${type};}`;
}

const EXPORT_CSS = `
*{box-sizing:border-box;}
html{-webkit-text-size-adjust:100%;}
body{margin:0;background:var(--panel);color:var(--text);font-family:var(--sans);line-height:1.6;-webkit-font-smoothing:antialiased;}
.export-page{max-width:900px;margin:28px auto;background:var(--bg);border:1px solid var(--line);border-radius:14px;box-shadow:0 14px 44px rgba(0,0,0,.16);padding:40px 48px 34px;}
.export-footer{margin-top:34px;padding-top:12px;border-top:1px solid var(--line);color:var(--muted);font-size:11.5px;text-align:right;line-height:1.6;word-break:break-word;}
.md-body{font-size:14px;line-height:1.78;color:var(--text);word-wrap:break-word;}
.md-body>:first-child{margin-top:0;}
.md-body h1{font-size:26px;margin:4px 0 14px;letter-spacing:-.02em;color:var(--strong);line-height:1.3;padding-bottom:7px;border-bottom:1px solid var(--line);}
.md-body h2{font-size:18px;margin:26px 0 10px;color:var(--strong);letter-spacing:-.01em;display:flex;align-items:center;gap:8px;}
.md-body h2::before{content:'';width:3px;height:16px;border-radius:2px;background:var(--accent);display:inline-block;flex:none;}
.md-body h3{font-size:15.5px;margin:20px 0 7px;color:var(--strong);}
.md-body h4,.md-body h5,.md-body h6{font-size:14px;margin:16px 0 5px;color:var(--strong);}
.md-body blockquote{margin:12px 0;padding:9px 14px;border-left:3px solid var(--accent);background:var(--accent-soft);border-radius:0 8px 8px 0;color:var(--text);}
.md-body blockquote p{margin:0;}
.md-body p{margin:9px 0;}
.md-body strong{color:var(--strong);font-weight:650;}
.md-body ul,.md-body ol{margin:7px 0 11px;padding-left:24px;}
.md-body li{margin:4px 0;}
.md-body li>p{margin:2px 0;}
.md-body a{color:var(--accent);text-decoration:none;border-bottom:1px solid color-mix(in srgb,var(--accent) 38%,transparent);}
.md-body a:hover{border-bottom-color:var(--accent);}
.md-body code{font-family:var(--mono);font-size:.86em;background:var(--panel-2);padding:1.5px 5px;border-radius:4px;color:var(--hd);}
.md-body pre{font-family:var(--mono);font-size:12.5px;line-height:1.65;background:var(--panel);border:1px solid var(--line);border-radius:9px;padding:12px 14px;margin:12px 0;overflow:auto;}
.md-body pre code{background:none;padding:0;color:var(--text);font-size:inherit;}
.md-body hr{border:0;border-top:1px solid var(--line);margin:20px 0;}
.md-body img{max-width:100%;height:auto;border-radius:8px;border:1px solid var(--line);}
.md-body table{width:100%;border-collapse:collapse;margin:12px 0;font-size:13px;display:block;overflow-x:auto;}
.md-body th{text-align:left;padding:7px 11px;border-bottom:1.5px solid var(--line);color:var(--strong);font-weight:600;white-space:nowrap;}
.md-body td{padding:7px 11px;border-bottom:1px solid color-mix(in srgb,var(--line) 65%,transparent);}
.md-body input[type="checkbox"]{accent-color:var(--accent);margin-right:5px;vertical-align:middle;}
.md-body ul.contains-task-list{padding-left:6px;}
.md-body li.task-list-item{list-style:none;}
.md-body input.task-list-item-checkbox{width:14px;height:14px;margin:0 6px 0 0;vertical-align:-2px;}
.md-body .plain-doc{font-family:var(--mono);font-size:12.5px;line-height:1.65;white-space:pre-wrap;word-break:break-word;background:var(--panel);border:1px solid var(--line);border-radius:9px;padding:14px 16px;margin:0;}
.md-body .katex{font-size:1.08em;}
.md-body .katex-display{overflow-x:auto;overflow-y:hidden;padding:4px 0;margin:12px 0;}
.md-body p.katex-block{overflow-x:auto;margin:12px 0;}
.md-body .katex-error{color:var(--dirty)!important;}
.md-body .mermaid-block{margin:14px 0;padding:12px 14px;border:1px solid var(--line);border-radius:9px;background:var(--panel);overflow:hidden;text-align:center;}
.md-body .mermaid-view{display:flex;justify-content:center;overflow-x:auto;}
.md-body .mermaid-view svg{max-width:100%;height:auto;display:block;margin:0 auto;}
.md-body blockquote.md-alert{border-left-width:3px;border-radius:0 8px 8px 0;padding:9px 14px;}
.md-body blockquote.md-alert::before{content:attr(data-alert-title);display:block;font-weight:650;font-size:12.5px;margin-bottom:3px;letter-spacing:.02em;}
.md-body blockquote.md-alert-note{border-left-color:var(--accent);background:color-mix(in srgb,var(--accent) 12%,transparent);}
.md-body blockquote.md-alert-note::before{color:var(--accent);}
.md-body blockquote.md-alert-tip{border-left-color:var(--ins);background:color-mix(in srgb,var(--ins) 12%,transparent);}
.md-body blockquote.md-alert-tip::before{color:var(--ins);}
.md-body blockquote.md-alert-important{border-left-color:var(--kw);background:color-mix(in srgb,var(--kw) 12%,transparent);}
.md-body blockquote.md-alert-important::before{color:var(--kw);}
.md-body blockquote.md-alert-warning{border-left-color:var(--dirty);background:color-mix(in srgb,var(--dirty) 13%,transparent);}
.md-body blockquote.md-alert-warning::before{color:var(--dirty);}
.md-body blockquote.md-alert-caution{border-left-color:var(--del);background:color-mix(in srgb,var(--del) 12%,transparent);}
.md-body blockquote.md-alert-caution::before{color:var(--del);}
.md-body .md-fn-ref{font-size:.75em;line-height:0;margin-left:1px;}
.md-body .md-fn-ref a{border-bottom:none;font-weight:600;}
.md-body .md-footnotes{margin-top:24px;padding-top:12px;border-top:1px solid var(--line);font-size:12.5px;color:var(--muted);}
.md-body .md-footnotes-title{font-weight:650;color:var(--strong);margin-bottom:4px;}
.md-body .md-footnotes ol{margin:4px 0 0;padding-left:20px;}
.md-body .md-footnotes li{margin:3px 0;}
.md-body .md-footnotes li p{margin:0;display:inline;}
.md-body .md-fn-back{margin-left:5px;border-bottom:none;font-size:12px;}
.hljs-comment,.hljs-quote{color:var(--cm);font-style:italic;}
.hljs-keyword,.hljs-selector-tag,.hljs-literal,.hljs-doctag,.hljs-name{color:var(--kw);}
.hljs-string,.hljs-regexp,.hljs-addition,.hljs-attribute,.hljs-meta .hljs-string{color:var(--str);}
.hljs-number,.hljs-symbol,.hljs-bullet,.hljs-variable,.hljs-template-variable,.hljs-link{color:var(--num);}
.hljs-title,.hljs-section,.hljs-title.function_{color:var(--fn);}
.hljs-type,.hljs-built_in,.hljs-class .hljs-title,.hljs-title.class_{color:var(--type);}
.hljs-attr,.hljs-property,.hljs-params{color:var(--attr);}
.hljs-tag{color:var(--tag);}
.hljs-meta{color:var(--op);}
.hljs-deletion{color:var(--del);}
.hljs-emphasis{font-style:italic;}
.hljs-strong{font-weight:700;}
@media (max-width:720px){
  body{padding:0;}
  .export-page{margin:0;border:0;border-radius:0;box-shadow:none;padding:24px 18px 28px;}
  .md-body{font-size:13.5px;}
}
@media print{
  body{background:var(--bg);padding:0;-webkit-print-color-adjust:exact;print-color-adjust:exact;}
  .export-page{max-width:none;margin:0;border:0;border-radius:0;box-shadow:none;padding:0;background:var(--bg);}
  .export-footer{margin-top:22px;}
  .md-body{font-size:11.5pt;}
  .md-body h1,.md-body h2,.md-body h3,.md-body h4{break-after:avoid;}
  .md-body pre,.md-body blockquote,.md-body table,.md-body .mermaid-block,.md-body img{break-inside:avoid;}
  .md-body table{display:table;}
  .md-body pre{white-space:pre-wrap;word-break:break-word;}
}
`;

function exportTimestamp(): string {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

export async function buildExport(text: string, opts: ExportBuildOptions): Promise<ExportBuildResult> {
  if (opts.format === 'text') {
    return { content: text, warnings: [], mermaidCount: 0, imageCount: 0, embeddedImages: 0, katexIncluded: false };
  }
  const warnings: string[] = [];
  let bodyHtml = '';
  let mermaidCount = 0;
  let imageCount = 0;
  let embeddedImages = 0;
  let katexIncluded = false;

  if (!opts.markdown) {
    bodyHtml = `<pre class="plain-doc">${escapeHtml(text)}</pre>`;
  } else {
    opts.onProgress?.('正在渲染 Markdown…');
    const md = await renderMarkdown(text, opts.docPath, { math: opts.math, mermaid: opts.mermaid, readOnly: true });
    const root = document.createElement('div');
    root.innerHTML = md.html;

    for (const block of Array.from(root.querySelectorAll('.md-code-block'))) {
      const pre = block.querySelector('pre');
      if (pre) block.replaceWith(pre); else block.querySelector('.md-copy-btn')?.remove();
    }

    if (opts.mermaid && md.mermaid.length) {
      const blocks = Array.from(root.querySelectorAll<HTMLElement>('.mermaid-block[data-mermaid-id]'));
      const byId = new Map(md.mermaid.map((b) => [b.id, b.code]));
      for (let i = 0; i < blocks.length; i++) {
        const el = blocks[i];
        const code = byId.get(el.dataset.mermaidId || '');
        if (!code) continue;
        opts.onProgress?.(`正在渲染 Mermaid 图表 ${i + 1}/${blocks.length}…`);
        try {
          const r = await renderMermaid(code, { theme: opts.theme, diagramId: 'export-' + i });
          el.innerHTML = `<div class="mermaid-view">${r.svg}</div>`;
          el.setAttribute('data-mermaid-state', 'done');
          mermaidCount++;
        } catch (e) {
          warnings.push(`Mermaid 图表 ${i + 1} 渲染失败，已保留源码块：${errorText(e)}`);
          const pre = document.createElement('pre');
          pre.className = 'hljs';
          const codeEl = document.createElement('code');
          codeEl.className = 'language-mermaid';
          codeEl.textContent = code;
          pre.appendChild(codeEl);
          el.replaceWith(pre);
        }
      }
    }

    const imgs = Array.from(root.querySelectorAll('img'));
    imageCount = imgs.length;
    if (imgs.length && !opts.embedImages) {
      let local = 0;
      for (const img of imgs) {
        const rawPath = img.getAttribute('data-raw-path') || '';
        const rawSrc = img.getAttribute('data-raw-src') || '';
        if (rawPath) {
          local++;
          img.setAttribute('src', rawSrc || rawPath);
        }
      }
      if (local) warnings.push(`未内嵌 ${local} 张本地图片；导出 HTML 需与图片保持相对位置才能正常显示`);
    } else if (imgs.length) {
      let embeddedBytes = 0;
      let totalTried = 0;
      for (const img of imgs) {
        const src = img.getAttribute('src') || '';
        const rawPath = img.getAttribute('data-raw-path') || '';
        const rawSrc = img.getAttribute('data-raw-src') || '';
        if (!src && !rawPath) continue;
        if (/^data:/i.test(src)) continue;
        let fetchUrl = '';
        let local = false;
        let label = img.getAttribute('alt') || rawPath || src;
        if (rawPath) {
          fetchUrl = apiUrl('/api/file/raw') + buildQuery({ path: rawPath });
          local = true;
          label = rawSrc || rawPath;
        } else if (src.startsWith('/api/')) {
          fetchUrl = src;
          local = true;
        } else if (src.startsWith('/') && !src.startsWith('//')) {
          if (src.includes('/api/file/raw')) { fetchUrl = src; local = true; }
          else { fetchUrl = apiUrl('/api/file/raw') + buildQuery({ path: src }); local = true; label = src; }
        } else if (/^https?:/i.test(src)) {
          fetchUrl = src;
          local = false;
        } else if (src) {
          const resolved = resolveRelative(opts.docPath ? dirname(opts.docPath) : '/', decodeURIComponent(src.replace(/^\.\//, '')));
          fetchUrl = apiUrl('/api/file/raw') + buildQuery({ path: resolved });
          local = true;
          label = resolved;
        }
        if (!fetchUrl) continue;
        totalTried++;
        opts.onProgress?.(`正在内嵌图片 ${totalTried}/${imgs.length}…`);
        try {
          const ctrl = new AbortController();
          const timer = window.setTimeout(() => ctrl.abort(), 15000);
          let res: Response;
          try {
            res = await fetch(fetchUrl, local
              ? { credentials: 'same-origin', cache: 'no-store', signal: ctrl.signal }
              : { credentials: 'omit', mode: 'cors', cache: 'no-store', signal: ctrl.signal });
          } finally { window.clearTimeout(timer); }
          if (!res.ok) throw new Error(`HTTP ${res.status}`);
          const blob = await res.blob();
          if (blob.size > MAX_IMG_BYTES) {
            warnings.push(`图片过大（${Math.round(blob.size / 1024)} KB）未内嵌：${label}`);
            if (rawPath) img.setAttribute('src', rawSrc || rawPath);
            continue;
          }
          if (embeddedBytes + blob.size > MAX_TOTAL_EMBED) {
            warnings.push(`已内嵌图片总大小超过 ${Math.round(MAX_TOTAL_EMBED / 1024 / 1024)} MB，后续图片保留原引用：${label}`);
            if (rawPath) img.setAttribute('src', rawSrc || rawPath);
            continue;
          }
          const dataUrl = await blobToDataUrl(blob);
          img.setAttribute('src', dataUrl);
          embeddedBytes += blob.size;
          embeddedImages++;
        } catch (e) {
          if (local) warnings.push(`图片无法内嵌，已保留引用：${label}（${errorText(e)}）`);
          else warnings.push(`外部图片无法内嵌（可能受跨域限制），保留原链接：${label}`);
          if (rawPath) img.setAttribute('src', rawSrc || rawPath);
        }
      }
    }
    for (const img of Array.from(root.querySelectorAll('img'))) {
      img.removeAttribute('data-raw-path');
      img.removeAttribute('data-raw-src');
    }
    katexIncluded = !!opts.math && !!root.querySelector('.katex');
    bodyHtml = root.innerHTML;
  }

  const title = opts.title || opts.sourceName || '文档';
  const sourceLine = opts.sourceName ? ` · 源文件：${escapeHtml(opts.sourceName)}` : '';
  const content = `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="generator" content="肥牛文本 fnpad">
<title>${escapeHtml(title)}</title>
<style>
${themeVarsCss(opts.theme)}
${EXPORT_CSS}
${katexIncluded ? katexCssWithFonts() : ''}
</style>
</head>
<body>
<main class="export-page">
<div class="md-body">
${bodyHtml}
</div>
<footer class="export-footer">由 肥牛文本 导出${sourceLine} · ${escapeHtml(exportTimestamp())}</footer>
</main>
</body>
</html>
`;
  return { content, warnings, mermaidCount, imageCount, embeddedImages, katexIncluded };
}
