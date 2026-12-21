import { useEffect, useState } from 'preact/hooks';
import type { ComponentChildren } from 'preact';
import { api } from '../api';
import { vsLangCandidates } from './iconLang';
import packIndex from './packs/index.json';
import packPreviewData from './packs/previews.json';

export type PackId = 'material' | 'vscode' | 'catppuccin' | 'great' | 'symbols';

export const ICON_PACK_IDS: readonly PackId[] = ['material', 'vscode', 'catppuccin', 'great', 'symbols'];

export interface IconPackMeta { id: PackId; label: string; short: string; icons: number }
export const ICON_PACK_META: readonly IconPackMeta[] = [
  { id: 'material', label: 'Material Icon Theme', short: 'Material', icons: packIndex.material.icons },
  { id: 'vscode', label: 'VSCode Icons', short: 'VSCode Icons', icons: packIndex.vscode.icons },
  { id: 'catppuccin', label: 'Catppuccin Icons', short: 'Catppuccin', icons: packIndex.catppuccin.icons },
  { id: 'great', label: 'VSCode Great Icons', short: 'Great Icons', icons: packIndex.great.icons },
  { id: 'symbols', label: 'Symbol Icons', short: 'Symbol', icons: packIndex.symbols.icons },
];

type IconDef = [string, string];

const PACK_PREVIEWS = packPreviewData as Record<PackId, IconDef[]>;
const PACK_SOURCE: Record<PackId, string> = {
  material: 'Material Icon Theme 5.41 · MIT',
  vscode: 'VSCode Icons 13.0 · MIT',
  catppuccin: 'Catppuccin Icons 1.26 · MIT',
  great: 'VSCode Great Icons 2.1 · MIT',
  symbols: 'Symbol Icons 0.0.26 · MIT',
};

export function packPreviews(id: string): IconDef[] {
  return PACK_PREVIEWS[id as PackId] || [];
}

export function packSource(id: string): string {
  return PACK_SOURCE[id as PackId] || '用户导入 · 本地图标主题包';
}

interface Assoc {
  file?: string; folder?: string; folderExpanded?: string; rootFolder?: string; rootFolderExpanded?: string;
  ext?: Record<string, string>; files?: Record<string, string>; lang?: Record<string, string>;
  fn?: Record<string, string>; fno?: Record<string, string>;
  rootFn?: Record<string, string>; rootFno?: Record<string, string>;
}

export interface Pack {
  id: string;
  label: string;
  icons: Record<string, IconDef>;
  map: Assoc;
  light?: { icons?: Record<string, IconDef>; map?: Assoc };
}

const packCache = new Map<string, Pack>();
const loading = new Map<string, Promise<Pack | null>>();
let currentPackId: string = 'material';
const listeners = new Set<() => void>();

const isPackId = (id: string): id is PackId => (ICON_PACK_IDS as readonly string[]).includes(id);
export const isCustomPackId = (id: string): boolean => id.startsWith('custom:');
export const isIconThemeId = (id: string): boolean => id === 'none' || isPackId(id) || isCustomPackId(id);

async function loadPack(id: string): Promise<Pack | null> {
  if (packCache.has(id)) return packCache.get(id)!;
  if (loading.has(id)) return loading.get(id)!;
  const p = (async () => {
    try {
      if (isPackId(id)) {
        const mod = await import(`./packs/${id}.json`);
        const pack = (mod.default ?? mod) as Pack;
        packCache.set(id, pack);
        return pack;
      }
      if (isCustomPackId(id)) {
        const stored = await api.iconPackGet(id.slice(7));
        const base = stored.pack as Pack;
        if (!base || !base.icons || !base.map) return null;
        const pack: Pack = { ...base, id, label: stored.name || base.label || '导入的图标主题' };
        packCache.set(id, pack);
        return pack;
      }
      return null;
    } catch {
      return null;
    }
  })();
  loading.set(id, p);
  const res = await p;
  loading.delete(id);
  listeners.forEach((fn) => fn());
  return res;
}

export async function setIconTheme(id: string): Promise<void> {
  if (id === 'none') {
    currentPackId = 'none';
    listeners.forEach((fn) => fn());
    return;
  }
  const next = isIconThemeId(id) ? id : 'material';
  currentPackId = next;
  const pack = await loadPack(next);
  if (!pack && next !== 'material' && next !== 'none') {
    currentPackId = 'material';
    await loadPack('material');
  }
  listeners.forEach((fn) => fn());
}

export function getIconTheme(): string {
  return currentPackId;
}

export function preloadIconTheme(id: string): void {
  if (isPackId(id)) void loadPack(id);
}

export function clearIconPackCache(id: string): void {
  packCache.delete(id);
  loading.delete(id);
  listeners.forEach((fn) => fn());
}

/** Subscribe to icon-pack changes; triggers a re-render. */
export function useIconTick(): number {
  const [tick, setTick] = useState(0);
  useEffect(() => {
    const fn = () => setTick((t) => t + 1);
    listeners.add(fn);
    // if current pack not loaded yet (e.g. first paint before preload), load and notify
    if (currentPackId !== 'none' && !packCache.has(currentPackId)) {
      void loadPack(currentPackId).then(() => fn());
    }
    return () => { listeners.delete(fn); };
  }, []);
  return tick;
}

