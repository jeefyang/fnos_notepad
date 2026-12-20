// Builds src/icons/packs/*.json from the official VS Code icon theme packages
// vendored under assets/icons-vendor (all MIT, see docs/THIRD_PARTY_NOTICES.md).
//
// Sources:
//   material   PKief.material-icon-theme 5.41.0  dist/material-icons.json  (+ embedded light)
//   vscode     vscode-icons-team.vscode-icons 13.0.0 dist/src/vsicons-icon-theme.json (+ embedded light)
//   catppuccin Catppuccin.catppuccin-vsc-icons 1.26.0 dist/mocha/theme.json + dist/latte/theme.json
//   great      emmanuelbeziat.vscode-great-icons 2.1.125 icons.json
//   symbols    miguelsolorio.symbols 0.0.26 src/symbol-icon-theme.modified.json
//
// Output pack:
//   { id, label, icons: { [defId]: [svgInner, viewBox] }, map: Assoc, light?: { icons?: {...}, map?: Assoc } }
// Assoc keys: file, folder, folderExpanded, rootFolder, rootFolderExpanded,
//             ext, files, lang, fn, fno, rootFn, rootFno
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const dir = import.meta.dirname;
const repo = path.resolve(dir, '..', '..');
const assetsDir = path.join(repo, 'assets');
const vendor = path.join(assetsDir, 'icons-vendor');
const outDir = path.join(dir, '..', 'src', 'icons', 'packs');
const readJson = (f) => JSON.parse(fs.readFileSync(f, 'utf8'));

// 仓库里每个图标库的原始素材各打成一个压缩包 assets/icons-vendor/<id>.tar.gz，
// 解压目录 assets/icons-vendor/<id>/ 已 gitignore；生成图标包时按需解压缺失的库。
function ensureVendor(id) {
  const packDir = path.join(vendor, id);
  if (fs.existsSync(packDir)) return;
  const archive = path.join('assets', 'icons-vendor', `${id}.tar.gz`);
  if (!fs.existsSync(path.join(repo, archive))) {
    console.error(`找不到 ${path.relative(repo, packDir)}，也没有 ${archive}`);
    process.exit(1);
  }
  fs.mkdirSync(vendor, { recursive: true });
  console.log(`解压 ${archive} → assets/icons-vendor/${id} …`);
  // 用相对路径 + cwd，避免 Windows 上 GNU tar 把 `D:` 盘符当成远程主机
  const res = spawnSync('tar', ['-xzf', archive, '-C', path.join('assets', 'icons-vendor')], { cwd: repo, stdio: 'inherit' });
  if (res.error || res.status !== 0) {
    console.error(`解压失败：${res.error ? res.error.message : `tar 退出码 ${res.status}`}`);
    process.exit(1);
  }
}

const warnings = [];

/* ---------------- SVG / PNG processing ---------------- */

const PRESENTATION = new Set([
  'fill', 'fill-opacity', 'fill-rule', 'clip-rule', 'stroke', 'stroke-width', 'stroke-linecap',
  'stroke-linejoin', 'stroke-miterlimit', 'stroke-opacity', 'stroke-dasharray', 'opacity', 'color',
]);

function parseAttrs(str) {
  const attrs = {};
  str.replace(/([a-zA-Z_:][\w:.-]*)\s*=\s*(?:"([^"]*)"|'([^']*)')/g, (_, k, dq, sq) => {
    attrs[k] = dq ?? sq;
    return '';
  });
  return attrs;
}

