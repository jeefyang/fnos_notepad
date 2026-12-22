import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { api, errorMessage } from '../api';
import type { DocModel } from '../model/doc';
import { renderMarkdown, renderMermaid, textStats, type MermaidBlock, type OutlineItem } from '../markdown';
import type { ThemeDefinition } from '../themes';
import { Icon } from '../icons';
import { fmtBytes } from '../util';
import type { ScrollSyncBus } from '../previewBus';

interface MermaidCacheEntry { svg?: string; error?: string; bindFunctions?: (el: Element) => void; }
const MERMAID_CACHE_MAX = 60;
const mermaidCache = new Map<string, MermaidCacheEntry>();

function mermaidCacheSet(key: string, entry: MermaidCacheEntry): void {
  mermaidCache.delete(key);
  mermaidCache.set(key, entry);
  while (mermaidCache.size > MERMAID_CACHE_MAX) {
    const first = mermaidCache.keys().next().value;
    if (first === undefined) break;
    mermaidCache.delete(first);
  }
}

function showMermaidError(view: HTMLElement, msg: string): void {
  view.innerHTML = '';
  const box = document.createElement('div');
  box.className = 'mermaid-error';
  const title = document.createElement('div');
  title.className = 'mermaid-error-title';
  title.textContent = 'Mermaid 渲染失败';
  const detail = document.createElement('div');
  detail.className = 'mermaid-error-detail';
  detail.textContent = msg;
  box.append(title, detail);
  view.append(box);
}

async function copyTextToClipboard(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) { await navigator.clipboard.writeText(text); return true; }
  } catch { /* fall through to execCommand */ }
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed'; ta.style.left = '-9999px'; ta.style.top = '0';
    document.body.appendChild(ta);
    ta.focus(); ta.select();
    const ok = document.execCommand('copy');
    ta.remove();
    return ok;
  } catch { return false; }
}

