import { api } from './api';
import type { IconPackStoredMeta } from './types';

/** Minimal ZIP reader (STORE / DEFLATE) using the browser's DecompressionStream. */
interface ZipEntry { name: string; method: number; compSize: number; uncompSize: number; localOffset: number; }

function u16(dv: DataView, o: number): number { return dv.getUint16(o, true); }
function u32(dv: DataView, o: number): number { return dv.getUint32(o, true); }

async function inflateRaw(bytes: Uint8Array): Promise<Uint8Array> {
  const ds = new (window as any).DecompressionStream('deflate-raw');
  const stream = new Blob([bytes as unknown as BlobPart]).stream().pipeThrough(ds);
  const ab = await new Response(stream).arrayBuffer();
  return new Uint8Array(ab);
}

async function readZipEntries(buf: ArrayBuffer): Promise<Map<string, Uint8Array>> {
  const dv = new DataView(buf);
  const len = buf.byteLength;
  let eocd = -1;
  for (let i = len - 22; i >= Math.max(0, len - 65557); i--) {
    if (u32(dv, i) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw new Error('不是有效的 ZIP / VSIX 文件');
  const count = u16(dv, eocd + 10);
  let pos = u32(dv, eocd + 16);
  const entries: ZipEntry[] = [];
  for (let i = 0; i < count; i++) {
    if (pos + 46 > len || u32(dv, pos) !== 0x02014b50) throw new Error('ZIP 中央目录损坏');
    const method = u16(dv, pos + 10);
    const compSize = u32(dv, pos + 20);
    const uncompSize = u32(dv, pos + 24);
    const nameLen = u16(dv, pos + 28);
    const extraLen = u16(dv, pos + 30);
    const commentLen = u16(dv, pos + 32);
    const localOffset = u32(dv, pos + 42);
    const name = new TextDecoder('utf-8').decode(new Uint8Array(buf, pos + 46, nameLen));
    if (compSize === 0xFFFFFFFF || localOffset === 0xFFFFFFFF) throw new Error('不支持 ZIP64 压缩包');
    entries.push({ name: name.replace(/\\/g, '/'), method, compSize, uncompSize, localOffset });
    pos += 46 + nameLen + extraLen + commentLen;
  }
  const out = new Map<string, Uint8Array>();
  let failed = 0;
  for (const e of entries) {
    if (e.name.endsWith('/')) continue;
    try {
      const lo = e.localOffset;
      if (lo + 30 > len || u32(dv, lo) !== 0x04034b50) { failed++; continue; }
      const nl = u16(dv, lo + 26);
      const el = u16(dv, lo + 28);
      const start = lo + 30 + nl + el;
      const comp = new Uint8Array(buf, start, e.compSize);
      let data: Uint8Array;
      if (e.method === 0) data = comp;
      else if (e.method === 8) data = await inflateRaw(comp);
      else { failed++; continue; }
      out.set(e.name, data);
    } catch { failed++; }
  }
  if (!out.size) throw new Error(failed ? '无法解压压缩包内容' : '压缩包为空');
  return out;
}

function normZipPath(p: string): string {
  const parts = p.replace(/\\/g, '/').replace(/^\/+/, '').split('/');
  const out: string[] = [];
  for (const part of parts) {
    if (!part || part === '.') continue;
    if (part === '..') { out.pop(); continue; }
    out.push(part);
  }
  return out.join('/');
}

function dirOfZip(p: string): string {
  const i = p.lastIndexOf('/');
  return i >= 0 ? p.slice(0, i) : '';
}

function joinZip(base: string, rel: string): string {
  if (rel.startsWith('/')) return normZipPath(rel);
  return normZipPath(base ? base + '/' + rel : rel);
}

/* ---------------- SVG / PNG processing (ported from build-icons.mjs) ---------------- */

const PRESENTATION = new Set([
  'fill', 'fill-opacity', 'fill-rule', 'clip-rule', 'stroke', 'stroke-width', 'stroke-linecap',
  'stroke-linejoin', 'stroke-miterlimit', 'stroke-opacity', 'stroke-dasharray', 'opacity', 'color',
]);

function parseAttrs(str: string): Record<string, string> {
  const attrs: Record<string, string> = {};
  str.replace(/([a-zA-Z_:][\w:.-]*)\s*=\s*(?:"([^"]*)"|'([^']*)')/g, (_m, k: string, dq: string, sq: string) => {
    attrs[k] = dq ?? sq;
    return '';
  });
  return attrs;
}