const escAttr = (v) => String(v).replace(/"/g, "'").replace(/</g, '&lt;');

function normViewBox(str) {
  if (!str) return '';
  const n = str.trim().split(/[\s,]+/).map(Number);
  if (n.length === 4 && n.every(Number.isFinite) && n[2] > 0 && n[3] > 0) return n.join(' ');
  return '';
}

function dim(v) {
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

function extractStyleRules(html) {
  const rules = new Map();
  const without = html.replace(/<style\b[^>]*>([\s\S]*?)<\/style>/gi, (_, css) => {
    css = css.replace(/\/\*[\s\S]*?\*\//g, '');
    for (const m of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
      const decl = m[2].trim();
      if (!decl) continue;
      for (const sel of m[1].split(',')) {
        const t = sel.trim();
        if (/^\.[A-Za-z0-9_-]+$/.test(t)) {
          const name = t.slice(1);
          if (!rules.has(name)) rules.set(name, []);
          rules.get(name).push(decl);
        } else if (t) {
          warnings.push(`unhandled style selector: ${t}`);
        }
      }
    }
    return '';
  });
  return { rules, without };
}

const classDecls = (rules, cls) => (cls || '').trim().split(/\s+/).filter(Boolean).flatMap((c) => rules.get(c) || []);

function applyInlineClasses(html, rules) {
  if (!rules.size) return html;
  return html.replace(/<([a-zA-Z][\w:.-]*)((?:\s[^<>]*?)?)(\/?)>/g, (full, tag, attrs, selfclose) => {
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

function prefixIds(html, prefix) {
  if (!/\sid\s*=/.test(html)) return html;
  return html
    .replace(/(\sid\s*=\s*)(["'])([^"']+)\2/g, (_, a, q, id) => `${a}${q}${prefix}${id}${q}`)
    .replace(/url\(\s*(['"]?)#([^)'"]+)\1\s*\)/g, (_, q, id) => `url(${q}#${prefix}${id}${q})`)
    .replace(/(\s(?:xlink:)?href\s*=\s*)(["'])#([^"']*)\2/g, (_, a, q, id) => `${a}${q}#${prefix}${id}${q}`)
    .replace(/(\saria-labelledby\s*=\s*)(["'])([^"']*)\2/g, (_, a, q, v) => `${a}${q}${v.split(/\s+/).map((x) => prefix + x).join(' ')}${q}`);
}

function processSvg(src, prefix) {
  let s = src.replace(/^\uFEFF/, '');
  s = s
    .replace(/<\?xml[\s\S]*?\?>/gi, '')
    .replace(/<!DOCTYPE[^>]*>/gi, '')
    .replace(/<!--[\s\S]*?-->/g, '');
  const m = s.match(/<svg\b([^>]*)>/i);
  if (!m) return null;
  const rootAttrs = parseAttrs(m[1]);
  const start = m.index + m[0].length;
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

  // data: URLs must not contain whitespace (base64 is sometimes line-wrapped)
  inner = inner.replace(/((?:xlink:)?href\s*=\s*"data:[^"]*)"/g, (_, head) => `${head.replace(/\s+/g, '')}"`);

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

  // Root presentation attributes inherit into children; re-attach them on a wrapper <g>.
  const wrapAttrs = [];
  const rootStyle = [];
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

function pngSize(buf) {
  if (buf.length >= 24 && buf.toString('ascii', 1, 4) === 'PNG') return [buf.readUInt32BE(16), buf.readUInt32BE(20)];
  return [24, 24];
}

function processIconFile(file, prefix) {
  if (/\.png$/i.test(file)) {
    const buf = fs.readFileSync(file);
    const [w, h] = pngSize(buf);
    return [`<image width="${w}" height="${h}" href="data:image/png;base64,${buf.toString('base64')}"/>`, `0 0 ${w} ${h}`];
  }
  if (/\.svg$/i.test(file)) {
    const res = processSvg(fs.readFileSync(file, 'utf8'), prefix);
    if (res) return res;
  }
  warnings.push(`failed to process ${file}`);
  return null;
}

/* ---------------- Theme JSON -> pack ---------------- */

const normKey = (k) => k.toLowerCase().replace(/\s+/g, '/');

// VS Code turns these tables into CSS selectors: `handleParentFolder` keeps only the immediate
// parent folder name (deeper parents can never match a single dir class), and wildcard keys are
// unsupported. Drop anything that can never match.
function usableKey(key) {
  if (key.includes('*')) return false;
  if (key.includes('/')) {
    const parent = key.slice(0, key.lastIndexOf('/'));
    if (!parent || parent.includes('/')) return false;
  }
  return true;
}

function loadAssoc(assoc, resolve) {
  const out = {};
  const putMap = (srcKey, outKey, lower = true) => {
    const src = assoc[srcKey];
    if (!src) return;
    const dst = {};
    for (const [rawKey, rawVal] of Object.entries(src)) {
      if (!usableKey(rawKey)) continue;
      const key = lower ? normKey(rawKey) : rawKey.replace(/\s+/g, '/');
      const id = resolve(rawVal);
      if (id) dst[key] = id;
    }
    if (Object.keys(dst).length) out[outKey] = dst;
  };
  for (const f of ['file', 'folder', 'folderExpanded', 'rootFolder', 'rootFolderExpanded']) {
    if (assoc[f]) {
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

function diffMaps(base, light) {
  const out = {};
  for (const [k, v] of Object.entries(light)) {
    if (typeof v === 'string') {
      if (base[k] !== v) out[k] = v;
    } else {
      const d = {};
      for (const [key, id] of Object.entries(v)) if ((base[k] || {})[key] !== id) d[key] = id;
      if (Object.keys(d).length) out[k] = d;
    }
  }
  return out;
}

function collectUsed(assoc, into) {
  for (const v of Object.values(assoc)) {
    if (typeof v === 'string') into.add(v);
    else for (const id of Object.values(v)) into.add(id);
  }
}

// themeDoc + optional separate lightDoc (catppuccin mocha/latte). Without lightDoc,
// themeDoc.light (the embedded VS Code light variant) is diffed against the base associations.
// Prefixes for inlined ids/svg ids must be unique across all packs because the icon picker
// renders previews from every pack on the same page.
let iconSeq = 0;

const PREVIEW_LOOKUPS = [
  (m) => m.ext?.json || m.lang?.json,
  (m) => m.ext?.py || m.lang?.python,
  (m) => m.ext?.md || m.lang?.markdown,
  (m) => m.ext?.ts || m.lang?.typescript,
  (m) => m.fn?.src || m.folder,
];

function pickPreview(map, icons, lightOut) {
  const out = [];
  const used = new Set();
  for (const find of PREVIEW_LOOKUPS) {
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

function buildPack({ id, label, themeFile, lightFile }) {
  const theme = readJson(themeFile);
  const themeDir = path.dirname(themeFile);
  const baseFiles = new Map();
  const resolveBase = (defId) => {
    if (!defId) return null;
    const d = (theme.iconDefinitions || {})[defId];
    if (!d || !d.iconPath) return null;
    const file = path.resolve(themeDir, d.iconPath);
    if (!fs.existsSync(file)) return null;
    baseFiles.set(defId, file);
    return defId;
  };
  const map = loadAssoc(theme, resolveBase);

  let light;
  let lightIcons = {};
  if (lightFile) {
    const lt = readJson(lightFile);
    const lightDir = path.dirname(lightFile);
    const lightFiles = new Map();
    const resolveLight = (defId) => {
      if (!defId) return null;
      const d = (lt.iconDefinitions || {})[defId];
      if (!d || !d.iconPath) return null;
      const file = path.resolve(lightDir, d.iconPath);
      if (!fs.existsSync(file)) return null;
      lightFiles.set(defId, file);
      return defId;
    };
    const lmap = loadAssoc(lt, resolveLight);
    const used = new Set();
    collectUsed(lmap, used);
    for (const defId of used) {
      const file = lightFiles.get(defId);
      if (file) lightIcons[defId] = file;
    }
    const diff = diffMaps(map, lmap);
    light = {};
    if (Object.keys(diff).length) light.map = diff;
  } else if (theme.light) {
    const lightFiles = new Map();
    const resolveLight = (defId) => {
      if (!defId) return null;
      const d = (theme.iconDefinitions || {})[defId];
      if (!d || !d.iconPath) return null;
      const file = path.resolve(themeDir, d.iconPath);
      if (!fs.existsSync(file)) return null;
      if (!baseFiles.has(defId)) lightFiles.set(defId, file);
      return defId;
    };
    const lmap = loadAssoc(theme.light, resolveLight);
    const diff = diffMaps(map, lmap);
    light = {};
    if (Object.keys(diff).length) light.map = diff;
    for (const [defId, file] of lightFiles) lightIcons[defId] = file;
  }

  const icons = {};
  for (const [defId, file] of baseFiles) {
    const res = processIconFile(file, `i${iconSeq++}-`);
    if (res) icons[defId] = res;
  }
  const lightOut = {};
  for (const [defId, file] of Object.entries(lightIcons)) {
    const res = processIconFile(file, `l${iconSeq++}-`);
    if (res) lightOut[defId] = res;
  }

  const ok = (id) => !!icons[id] || !!lightOut[id];
  const validate = (a) => {
    const res = {};
    for (const [k, v] of Object.entries(a)) {
      if (typeof v === 'string') { if (ok(v)) res[k] = v; }
      else {
        const d = {};
        for (const [key, id] of Object.entries(v)) if (ok(id)) d[key] = id;
        if (Object.keys(d).length) res[k] = d;
      }
    }
    return res;
  };
  const cleanMap = validate(map);
  const out = { id, label, icons, map: cleanMap };
  if (light) {
    if (light.map) {
      const cm = validate(light.map);
      if (Object.keys(cm).length) light.map = cm; else delete light.map;
    }
    const used = new Set();
    collectUsed(cleanMap, used);
    if (light.map) collectUsed(light.map, used);
    const li = {};
    for (const [k, v] of Object.entries(lightOut)) if (used.has(k)) li[k] = v;
    if (Object.keys(li).length) light.icons = li;
    if (Object.keys(light).length) out.light = light;
  }
  return { pack: out, baseCount: baseFiles.size, lightCount: lightIcons.size, preview: pickPreview(cleanMap, icons, lightOut) };
}

/* ---------------- Entry ---------------- */

const specs = [
  { id: 'material', label: 'Material Icon Theme', themeFile: path.join(vendor, 'material', 'dist', 'material-icons.json') },
  { id: 'vscode', label: 'VSCode Icons', themeFile: path.join(vendor, 'vscode', 'dist', 'src', 'vsicons-icon-theme.json') },
  { id: 'catppuccin', label: 'Catppuccin Icons', themeFile: path.join(vendor, 'catppuccin', 'dist', 'mocha', 'theme.json'), lightFile: path.join(vendor, 'catppuccin', 'dist', 'latte', 'theme.json') },
  { id: 'great', label: 'VSCode Great Icons', themeFile: path.join(vendor, 'great', 'icons.json') },
  { id: 'symbols', label: 'Symbol Icons', themeFile: path.join(vendor, 'symbols', 'src', 'symbol-icon-theme.modified.json') },
];

fs.mkdirSync(outDir, { recursive: true });
for (const f of fs.readdirSync(outDir)) if (/\.json$/.test(f)) fs.rmSync(path.join(outDir, f));

const counts = {};
const previews = {};
for (const spec of specs) {
  ensureVendor(spec.id);
  const { pack, baseCount, lightCount, preview } = buildPack(spec);
  const json = JSON.stringify(pack);
  fs.writeFileSync(path.join(outDir, `${spec.id}.json`), json);
  previews[spec.id] = preview;
  const m = pack.map;
  const distinctIds = new Set([...Object.keys(pack.icons), ...Object.keys(pack.light?.icons || {})]).size;
  counts[spec.id] = {
    icons: distinctIds,
    ext: Object.keys(m.ext || {}).length,
    files: Object.keys(m.files || {}).length,
    folders: Object.keys(m.fn || {}).length,
    lang: Object.keys(m.lang || {}).length,
    lightOverrides: pack.light?.map ? Object.values(pack.light.map).reduce((n, v) => n + (typeof v === 'string' ? 1 : Object.keys(v).length), 0) : 0,
    kb: Math.round(json.length / 1024),
    srcBase: baseCount,
    srcLight: lightCount,
  };
  console.log(spec.id, counts[spec.id]);
}
fs.writeFileSync(path.join(outDir, 'index.json'), JSON.stringify(counts));
fs.writeFileSync(path.join(outDir, 'previews.json'), JSON.stringify(previews));
if (warnings.length) console.log(`warnings (${warnings.length}):\n` + [...new Set(warnings)].slice(0, 30).join('\n'));
console.log('done');