export function MarkdownPreview({ doc, initialText, scrollSync, onOutlineJumpRef, showOutline, onToggleOutline, onClose, theme, math, mermaid, editable = true, onEditText }: {
  doc: DocModel;
  initialText: string;
  scrollSync?: ScrollSyncBus;
  onOutlineJumpRef?: (fn: (line: number) => void) => void;
  showOutline?: boolean;
  onToggleOutline?: () => void;
  onClose?: () => void;
  theme: ThemeDefinition;
  math?: boolean;
  mermaid?: boolean;
  editable?: boolean;
  onEditText?: (next: string) => boolean;
}) {
  const [text, setText] = useState(initialText);
  const [html, setHtml] = useState('');
  const [outline, setOutline] = useState<OutlineItem[]>([]);
  const [stats, setStats] = useState(() => textStats(initialText));
  const [mermaidBlocks, setMermaidBlocks] = useState<MermaidBlock[]>([]);
  const [lightbox, setLightbox] = useState<{ src: string; alt: string } | null>(null);
  const [lightboxZoom, setLightboxZoom] = useState(false);
  const bodyRef = useRef<HTMLDivElement>(null);
  const mdBodyRef = useRef<HTMLDivElement>(null);
  const timer = useRef<number | undefined>(undefined);
  const seq = useRef(0);
  const mermaidSeq = useRef(0);
  const mermaidHadBlocks = useRef(false);
  const textRef = useRef(text);
  textRef.current = text;
  const [outlineOpen, setOutlineOpen] = useState(!!showOutline);
  useEffect(() => { setOutlineOpen(!!showOutline); }, [showOutline]);

  useEffect(() => {
    if (!lightbox) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); setLightbox(null); }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [lightbox]);

  const toggleTask = (idx: number) => {
    if (!onEditText) return;
    const lines = textRef.current.split('\n');
    const re = /^(\s*(?:[-+*]|\d+[.)])\s+\[)([ xX])(\])(?=\s)/;
    let seen = -1;
    for (let i = 0; i < lines.length; i++) {
      if (!re.test(lines[i])) continue;
      seen++;
      if (seen !== idx) continue;
      lines[i] = lines[i].replace(re, (_m, a: string, mark: string, b: string) => `${a}${mark === ' ' ? 'x' : ' '}${b}`);
      const next = lines.join('\n');
      if (onEditText(next)) setText(next);
      return;
    }
  };

  useEffect(() => {
    const h = (e: Event) => setText((e as CustomEvent<string>).detail);
    doc.key; // keep doc reference
    const target = window as any;
    const key = '__mdPreview_' + doc.key;
    target[key] = h;
    return () => { if (target[key] === h) delete target[key]; };
  }, [doc.key]);

  useEffect(() => {
    const run = async () => {
      const my = ++seq.current;
      try {
        const r = await renderMarkdown(text, doc.path, { math, mermaid, readOnly: !editable });
        if (my !== seq.current) return;
        setMermaidBlocks(r.mermaid);
        setHtml(r.html);
        setOutline(r.outline);
        setStats(r.stats);
      } catch (e) {
        if (my === seq.current) { setMermaidBlocks([]); setHtml(`<pre class="md-error">预览渲染失败：${String(e)}</pre>`); }
      }
    };
    if (timer.current) window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => { void run(); }, 120);
    return () => { if (timer.current) window.clearTimeout(timer.current); };
  }, [text, doc.path, math, mermaid, editable]);

  // render mermaid diagrams after HTML is inserted (and re-render on theme change)
  useEffect(() => {
    const root = mdBodyRef.current;
    if (!root) return;
    const found = mermaidBlocks.length > 0;
    if (!found) {
      if (mermaidHadBlocks.current) {
        mermaidCache.clear();
        mermaidHadBlocks.current = false;
      }
      return;
    }
    mermaidHadBlocks.current = true;
    const my = ++mermaidSeq.current;
    let cancelled = false;
    const byId = new Map(mermaidBlocks.map((b) => [b.id, b.code]));
    const themeKey = `${theme.id}|${theme.type}|${theme.bg}|${theme.panel2}|${theme.text}|${theme.accent}|${theme.border}|${theme.muted}|${theme.strong}`;
    void (async () => {
      for (const el of Array.from(root.querySelectorAll<HTMLElement>('.mermaid-block[data-mermaid-id]'))) {
        if (cancelled || my !== mermaidSeq.current) return;
        const id = el.dataset.mermaidId || '';
        const code = byId.get(id);
        const view = el.querySelector<HTMLElement>('.mermaid-view');
        if (!code || !view) continue;
        const cacheKey = themeKey + '\n' + code;
        // The HTML string was identical, so the DOM node (and its rendered SVG) survived the re-render.
        if (el.dataset.mermaidState === 'done' && el.dataset.mermaidRendered === cacheKey) continue;
        const cached = mermaidCache.get(cacheKey);
        if (cached) {
          if (cached.svg !== undefined) {
            view.innerHTML = cached.svg;
            try { cached.bindFunctions?.(view); } catch { /* ignore */ }
            el.dataset.mermaidState = 'done';
            el.dataset.mermaidRendered = cacheKey;
          } else {
            showMermaidError(view, cached.error || 'Mermaid 渲染失败');
            el.dataset.mermaidState = 'error';
            el.dataset.mermaidRendered = cacheKey;
          }
          continue;
        }
        el.dataset.mermaidState = 'rendering';
        el.dataset.mermaidRendered = '';
        view.innerHTML = '<div class="mermaid-loading"><span class="spinner sm"></span> 正在渲染 Mermaid 图表…</div>';
        try {
          const r = await renderMermaid(code, { theme, diagramId: id });
          if (cancelled || my !== mermaidSeq.current || !el.isConnected) return;
          mermaidCacheSet(cacheKey, { svg: r.svg, bindFunctions: r.bindFunctions });
          view.innerHTML = r.svg;
          try { r.bindFunctions?.(view); } catch { /* ignore */ }
          el.dataset.mermaidState = 'done';
          el.dataset.mermaidRendered = cacheKey;
        } catch (e) {
          if (cancelled || my !== mermaidSeq.current) return;
          const msg = errorMessage(e);
          mermaidCacheSet(cacheKey, { error: msg });
          el.dataset.mermaidState = 'error';
          el.dataset.mermaidRendered = cacheKey;
          showMermaidError(view, msg);
        }
      }
    })();
    return () => { cancelled = true; };
  }, [html, mermaidBlocks, theme]);

  // scroll sync
  useEffect(() => {
    if (!scrollSync) return;
    const body = bodyRef.current;
    if (!body) return;
    let raf = 0;
    const onScroll = () => {
      if (raf) return;
      raf = requestAnimationFrame(() => {
        raf = 0;
        const max = body.scrollHeight - body.clientHeight;
        if (max > 0) scrollSync.fromPreview(body.scrollTop / max);
      });
    };
    body.addEventListener('scroll', onScroll, { passive: true });
    const unsub = scrollSync.subscribe((source, ratio) => {
      if (source !== 'editor') return;
      const max = body.scrollHeight - body.clientHeight;
      if (max > 0) body.scrollTop = ratio * max;
    });
    return () => { body.removeEventListener('scroll', onScroll); unsub(); if (raf) cancelAnimationFrame(raf); };
  }, [scrollSync]);

  useEffect(() => {
    onOutlineJumpRef?.((line: number) => {
      const body = bodyRef.current;
      if (!body) return;
      // find heading element by order: map line to outline index
      const idx = outline.findIndex((o) => o.line === line);
      if (idx >= 0) {
        const els = body.querySelectorAll('h1,h2,h3,h4,h5,h6');
        const el = els[idx] as HTMLElement | undefined;
        if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    });
  }, [outline]);

  const wordLabel = useMemo(() => {
    if (stats.cjk > 0 && stats.words > stats.cjk) return `${stats.cjk} 字 / ${stats.words - stats.cjk} 词`;
    return `${stats.cjk + (stats.words - stats.cjk)} 字`;
  }, [stats]);

  return (
    <div class="md-preview-wrap">
      <div class="vf-prev-head">
        <span class="pv-title">预览</span>
        <span class="vd-chip">Markdown</span>
        <span class="vd-words" title={`${stats.cjk} 中文字 · ${stats.words - stats.cjk} 英文词 · ${stats.chars} 字符`}>{wordLabel}</span>
        <div class="sp" />
        <button class={`ibtn${outlineOpen ? ' on' : ''}`} title="大纲" onClick={() => { setOutlineOpen((v) => !v); onToggleOutline?.(); }}><Icon name="list" size={15} /></button>
        {onClose && <button class="ibtn preview-close" title="关闭预览 (Ctrl+Shift+V)" aria-label="关闭预览" onClick={onClose}><Icon name="close" size={14} /></button>}
      </div>
      <div class="md-preview-scroll" ref={bodyRef}>
        <div class="md-body" ref={mdBodyRef} dangerouslySetInnerHTML={{ __html: html }} onClick={(e) => {
          const target = e.target as HTMLElement;
          const copyBtn = target.closest('.md-copy-btn') as HTMLButtonElement | null;
          if (copyBtn) {
            e.preventDefault();
            e.stopPropagation();
            const block = copyBtn.closest('.md-code-block');
            const code = block?.querySelector('pre')?.textContent || '';
            void copyTextToClipboard(code).then((ok) => {
              if (!ok) { copyBtn.textContent = '复制失败'; return; }
              copyBtn.textContent = '已复制';
              copyBtn.classList.add('copied');
              window.setTimeout(() => {
                if (copyBtn.isConnected) { copyBtn.textContent = '复制'; copyBtn.classList.remove('copied'); }
              }, 1400);
            });
            return;
          }
          const box = target.closest('input.task-list-item-checkbox') as HTMLInputElement | null;
          if (box) {
            e.preventDefault();
            if (!editable || !onEditText) return;
            const boxes = Array.from(mdBodyRef.current?.querySelectorAll<HTMLInputElement>('input.task-list-item-checkbox') || []);
            const idx = boxes.indexOf(box);
            if (idx >= 0) toggleTask(idx);
            return;
          }
          const img = target.closest('img') as HTMLImageElement | null;
          if (img) {
            e.preventDefault();
            setLightboxZoom(false);
            setLightbox({ src: img.currentSrc || img.src, alt: img.alt || '' });
            return;
          }
          const a = target.closest('a');
          if (a) {
            const href = a.getAttribute('href') || '';
            if (href.startsWith('#')) {
              e.preventDefault();
              const id = href.slice(1);
              const el = bodyRef.current?.querySelector(`#${CSS.escape(id)}`);
              (el as HTMLElement | null)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
            }
          }
        }} />
      </div>
      {lightbox && (
        <div class={`md-lightbox${lightboxZoom ? ' zoomed' : ''}`} role="dialog" aria-label="图片预览"
          onClick={(e) => { if (e.target === e.currentTarget) setLightbox(null); }}>
          <img class="md-lightbox-img" src={lightbox.src} alt={lightbox.alt}
            onClick={(e) => { e.stopPropagation(); setLightboxZoom((z) => !z); }} />
          <button type="button" class="md-lightbox-close" title="关闭 (Esc)" onClick={() => setLightbox(null)}><Icon name="close" size={18} /></button>
          <div class="md-lightbox-cap">{lightbox.alt || '点击图片切换缩放 · 点击空白处或按 Esc 关闭'}</div>
        </div>
      )}
      {outlineOpen && (
        <div class="md-outline">
          <div class="md-outline-head"><span>大纲</span><button class="ibtn" onClick={() => setOutlineOpen(false)} title="关闭大纲"><Icon name="close" size={12} /></button></div>
          <div class="md-outline-list">
            {outline.length === 0 && <div class="sm-empty">没有标题</div>}
            {outline.map((o, i) => (
              <button key={i} class="md-outline-item" style={{ paddingLeft: `${8 + (o.level - 1) * 12}px` }} title={o.text}
                onClick={() => {
                  const els = bodyRef.current?.querySelectorAll('h1,h2,h3,h4,h5,h6');
                  const el = els?.[i] as HTMLElement | undefined;
                  el?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                }}>{o.text || '(无标题)'}</button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

interface CsvData {
  rows: string[][];
  delimiter: string;
  newline: string;
  trailingNewline: boolean;
  err: string | null;
  loaded: boolean;
}

/** Spreadsheet-like CSV/TSV viewer with optional in-place editing. */
export function CsvPreview({ doc, text, onJumpLine, editable, onChange, onClose }: {
  doc: DocModel;
  text: string;
  onJumpLine: (line: number) => void;
  editable?: boolean;
  onChange?: (text: string) => boolean;
  onClose?: () => void;
}) {
  const [data, setData] = useState<CsvData>({ rows: [], delimiter: ',', newline: '\n', trailingNewline: false, err: null, loaded: false });
  const [limit, setLimit] = useState(500);
  const [editing, setEditing] = useState<{ r: number; c: number; value: string } | null>(null);
  const editInputRef = useRef<HTMLInputElement>(null);
  const cancelOnBlur = useRef(false);
  const papaRef = useRef<any>(null);
  const canEdit = !!editable && !!onChange;
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const Papa = (await import('papaparse')).default as any;
        papaRef.current = Papa;
        const isTsv = doc.name.toLowerCase().endsWith('.tsv') || doc.name.toLowerCase().endsWith('.tab');
        const res = Papa.parse(text, { skipEmptyLines: false, preview: canEdit ? undefined : 5000, delimiter: isTsv ? '\t' : '' });
        if (cancelled) return;
        let rows = (res.data as string[][]).map((r) => (Array.isArray(r) ? r.slice() : []));
        const newline = text.includes('\r\n') ? '\r\n' : '\n';
        let trailingNewline = false;
        if (rows.length && rows[rows.length - 1].length === 1 && rows[rows.length - 1][0] === '' && /[\r\n]$/.test(text)) {
          rows = rows.slice(0, -1);
          trailingNewline = true;
        }
        if (!rows.length) rows = [['']];
        setData({ rows, delimiter: res.meta.delimiter || (isTsv ? '\t' : ','), newline, trailingNewline, err: res.errors && res.errors.length ? String(res.errors[0].message) : null, loaded: true });
        setEditing(null);
      } catch (e) {
        if (!cancelled) setData((d) => ({ ...d, loaded: true, err: errorMessage(e) }));
      }
    })();
    return () => { cancelled = true; };
  }, [text, doc.name, canEdit]);

  useEffect(() => {
    if (!editing) return;
    const el = editInputRef.current;
    if (el) { el.focus(); el.select(); }
  }, [editing?.r, editing?.c]);

  const colCount = (() => {
    let n = 1;
    for (const r of data.rows) if (r.length > n) n = r.length;
    return n;
  })();

  const commitRows = (next: string[][]) => {
    if (!canEdit || !onChange || !papaRef.current) return;
    const cols = (() => { let n = 1; for (const r of next) if (r.length > n) n = r.length; return n; })();
    const rows = (next.length ? next : [['']]).map((r) => {
      const rr = r.slice();
      while (rr.length < cols) rr.push('');
      return rr;
    });
    try {
      const body = papaRef.current.unparse(rows, { delimiter: data.delimiter || ',', newline: data.newline || '\n' });
      const nextText = body + (data.trailingNewline ? (data.newline || '\n') : '');
      if (onChange(nextText)) {
        setData({ ...data, rows, err: null });
      }
    } catch (e) {
      setData({ ...data, err: errorMessage(e) });
    }
  };

  const startEdit = (r: number, c: number, value: string) => {
    if (!canEdit) return;
    cancelOnBlur.current = false;
    setEditing({ r, c, value });
  };

  const commitEdit = () => {
    if (!editing) return;
    if (cancelOnBlur.current) { cancelOnBlur.current = false; setEditing(null); return; }
    const { r, c, value } = editing;
    const rows = data.rows.map((row) => row.slice());
    if (!rows[r]) rows[r] = [];
    while (rows[r].length <= c) rows[r].push('');
    if (rows[r][c] === value) { setEditing(null); return; }
    rows[r][c] = value;
    setEditing(null);
    commitRows(rows);
  };

  const addRow = () => {
    const rows = data.rows.map((r) => r.slice());
    rows.push(new Array(colCount).fill(''));
    commitRows(rows);
  };
  const insertRowAfter = (r: number) => {
    const rows = data.rows.map((x) => x.slice());
    rows.splice(r + 1, 0, new Array(colCount).fill(''));
    commitRows(rows);
  };
  const deleteRow = (r: number) => {
    if (data.rows.length <= 1) return;
    const rows = data.rows.map((x) => x.slice());
    rows.splice(r, 1);
    commitRows(rows);
  };
  const addCol = () => {
    const rows = data.rows.map((r) => { const rr = r.slice(); while (rr.length < colCount) rr.push(''); rr.push(''); return rr; });
    commitRows(rows);
  };
  const deleteCol = (c: number) => {
    if (colCount <= 1) return;
    const rows = data.rows.map((r) => { const rr = r.slice(); while (rr.length < colCount) rr.push(''); rr.splice(c, 1); return rr; });
    commitRows(rows);
  };

  const editInput = () => editing ? (
    <input ref={editInputRef} class="csv-cell-input" value={editing.value} spellcheck={false}
      onInput={(e) => { const v = (e.currentTarget as HTMLInputElement).value; setEditing((cur) => cur ? { ...cur, value: v } : cur); }}
      onBlur={commitEdit}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === 'Tab') { e.preventDefault(); commitEdit(); }
        else if (e.key === 'Escape') { e.preventDefault(); cancelOnBlur.current = true; setEditing(null); }
      }} />
  ) : null;

  const header = data.rows[0] || [''];
  const body = data.rows.slice(1, limit + 1);
  return (
    <div class="csv-view">
      <div class="csv-bar">
        <span class="vd-chip">{canEdit ? '表格视图（可编辑）' : '表格视图（只读）'}</span>
        <span class="csv-info">分隔符 <code>{data.delimiter === '\t' ? '\\t' : data.delimiter}</code> · {Math.max(0, data.rows.length - 1)} 行 × {colCount} 列</span>
        {canEdit && (
          <>
            <button class="vf-btn sm" title="在末尾添加一行" onClick={addRow}>添加行</button>
            <button class="vf-btn sm" title="在末尾添加一列" onClick={addCol}>添加列</button>
          </>
        )}
        {data.err && <span class="csv-err" title={data.err}>解析警告：{data.err.slice(0, 80)}</span>}
        <div class="sp" />
        <span class="csv-hint">{canEdit ? '双击单元格编辑 · 点击行号跳到源码行' : '单元格点击可跳到源码行 · 在源码视图编辑'}</span>
        {onClose && <button class="ibtn preview-close" title="关闭预览 (Ctrl+Shift+V)" aria-label="关闭预览" onClick={onClose}><Icon name="close" size={14} /></button>}
      </div>
      <div class="csv-table-wrap">
        <table class={`csv-table${canEdit ? ' is-editable' : ''}`}>
          <thead>
            <tr>
              <th class="csv-rn">#</th>
              {Array.from({ length: colCount }, (_, ci) => (
                <th key={ci} title={header[ci] ?? ''}>
                  {editing && editing.r === 0 && editing.c === ci ? editInput() : (
                    <div class="csv-th-inner" onDblClick={() => startEdit(0, ci, header[ci] ?? '')}>
                      <span class="csv-cell-text">{header[ci] || <span class="csv-empty">(空)</span>}</span>
                      {canEdit && colCount > 1 && (
                        <button class="csv-col-del" title="删除该列" onClick={(e) => { e.stopPropagation(); deleteCol(ci); }}><Icon name="close" size={10} /></button>
                      )}
                    </div>
                  )}
                </th>
              ))}
              {canEdit && <th class="csv-actions-head" title="行操作">操作</th>}
            </tr>
          </thead>
          <tbody>
            {body.map((r, ri) => {
              const rowIdx = ri + 1;
              return (
                <tr key={ri}>
                  <td class="csv-rn" title="点击跳到源码行" onClick={() => onJumpLine(ri + 2)}>{ri + 2}</td>
                  {Array.from({ length: colCount }, (_, ci) => {
                    const val = r[ci] ?? '';
                    const isEdit = !!editing && editing.r === rowIdx && editing.c === ci;
                    return (
                      <td key={ci} class={isEdit ? 'csv-cell-editing' : canEdit ? 'csv-cell-editable' : ''} title={isEdit ? undefined : val}
                        onDblClick={() => startEdit(rowIdx, ci, val)}>
                        {isEdit ? editInput() : val}
                      </td>
                    );
                  })}
                  {canEdit && (
                    <td class="csv-row-actions">
                      <button title="在下方插入行" onClick={() => insertRowAfter(rowIdx)}><Icon name="plus" size={11} /></button>
                      <button title="删除该行" onClick={() => deleteRow(rowIdx)}><Icon name="close" size={11} /></button>
                    </td>
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {data.rows.length > limit + 1 && (
        <div class="csv-more"><button class="vf-btn" onClick={() => setLimit((l) => l + 1000)}>显示更多（已显示 {limit} / {data.rows.length - 1} 行）</button></div>
      )}
    </div>
  );
}

/** Image viewer for image files. */
export function ImageViewer({ doc, onInfo }: { doc: DocModel; onInfo?: (info: { width: number; height: number } | null) => void }) {
  const [scale, setScale] = useState<number | 'fit'>('fit');
  const [rotate, setRotate] = useState(0);
  const [err, setErr] = useState<string | null>(null);
  const [natural, setNatural] = useState({ w: 0, h: 0 });
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const [actualScale, setActualScale] = useState(1);
  const wrapRef = useRef<HTMLDivElement>(null);
  const imgRef = useRef<HTMLImageElement>(null);
  const dragRef = useRef<{ x: number; y: number; ox: number; oy: number } | null>(null);
  const [ver, setVer] = useState(0);
  const src = doc.path ? api.rawUrl(doc.path, false, doc.mtimeMs || ver) : '';
  const isSvg = /\.svg$/i.test(doc.name);

  const fit = () => {
    const wrap = wrapRef.current;
    if (!wrap || !natural.w) return;
    const rot = ((rotate % 360) + 360) % 360;
    const w = rot === 90 || rot === 270 ? natural.h : natural.w;
    const h = rot === 90 || rot === 270 ? natural.w : natural.h;
    const s = Math.min(1, Math.min((wrap.clientWidth - 32) / w, (wrap.clientHeight - 32) / h));
    setActualScale(s);
    setOffset({ x: 0, y: 0 });
  };

  useEffect(() => {
    setNatural({ w: 0, h: 0 }); setErr(null); setScale('fit'); setRotate(0); setOffset({ x: 0, y: 0 });
    onInfo?.(null);
  }, [doc.path, doc.mtimeMs]);

  useEffect(() => { if (scale === 'fit') fit(); else { setActualScale(scale); setOffset({ x: 0, y: 0 }); } }, [scale, natural.w, natural.h, rotate]);

  useEffect(() => {
    const onResize = () => { if (scale === 'fit') fit(); };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, [scale, natural.w, natural.h, rotate]);

  useEffect(() => {
    const wrap = wrapRef.current;
    if (!wrap) return;
    const onWheel = (e: WheelEvent) => {
      if (isSvg || e.ctrlKey) e.preventDefault();
      const factor = e.deltaY < 0 ? 1.15 : 1 / 1.15;
      const next = Math.max(0.05, Math.min(20, actualScale * factor));
      setScale(next); setActualScale(next);
    };
    wrap.addEventListener('wheel', onWheel, { passive: false });
    return () => wrap.removeEventListener('wheel', onWheel);
  }, [actualScale, isSvg]);

  const onLoad = () => {
    const img = imgRef.current;
    if (!img) return;
    setNatural({ w: img.naturalWidth, h: img.naturalHeight });
    onInfo?.({ width: img.naturalWidth, height: img.naturalHeight });
    if (scale === 'fit') fit();
  };

  const rot = ((rotate % 360) + 360) % 360;
  return (
    <div class="img-viewer">
      <div class="img-toolbar">
        <button class="vf-btn" onClick={() => { const s = Math.max(0.05, actualScale / 1.25); setScale(s); }} title="缩小"><Icon name="zoomOut" size={14} /> 缩小</button>
        <button class="vf-btn" onClick={() => { const s = Math.min(20, actualScale * 1.25); setScale(s); }} title="放大"><Icon name="zoomIn" size={14} /> 放大</button>
        <button class={`vf-btn${scale === 'fit' ? ' on' : ''}`} onClick={() => setScale('fit')} title="适应窗口"><Icon name="fit" size={14} /> 适应窗口</button>
        <button class={`vf-btn${scale !== 'fit' && actualScale === 1 ? ' on' : ''}`} onClick={() => { setScale(1); setActualScale(1); setOffset({ x: 0, y: 0 }); }} title="1:1">1:1</button>
        <button class="vf-btn" onClick={() => setRotate((r) => (r + 90) % 360)} title="旋转 90°"><Icon name="rotate" size={14} /> 旋转</button>
        <button class="vf-btn" onClick={() => { setVer((v) => v + 1); setErr(null); }} title="重新加载 (F5)"><Icon name="refresh" size={14} /> 刷新</button>
        <div class="sp" />
        <span class="img-info">{natural.w ? `${natural.w} × ${natural.h}` : '—'} · {Math.round(actualScale * 100)}%</span>
      </div>
      <div ref={wrapRef} class="img-stage"
        onPointerDown={(e) => { if ((e.target as HTMLElement).closest('.img-toolbar')) return; dragRef.current = { x: e.clientX, y: e.clientY, ox: offset.x, oy: offset.y }; (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); }}
        onPointerMove={(e) => { if (!dragRef.current) return; setOffset({ x: dragRef.current.ox + e.clientX - dragRef.current.x, y: dragRef.current.oy + e.clientY - dragRef.current.y }); }}
        onPointerUp={() => { dragRef.current = null; }}
        onPointerCancel={() => { dragRef.current = null; }}
        onDblClick={() => { if (scale === 'fit') { setScale(actualScale < 1 ? 1.1 : 1); } else setScale('fit'); }}
        style={{ cursor: 'grab' }}>
        {err ? <div class="img-err">图片加载失败：{err}</div> : (
          <img ref={imgRef} key={`${src}&v=${ver}`} src={src} alt={doc.name} draggable={false}
            style={{ transform: `translate(${offset.x}px, ${offset.y}px) scale(${actualScale}) rotate(${rot}deg)`, transformOrigin: 'center center' }}
            onLoad={onLoad} onError={() => setErr('无法解码该图片')} />
        )}
        {isSvg && <div class="img-svg-note">SVG 以 <code>&lt;img&gt;</code> 安全渲染</div>}
      </div>
      <div class="img-foot">{doc.name} · {doc.size ? `${Math.round(doc.size / 1024 * 10) / 10} KB` : ''}</div>
    </div>
  );
}

/** Built-in PDF viewer (browser-native viewer inside an iframe, read-only). */
export function PdfViewer({ doc }: { doc: DocModel }) {
  const [ver, setVer] = useState(0);
  const src = doc.path ? api.rawUrl(doc.path, false, (doc.mtimeMs || 0) + ver) : '';
  return (
    <div class="pdf-viewer">
      <div class="img-toolbar">
        <span class="vd-chip">PDF 预览（只读）</span>
        <button class="vf-btn" onClick={() => setVer((v) => v + 1)} title="重新加载"><Icon name="refresh" size={14} /> 刷新</button>
        {doc.path && <a class="vf-btn" href={api.rawUrl(doc.path, false, (doc.mtimeMs || 0) + ver)} target="_blank" rel="noopener noreferrer" title="在浏览器新标签页中打开"><Icon name="external" size={14} /> 新标签页打开</a>}
        {doc.path && <a class="vf-btn" href={api.rawUrl(doc.path, true)} download={doc.name} title="下载到本地"><Icon name="download" size={14} /> 下载</a>}
        <div class="sp" />
        <span class="img-info">{doc.size ? fmtBytes(doc.size) : ''} · {doc.name}</span>
      </div>
      <div class="pdf-stage">
        <iframe key={`${src}&v=${ver}`} src={src} title={doc.name} class="pdf-frame" />
      </div>
      <div class="img-foot">PDF 由浏览器内置阅读器显示；若无法显示请点击「新标签页打开」或「下载」。</div>
    </div>
  );
}

/** Placeholder for non-image binaries. */
export function BinaryViewer({ doc }: { doc: DocModel }) {
  return (
    <div class="bin-viewer">
      <div class="bin-card">
        <Icon name="fileplus" size={40} />
        <div class="bin-title">该文件为二进制，不支持预览</div>
        <div class="bin-detail">{doc.name} · {doc.size ? `${Math.round(doc.size / 1024 * 10) / 10} KB` : ''} · {doc.mime || 'application/octet-stream'}</div>
        {doc.path && <a class="vf-btn primary" href={api.rawUrl(doc.path, true)} download={doc.name}>下载到本地</a>}
      </div>
    </div>
  );
}