function escAttr(v: string): string { return String(v).replace(/"/g, "'").replace(/</g, '&lt;'); }

function normViewBox(str: string | undefined): string {
  if (!str) return '';
  const n = str.trim().split(/[\s,]+/).map(Number);
  if (n.length === 4 && n.every(Number.isFinite) && n[2] > 0 && n[3] > 0) return n.join(' ');
  return '';
}

function dim(v: string | undefined): number {
  if (!v) return 0;
  const m = /^\s*(-?[\d.]+)\s*(mm|cm|pt|pc|in|px|em|%)?/i.exec(v);
  if (!m) return 0;
  let n = parseFloat(m[1]);
  const u = (m[2] || '').toLowerCase();
  if (u === 'mm') n *= 96 / 25.4;
  else if (u === 'cm') n *= 96 / 2.54;
  else if (u === 'pt') n *= 96 / 72;
  else if (u === 'pc') n *= 16;
  else if (u === 'in') n *= 96;
  else if (u === 'em') n *= 16;
  return Number.isFinite(n) ? Math.round(n * 1000) / 1000 : 0;
}

function extractStyleRules(html: string): { rules: Map<string, string[]>; without: string } {
  const rules = new Map<string, string[]>();
  const without = html.replace(/<style\b[^>]*>([\s\S]*?)<\/style>/gi, (_m, css: string) => {
    css = css.replace(/\/\*[\s\S]*?\*\//g, '');
    for (const m of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
      const decl = m[2].trim();
      if (!decl) continue;
      for (const sel of m[1].split(',')) {
        const t = sel.trim();
        if (/^\.[A-Za-z0-9_-]+$/.test(t)) {
          const name = t.slice(1);
          if (!rules.has(name)) rules.set(name, []);
          rules.get(name)!.push(decl);
        }
      }
    }
    return '';
  });
  return { rules, without };
}

const classDecls = (rules: Map<string, string[]>, cls: string | undefined): string[] =>
  (cls || '').trim().split(/\s+/).filter(Boolean).flatMap((c) => rules.get(c) || []);

function applyInlineClasses(html: string, rules: Map<string, string[]>): string {
  if (!rules.size) return html;
  return html.replace(/<([a-zA-Z][\w:.-]*)((?:\s[^<>]*?)?)(\/?)>/g, (full, tag: string, attrs: string, selfclose: string) => {
    const cm = attrs.match(/\sclass\s*=\s*("([^"]*)"|'([^']*)')/);
    if (!cm) return full;
    const decls = classDecls(rules, cm[2] ?? cm[3]);
    let rest = attrs.replace(cm[0], '');
    if (decls.length) {
      const sm = rest.match(/\sstyle\s*=\s*("([^"]*)"|'([^']*)')/);
      const existing = sm ? (sm[2] ?? sm[3]).trim() : '';
      const merged = [...decls, existing].filter(Boolean).join(';');
      rest = sm ? rest.replace(sm[0], ` style="${escAttr(merged)}"`) : `${rest} style="${escAttr(merged)}"`;
    }
    return `<${tag}${rest}${selfclose}>`;
  });
}

function prefixIds(html: string, prefix: string): string {
  if (!/\sid\s*=/.test(html)) return html;
  return html
    .replace(/(\sid\s*=\s*)(["'])([^"']+)\2/g, (_m, a: string, q: string, id: string) => `${a}${q}${prefix}${id}${q}`)
    .replace(/url\(\s*(['"]?)#([^)'"]+)\1\s*\)/g, (_m, q: string, id: string) => `url(${q}#${prefix}${id}${q})`)
    .replace(/(\s(?:xlink:)?href\s*=\s*)(["'])#([^"']*)\2/g, (_m, a: string, q: string, id: string) => `${a}${q}#${prefix}${id}${q}`)
    .replace(/(\saria-labelledby\s*=\s*)(["'])([^"']*)\2/g, (_m, a: string, q: string, v: string) => `${a}${q}${v.split(/\s+/).map((x) => prefix + x).join(' ')}${q}`);
}

function processSvg(src: string, prefix: string): [string, string] | null {
  let s = src.replace(/^\uFEFF/, '');
  s = s.replace(/<\?xml[\s\S]*?\?>/gi, '').replace(/<!DOCTYPE[^>]*>/gi, '').replace(/<!--[\s\S]*?-->/g, '');
  const m = s.match(/<svg\b([^>]*)>/i);
  if (!m) return null;
  const rootAttrs = parseAttrs(m[1]);
  const start = (m.index || 0) + m[0].length;
  const end = s.lastIndexOf('</svg>');
  let inner = end > start ? s.slice(start, end) : s.slice(start);

  let vb = normViewBox(rootAttrs.viewBox);
  if (!vb) {
    const w = dim(rootAttrs.width);
    const h = dim(rootAttrs.height);
    vb = w > 0 && h > 0 ? `0 0 ${w} ${h}` : '0 0 24 24';
  }

  inner = inner
    .replace(/<script\b[^>]*\/>/gi, '')
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '')
    .replace(/<metadata\b[^>]*>[\s\S]*?<\/metadata>/gi, '')
    .replace(/<title\b[^>]*>[\s\S]*?<\/title>/gi, '')
    .replace(/<desc\b[^>]*>[\s\S]*?<\/desc>/gi, '')
    .replace(/<sodipodi:namedview\b[^>]*\/>/gi, '')
    .replace(/<sodipodi:namedview\b[^>]*>[\s\S]*?<\/sodipodi:namedview>/gi, '');

  inner = inner.replace(/((?:xlink:)?href\s*=\s*"data:[^"]*)"/g, (_m, head: string) => `${head.replace(/\s+/g, '')}"`);

  const { rules, without } = extractStyleRules(inner);
  inner = applyInlineClasses(without, rules);
  inner = prefixIds(inner, prefix);

  inner = inner
    .replace(/\s(?:xmlns(?::[\w-]+)?|xml:space|enable-background|data-name|inkscape:[\w-]+|sodipodi:[\w-]+|aria-[\w-]+)\s*=\s*("[^"]*"|'[^']*')/gi, '')
    .replace(/\sclass\s*=\s*("[^"]*"|'[^']*')/gi, '')
    .replace(/\sxlink:href\s*=/gi, ' href=')
    .replace(/\s+/g, ' ')
    .replace(/>\s+</g, '><')
    .trim();

  const wrapAttrs: string[] = [];
  const rootStyle: string[] = [];
  for (const [k, v] of Object.entries(rootAttrs)) {
    if (PRESENTATION.has(k.toLowerCase())) wrapAttrs.push(`${k}="${escAttr(v)}"`);
  }
  if (rootAttrs.class && rules.size) rootStyle.push(...classDecls(rules, rootAttrs.class));
  if (rootAttrs.style) {
    rootStyle.push(...rootAttrs.style.split(';').map((x) => x.trim()).filter((d) => d && !/^(enable-background|isolation)\s*:/i.test(d)));
  }
  if (rootStyle.length) wrapAttrs.push(`style="${escAttr(rootStyle.join(';'))}"`);
  if (wrapAttrs.length) inner = `<g ${wrapAttrs.join(' ')}>${inner}</g>`;
  return [inner, vb];
}

function bytesToBase64(bytes: Uint8Array): string {
  let bin = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) bin += String.fromCharCode(...bytes.subarray(i, i + chunk));
  return btoa(bin);
}

function pngSize(bytes: Uint8Array): [number, number] {
  if (bytes.length >= 24 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) {
    const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    return [dv.getUint32(16, false), dv.getUint32(20, false)];
  }
  return [24, 24];
}

function processIconBytes(filePath: string, bytes: Uint8Array, prefix: string): [string, string] | null {
  if (/\.png$/i.test(filePath)) {
    const [w, h] = pngSize(bytes);
    return [`<image width="${w}" height="${h}" href="data:image/png;base64,${bytesToBase64(bytes)}"/>`, `0 0 ${w} ${h}`];
  }
  if (/\.svg$/i.test(filePath)) return processSvg(new TextDecoder('utf-8').decode(bytes), prefix);
  return null;
}

/* ---------------- VS Code icon theme -> pack ---------------- */

interface Pack {
  id: string;
  label: string;
  icons: Record<string, [string, string]>;
  map: Record<string, any>;
  light?: { icons?: Record<string, [string, string]>; map?: Record<string, any> };
}

const normKey = (k: string) => k.toLowerCase().replace(/\s+/g, '/');

function usableKey(key: string): boolean {
  if (key.includes('*')) return false;
  if (key.includes('/')) {
    const parent = key.slice(0, key.lastIndexOf('/'));
    if (!parent || parent.includes('/')) return false;
  }
  return true;
}

function loadAssoc(assoc: any, resolve: (id: any) => string | null): Record<string, any> {
  const out: Record<string, any> = {};
  const putMap = (srcKey: string, outKey: string, lower = true) => {
    const src = assoc?.[srcKey];
    if (!src || typeof src !== 'object') return;
    const dst: Record<string, string> = {};
    for (const [rawKey, rawVal] of Object.entries(src)) {
      if (!usableKey(rawKey)) continue;
      const key = lower ? normKey(rawKey) : rawKey.replace(/\s+/g, '/');
      const id = resolve(rawVal);
      if (id) dst[key] = id;
    }
    if (Object.keys(dst).length) out[outKey] = dst;
  };
  for (const f of ['file', 'folder', 'folderExpanded', 'rootFolder', 'rootFolderExpanded']) {
    if (assoc?.[f]) {
      const id = resolve(assoc[f]);
      if (id) out[f] = id;
    }
  }
  putMap('fileExtensions', 'ext');
  putMap('fileNames', 'files');
  putMap('languageIds', 'lang', false);
  putMap('folderNames', 'fn');
  putMap('folderNamesExpanded', 'fno');
  putMap('rootFolderNames', 'rootFn');
  putMap('rootFolderNamesExpanded', 'rootFno');
  if (out.lang && !out.lang.jsonc && out.lang.json) out.lang.jsonc = out.lang.json;
  return out;
}

function diffMaps(base: Record<string, any>, light: Record<string, any>): Record<string, any> {
  const out: Record<string, any> = {};
  for (const [k, v] of Object.entries(light)) {
    if (typeof v === 'string') {
      if (base[k] !== v) out[k] = v;
    } else if (v && typeof v === 'object') {
      const d: Record<string, string> = {};
      for (const [key, id] of Object.entries(v)) if ((base[k] || {})[key] !== id) d[key] = id as string;
      if (Object.keys(d).length) out[k] = d;
    }
  }
  return out;
}

function collectUsed(assoc: Record<string, any>, into: Set<string>) {
  for (const v of Object.values(assoc)) {
    if (typeof v === 'string') into.add(v);
    else if (v && typeof v === 'object') for (const id of Object.values(v)) into.add(id as string);
  }
}

function pickPreview(map: Record<string, any>, icons: Record<string, [string, string]>, lightOut: Record<string, [string, string]>): [string, string][] {
  const lookups = [
    (m: any) => m.ext?.json || m.lang?.json,
    (m: any) => m.ext?.py || m.lang?.python,
    (m: any) => m.ext?.md || m.lang?.markdown,
    (m: any) => m.ext?.ts || m.lang?.typescript,
    (m: any) => m.fn?.src || m.folder,
  ];
  const out: [string, string][] = [];
  const used = new Set<string>();
  for (const find of lookups) {
    const id = find(map);
    if (!id || used.has(id)) continue;
    const def = lightOut[id] || icons[id];
    if (!def) continue;
    used.add(id);
    out.push(def);
    if (out.length >= 4) break;
  }
  return out;
}

let iconSeq = 0;

export interface ParsedIconPack {
  pack: Pack;
  label: string;
  previews: [string, string][];
  iconCount: number;
}

export async function parseIconPackArchive(fileName: string, buf: ArrayBuffer): Promise<ParsedIconPack> {
  const files = await readZipEntries(buf);
  const lowerMap = new Map<string, string>();
  for (const k of files.keys()) lowerMap.set(k.toLowerCase(), k);
  const lookup = (p: string): Uint8Array | undefined => {
    const n = normZipPath(p);
    return files.get(n) || files.get(lowerMap.get(n.toLowerCase()) || '');
  };
  const lookupLower = (p: string) => lookup(p);

  let pkg: any = null;
  let pkgPath = '';
  for (const candidate of ['extension/package.json', 'package.json']) {
    const bytes = lookup(candidate);
    if (bytes) {
      try { pkg = JSON.parse(new TextDecoder('utf-8').decode(bytes)); pkgPath = candidate; break; } catch { /* ignore */ }
    }
  }
  if (!pkg) {
    // fallback: first package.json anywhere
    for (const k of files.keys()) {
      if (k.toLowerCase().endsWith('/package.json')) {
        try { pkg = JSON.parse(new TextDecoder('utf-8').decode(files.get(k)!)); pkgPath = k; break; } catch { /* ignore */ }
      }
    }
  }

  let themePath = '';
  let label = '';
  let themeDoc: any = null;
  const iconThemes: any[] = Array.isArray(pkg?.contributes?.iconThemes) ? pkg.contributes.iconThemes : [];
  if (iconThemes.length) {
    const chosen = iconThemes.find((t) => typeof t?.path === 'string') || iconThemes[0];
    if (chosen && typeof chosen.path === 'string') {
      themePath = joinZip(dirOfZip(pkgPath), chosen.path);
      label = chosen.label || pkg.displayName || pkg.name || '';
      const tb = lookupLower(themePath);
      if (tb) {
        try { themeDoc = JSON.parse(new TextDecoder('utf-8').decode(tb)); } catch { /* ignore */ }
      }
    }
  }
  if (!themeDoc) {
    // fallback: find an icon theme JSON in the archive
    for (const k of files.keys()) {
      const kl = k.toLowerCase();
      if (/\.json$/.test(kl) && (kl.includes('icon-theme') || kl.includes('icons'))) {
        try {
          const j = JSON.parse(new TextDecoder('utf-8').decode(files.get(k)!));
          if (j && j.iconDefinitions && (j.fileExtensions || j.fileNames || j.folderNames || j.file)) {
            themeDoc = j; themePath = k; label = j.name || label; break;
          }
        } catch { /* ignore */ }
      }
    }
  }
  if (!themeDoc || !themeDoc.iconDefinitions) {
    throw new Error('压缩包中没有找到 VS Code 图标主题（缺少 contributes.iconThemes 或 iconDefinitions）');
  }
  const themeDir = dirOfZip(themePath);
  label = String(label || themeDoc.name || pkg?.displayName || fileName.replace(/\.(vsix|zip)$/i, '') || '导入的图标主题').trim();

  const baseFiles = new Map<string, Uint8Array>();
  const basePaths = new Map<string, string>();
  const resolveBase = (defId: any): string | null => {
    if (!defId || typeof defId !== 'string') return null;
    const d = themeDoc.iconDefinitions[defId];
    if (!d || !d.iconPath) return null;
    const p = joinZip(themeDir, String(d.iconPath));
    const bytes = lookupLower(p);
    if (!bytes) return null;
    baseFiles.set(defId, bytes);
    basePaths.set(defId, p);
    return defId;
  };
  const map = loadAssoc(themeDoc, resolveBase);

  let light: { icons?: Record<string, [string, string]>; map?: Record<string, any> } | undefined;
  const lightFiles = new Map<string, { bytes: Uint8Array; path: string }>();
  let lightMapRaw: Record<string, any> | null = null;
  if (themeDoc.light && typeof themeDoc.light === 'object') {
    const resolveLight = (defId: any): string | null => {
      if (!defId || typeof defId !== 'string') return null;
      const d = themeDoc.iconDefinitions[defId];
      if (!d || !d.iconPath) return null;
      const p = joinZip(themeDir, String(d.iconPath));
      const bytes = lookupLower(p);
      if (!bytes) return null;
      if (!baseFiles.has(defId)) lightFiles.set(defId, { bytes, path: p });
      return defId;
    };
    const lmap = loadAssoc(themeDoc.light, resolveLight);
    lightMapRaw = lmap;
  }

  const icons: Record<string, [string, string]> = {};
  for (const [defId, bytes] of baseFiles) {
    const res = processIconBytes(basePaths.get(defId) || '', bytes, `u${iconSeq++}-`);
    if (res) icons[defId] = res;
  }
  const lightOut: Record<string, [string, string]> = {};
  for (const [defId, f] of lightFiles) {
    const res = processIconBytes(f.path, f.bytes, `ul${iconSeq++}-`);
    if (res) lightOut[defId] = res;
  }
  const ok = (id: string) => !!icons[id] || !!lightOut[id];
  const validate = (a: Record<string, any>): Record<string, any> => {
    const res: Record<string, any> = {};
    for (const [k, v] of Object.entries(a)) {
      if (typeof v === 'string') { if (ok(v)) res[k] = v; }
      else if (v && typeof v === 'object') {
        const d: Record<string, string> = {};
        for (const [key, id] of Object.entries(v)) if (ok(id as string)) d[key] = id as string;
        if (Object.keys(d).length) res[k] = d;
      }
    }
    return res;
  };
  const cleanMap = validate(map);
  const pack: Pack = { id: '', label, icons, map: cleanMap };
  if (lightMapRaw) {
    const diff = diffMaps(map, lightMapRaw);
    light = {};
    if (Object.keys(diff).length) {
      const cm = validate(diff);
      if (Object.keys(cm).length) light.map = cm;
    }
    const used = new Set<string>();
    collectUsed(cleanMap, used);
    if (light.map) collectUsed(light.map, used);
    const li: Record<string, [string, string]> = {};
    for (const [k, v] of Object.entries(lightOut)) if (used.has(k)) li[k] = v;
    if (Object.keys(li).length) light.icons = li;
    if (Object.keys(light).length) pack.light = light;
  }
  const iconCount = new Set([...Object.keys(icons), ...Object.keys(lightOut)]).size;
  if (!iconCount) throw new Error('图标主题包中没有任何可用的 SVG / PNG 图标');
  return { pack, label, previews: pickPreview(cleanMap, icons, lightOut), iconCount };
}

export async function installIconPackFile(file: File): Promise<{ meta: IconPackStoredMeta; themeId: string }> {
  const buf = await file.arrayBuffer();
  const parsed = await parseIconPackArchive(file.name, buf);
  const storeId = 'p' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  const themeId = `custom:${storeId}`;
  parsed.pack.id = themeId;
  await api.iconPackPut(storeId, { name: parsed.label, pack: parsed.pack });
  return {
    themeId,
    meta: { id: themeId, name: parsed.label, icons: parsed.iconCount, createdAt: Date.now(), size: buf.byteLength, previews: parsed.previews },
  };
}