/** Light variant of the associations (diff against base), or base itself when none/not light. */
function effectiveMap(pack: Pack): Assoc {
  if (!pack.light?.map) return pack.map;
  if (document.documentElement.getAttribute('data-theme-type') !== 'light') return pack.map;
  const out: Assoc = { ...pack.map };
  for (const [k, v] of Object.entries(pack.light.map)) {
    if (typeof v === 'string') (out as any)[k] = v;
    else (out as any)[k] = { ...((pack.map as any)[k] || {}), ...v };
  }
  return out;
}

function iconOf(pack: Pack, id: string | undefined, light: boolean): IconDef | undefined {
  if (!id) return undefined;
  if (light && pack.light?.icons && pack.light.icons[id]) return pack.light.icons[id];
  return pack.icons[id];
}

function parentDirOf(path: string): string {
  if (!path) return '';
  const p = path.replace(/\\/g, '/').replace(/\/+$/, '');
  const i = p.lastIndexOf('/');
  if (i <= 0) return '';
  const rest = p.slice(0, i);
  return rest.slice(rest.lastIndexOf('/') + 1).toLowerCase();
}

/** Resolve a file icon id following VS Code's getIconClasses specificity rules. */
export function fileIconId(name: string, pack: Pack | null, path = '', internalLang?: string): string {
  if (!pack) return '';
  const map = effectiveMap(pack);
  const lowerName = name.toLowerCase();
  const parent = parentDirOf(path || name);

  // 1. Exact file name. A `parent/leaf` key outranks a plain leaf key (extra dir class).
  let id = (parent && map.files?.[`${parent}/${lowerName}`]) || map.files?.[lowerName] || '';
  // 2. Extension combinations: a.schema.json -> schema.json, json (keys with `/` first).
  if (!id && map.ext && lowerName.length <= 255) {
    const segs = lowerName.split('.');
    for (let i = 1; i < segs.length && !id; i++) {
      const k = segs.slice(i).join('.');
      if (!k) continue;
      id = (parent && map.ext[`${parent}/${k}`]) || map.ext[k] || '';
    }
  }
  // 3. Detected language id (lower specificity than any extension rule).
  if (!id && map.lang) {
    const cands = vsLangCandidates(lowerName, internalLang);
    for (const c of cands) { if (map.lang[c]) { id = map.lang[c]; break; } }
  }
  return id || map.file || '';
}

/** Resolve a folder icon id; `parent/child` keys outrank plain name keys. */
export function folderIconId(name: string, open: boolean, pack: Pack | null, path = '', root = false): string {
  if (!pack) return '';
  const map = effectiveMap(pack);
  const lower = name.toLowerCase();
  const parent = parentDirOf(path || name);
  const lookup = (table: Record<string, string> | undefined, withParent = true): string => {
    if (!table) return '';
    if (withParent && parent && table[`${parent}/${lower}`]) return table[`${parent}/${lower}`];
    return table[lower] || '';
  };
  if (root) {
    const rid = (open ? lookup(map.rootFno, false) : '') || lookup(map.rootFn, false);
    if (rid) return rid;
    return (open ? (map.rootFolderExpanded || map.folderExpanded || map.rootFolder || map.folder) : (map.rootFolder || map.folder)) || '';
  }
  const id = open ? lookup(map.fno) : '';
  if (id) return id;
  const fid = lookup(map.fn);
  if (fid) return fid;
  return (open ? (map.folderExpanded || map.folder) : map.folder) || '';
}

