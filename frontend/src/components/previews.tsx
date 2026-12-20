import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { api, errorMessage } from '../api';
import type { DocModel } from '../model/doc';
import { renderMarkdown, renderMermaid, textStats, type MermaidBlock, type OutlineItem } from '../markdown';
import type { ThemeDefinition } from '../themes';
import { Icon } from '../icons';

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

export interface ScrollSyncBus {
  fromEditor: (ratio: number) => void;
  fromPreview: (ratio: number) => void;
  subscribe: (fn: (source: 'editor' | 'preview', ratio: number) => void) => () => void;
  reset: () => void;
}

export function makeScrollSync(): ScrollSyncBus {
  const subs = new Set<(source: 'editor' | 'preview', ratio: number) => void>();
  let lastSource: 'editor' | 'preview' | null = null;
  let lastAt = 0;
  return {
    fromEditor: (r) => { if (Date.now() - lastAt < 150 && lastSource === 'preview') return; lastSource = 'editor'; lastAt = Date.now(); subs.forEach((f) => f('editor', r)); },
    fromPreview: (r) => { if (Date.now() - lastAt < 150 && lastSource === 'editor') return; lastSource = 'preview'; lastAt = Date.now(); subs.forEach((f) => f('preview', r)); },
    subscribe: (fn) => { subs.add(fn); return () => { subs.delete(fn); }; },
    reset: () => { lastSource = null; lastAt = 0; },
  };
}

export function MarkdownPreview({ doc, initialText, scrollSync, onOutlineJumpRef, showOutline, onToggleOutline, theme, math, mermaid }: {
  doc: DocModel;
  initialText: string;
  scrollSync?: ScrollSyncBus;
  onOutlineJumpRef?: (fn: (line: number) => void) => void;
  showOutline?: boolean;
  onToggleOutline?: () => void;
  theme: ThemeDefinition;
  math?: boolean;
  mermaid?: boolean;
}) {
  const [text, setText] = useState(initialText);
  const [html, setHtml] = useState('');
  const [outline, setOutline] = useState<OutlineItem[]>([]);
  const [stats, setStats] = useState(() => textStats(initialText));
  const [mermaidBlocks, setMermaidBlocks] = useState<MermaidBlock[]>([]);
  const bodyRef = useRef<HTMLDivElement>(null);
  const mdBodyRef = useRef<HTMLDivElement>(null);
  const timer = useRef<number | undefined>(undefined);
  const seq = useRef(0);
  const mermaidSeq = useRef(0);
  const mermaidHadBlocks = useRef(false);
  const [outlineOpen, setOutlineOpen] = useState(!!showOutline);
  useEffect(() => { setOutlineOpen(!!showOutline); }, [showOutline]);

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
        const r = await renderMarkdown(text, doc.path, { math, mermaid });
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
  }, [text, doc.path, math, mermaid]);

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
      </div>
      <div class="md-preview-scroll" ref={bodyRef}>
        <div class="md-body" ref={mdBodyRef} dangerouslySetInnerHTML={{ __html: html }} onClick={(e) => {
          const a = (e.target as HTMLElement).closest('a');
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

/** Spreadsheet-like read-only CSV/TSV viewer. */
export function CsvPreview({ doc, text, onJumpLine }: { doc: DocModel; text: string; onJumpLine: (line: number) => void }) {
  const [rows, setRows] = useState<string[][]>([]);
  const [delimiter, setDelimiter] = useState(',');
  const [err, setErr] = useState<string | null>(null);
  const [limit, setLimit] = useState(500);
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const Papa = (await import('papaparse')).default as any;
        const res = Papa.parse(text, { skipEmptyLines: 'greedy', preview: 5000, delimiter: doc.name.toLowerCase().endsWith('.tsv') || doc.name.toLowerCase().endsWith('.tab') ? '\t' : '' });
        if (cancelled) return;
        setRows(res.data as string[][]);
        setDelimiter(res.meta.delimiter || ',');
        setErr(res.errors && res.errors.length ? String(res.errors[0].message) : null);
      } catch (e) { if (!cancelled) setErr(errorMessage(e)); }
    })();
    return () => { cancelled = true; };
  }, [text, doc.name]);
  const header = rows[0] || [];
  const body = rows.slice(1, limit + 1);
  return (
    <div class="csv-view">
      <div class="csv-bar">
        <span class="vd-chip">表格视图（只读）</span>
        <span class="csv-info">分隔符 <code>{delimiter === '\t' ? '\\t' : delimiter}</code> · {Math.max(0, rows.length - 1)} 行 × {header.length} 列</span>
        {err && <span class="csv-err" title={err}>解析警告：{err.slice(0, 80)}</span>}
        <div class="sp" />
        <span class="csv-hint">单元格点击可跳到源码行 · 在源码视图编辑</span>
      </div>
      <div class="csv-table-wrap">
        <table class="csv-table">
          <thead>
            <tr><th class="csv-rn">#</th>{header.map((h, i) => <th key={i} title={h}>{h || <span class="csv-empty">(空)</span>}</th>)}</tr>
          </thead>
          <tbody>
            {body.map((r, ri) => (
              <tr key={ri} onClick={() => onJumpLine(ri + 2)}>
                <td class="csv-rn">{ri + 2}</td>
                {header.map((_, ci) => <td key={ci} title={r[ci] ?? ''}>{r[ci] ?? ''}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {rows.length > limit + 1 && (
        <div class="csv-more"><button class="vf-btn" onClick={() => setLimit((l) => l + 1000)}>显示更多（已显示 {limit} / {rows.length - 1} 行）</button></div>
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