export function FileIcon({ name, path = '', size = 15, open = false, kind = 'file', langId, root = false }: {
  name: string; path?: string; size?: number; open?: boolean; kind?: 'file' | 'dir'; langId?: string; root?: boolean;
}) {
  useIconTick();
  const pack = currentPackId === 'none' ? null : packCache.get(currentPackId) || null;
  if (!pack) {
    // fallback glyph while pack loads
    return (
      <span class="fi ficon" style={{ width: size, height: size }}>
        <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          {kind === 'dir'
            ? <path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7z" />
            : <path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8l-5-5zM14 3v5h5" />}
        </svg>
      </span>
    );
  }
  const isLight = document.documentElement.getAttribute('data-theme-type') === 'light';
  const id = kind === 'dir' ? folderIconId(name, open, pack, path, root) : fileIconId(name, pack, path, langId);
  const def = iconOf(pack, id, isLight);
  if (!def) {
    return <span class="fi" style={{ width: size, height: size }} />;
  }
  const [body, vb] = def;
  return (
    <span class={`fi ficon${kind === 'dir' ? ' dir' : ''}`} data-icon-id={id} style={{ width: size, height: size }}>
      <svg viewBox={vb} width={size} height={size} aria-hidden="true" dangerouslySetInnerHTML={{ __html: body }} />
    </span>
  );
}

function iconHtml(def: string | string[]): string {
  const parts = Array.isArray(def) ? def : [def];
  return parts.map((p) => {
    const s = p.trim();
    return s.startsWith('<') ? s : `<path d="${s}"/>`;
  }).join('');
}

export function Icon({ name, size = 16, cls = '' }: { name: string; size?: number; cls?: string }): ComponentChildren {
  const def = ICONS[name];
  if (!def) return null;
  return (
    <svg class={`ic ${cls}`} viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"
      dangerouslySetInnerHTML={{ __html: iconHtml(def) }} />
  );
}

export const ICONS: Record<string, string | string[]> = {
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
  expand: 'M7 10l5 5 5-5M7 4l5 5 5-5',
  list: 'M8 6h13M8 12h13M8 18h13M3.5 6h.01M3.5 12h.01M3.5 18h.01',
  outline: 'M4 6h16M8 12h12M12 18h8',
  code: 'M8 6l-6 6 6 6M16 6l6 6-6 6M14 4l-4 16',
  copy: '<rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>',
  cut: ['<circle cx="6" cy="6" r="3"/>', '<circle cx="6" cy="18" r="3"/>', 'M20 4L8.12 15.88M14.47 14.48L20 20M8.12 8.12L12 12'],
  paste: '<rect x="8" y="2" width="8" height="4" rx="1"/><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/>',
  rename: 'M4 20h4l10.5-10.5a2.1 2.1 0 0 0-3-3L5 17v3zM13.5 6.5l3 3',
  trash: 'M3 6h18M8 6V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2M6 6l1 14a1 1 0 0 0 1 1h8a1 1 0 0 0 1-1l1-14M10 11v6M14 11v6',
  star: 'M12 3l2.8 5.7 6.2.9-4.5 4.4 1.1 6.2L12 17.3 6.4 20.2 7.5 14 3 9.6l6.2-.9L12 3z',
  history: 'M3 12a9 9 0 1 0 3-6.7M3 4v5h5M12 7v5l3 2',
  external: 'M14 4h6v6M20 4l-8 8M10 6H6a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-4',
  swap: 'M7 4L3 8l4 4M3 8h14M17 20l4-4-4-4M21 16H7',
  print: 'M6 9V3h12v6M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2M6 14h12v7H6z',
  pin: 'M12 17v5M9 3h6l-1 6 3 3v2H7v-2l3-3-1-6z',
  play: 'M7 4l13 8-13 8z',
  stop: '<rect x="6" y="6" width="12" height="12" rx="1.5"/>',
  info: ['<circle cx="12" cy="12" r="9"/>', 'M12 11v6M12 7.5h.01'],
  warn: ['M12 3l10 18H2z', 'M12 9v5M12 17.5h.01'],
  error: ['<circle cx="12" cy="12" r="9"/>', 'M9 9l6 6M15 9l-6 6'],
  bell: 'M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4',
  splitRight: 'M3 4h18v16H3zM12 4v16',
  splitDown: 'M3 4h18v16H3zM3 12h16',
  wrap: 'M3 6h18M3 12h13a3 3 0 0 1 0 6h-4M14 15l-2 3 2 3M3 18h4',
  find: ['M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14z', 'M21 21l-4.3-4.3'],
  replace: 'M4 7h11M11 3l4 4-4 4M20 17H9M13 21l-4-4 4-4',
  fold: 'M7 4l5 5 5-5M7 20l5-5 5 5M4 12h16',
  unfold: 'M7 9l5-5 5 5M7 15l5 5 5-5',
  comment: 'M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z',
  image: '<rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><path d="M21 15l-5-5L5 21"/>',
  zoomIn: ['<circle cx="11" cy="11" r="7"/>', 'M21 21l-4.3-4.3M8 11h6M11 8v6'],
  zoomOut: ['<circle cx="11" cy="11" r="7"/>', 'M21 21l-4.3-4.3M8 11h6'],
  rotate: 'M21 12a9 9 0 1 1-2.6-6.4M21 3v6h-6',
  fit: 'M8 3H5a2 2 0 0 0-2 2v3M21 8V5a2 2 0 0 0-2-2h-3M16 21h3a2 2 0 0 0 2-2v-3M3 16v3a2 2 0 0 0 2 2h3',
  next: 'M9 6l6 6-6 6',
  prev: 'M15 6l-6 6 6 6',
  arrowLeft: 'M19 12H5M12 5l-7 7 7 7',
  arrowUp: 'M12 19V5M5 12l7-7 7 7',
  arrowDown: 'M12 5v14M19 12l-7 7-7-7',
  outer: 'M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7',
  home: 'M3 11l9-8 9 8M5 10v10h14V10',
  diff: 'M12 3v18M5 8h4M5 16h4M15 12h4',
  grid: ['<rect x="3" y="3" width="7" height="7" rx="1.5"/>', '<rect x="14" y="3" width="7" height="7" rx="1.5"/>', '<rect x="3" y="14" width="7" height="7" rx="1.5"/>', '<rect x="14" y="14" width="7" height="7" rx="1.5"/>'],
};
