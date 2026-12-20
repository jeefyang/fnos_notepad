// Builds ui-preview/icons-data.js from the vendored VS Code icon packs.
// Sources (all MIT): @iconify-json/material-icon-theme, @iconify-json/vscode-icons,
// @iconify-json/catppuccin + upstream mapping tables. See vendor/*-LICENSE.
import fs from 'node:fs';
import path from 'node:path';

const dir = import.meta.dirname;
const vendor = path.join(dir, 'vendor');
const readJson = (f) => JSON.parse(fs.readFileSync(path.join(vendor, f), 'utf8'));

const loadIcons = (file, { maxBody = 6000 } = {}) => {
  const j = readJson(file);
  const out = {};
  for (const [name, def] of Object.entries(j.icons)) {
    const body = def.body || '';
    if (!body || body.length > maxBody) continue;
    const w = def.width ?? j.width ?? 16;
    const h = def.height ?? j.height ?? 16;
    let b = body;
    if (w !== h) b = `<g transform="scale(${(Math.min(w, h) / w).toFixed(4)} ${(Math.min(w, h) / h).toFixed(4)})">${body}</g>`;
    out[name] = [b, Math.max(w, h)];
  }
  return out;
};

/* ---------- 1. Material Icon Theme ---------- */
const buildMaterial = () => {
  const icons = loadIcons('material-icons.json');
  const fallback = {
    file: '<path fill="#90a4ae" d="M6 2h8l6 6v12c0 1.1-.9 2-2 2H6c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2m7 1.5V9h5.5z"/>',
    folder: '<path fill="#90a4ae" d="M2 4c0-1.1.9-2 2-2h5l2 2h9c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2z"/>',
    'folder-open': '<path fill="#90a4ae" d="M2 4c0-1.1.9-2 2-2h5l2 2h9c1.1 0 2 .9 2 2v2H6.5c-.8 0-1.5.5-1.8 1.2L2 18zM5.6 10h17.1c1 0 1.6.9 1.3 1.8l-2.5 8c-.2.7-.9 1.2-1.6 1.2H2.6z"/>',
  };
  for (const [k, body] of Object.entries(fallback)) if (!icons[k]) icons[k] = [body, 24];

  const src = readJson('material-npm.json');
  const defs = src.iconDefinitions;
  const resolve = (id) => {
    const d = defs[id];
    if (!d || !d.iconPath) return null;
    const base = d.iconPath.split('/').pop().replace(/\.svg$/, '');
    for (const cand of [base, base.replace(/\.clone$/, '')]) if (icons[cand]) return cand;
    return null;
  };
  // material-icon-theme's own fileExtensions/fileNames/folderNames/folderNamesExpanded tables:
  // the tool that generated material-npm.json already resolved each key to the icon the theme picks.
  const ext = {}, files = {}, fn = {}, fno = {};
  for (const [k, v] of Object.entries(src.fileExtensions)) { const r = resolve(v); if (r) ext[k] = r; }
  for (const [k, v] of Object.entries(src.fileNames)) { const r = resolve(v); if (r) files[k] = r; }
  for (const [k, v] of Object.entries(src.folderNames)) { const r = resolve(v); if (r) fn[k] = r; }
  for (const [k, v] of Object.entries(src.folderNamesExpanded)) { const r = resolve(v); if (r) fno[k] = r; }
  return { icons, map: { name: 'Material Icon Theme', file: 'file', folder: 'folder', folderOpen: 'folder-open', rootFolder: 'folder', rootFolderOpen: 'folder-open', ext, files, fn, fno } };
};

/* ---------- 2. VSCode Icons ---------- */
const buildVsc = () => {
  const icons = loadIcons('vscode-icons.json');
  const raw = readJson('vscode-maps.json');
  const fix = (n) => (n === 'file-type-makefile' ? 'file-type-gnu' : n);
  const clean = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, fix(v)]).filter(([, v]) => icons[v]));
  const ext = { ...clean(raw.lang), ...clean(raw.ext) };
  const ext2 = clean(raw.ext2);
  const files = clean(raw.files);
  const fn = clean(raw.fn);
  return { icons, map: { name: 'VSCode Icons', file: 'default-file', folder: 'default-folder', folderOpen: 'default-folder-opened', rootFolder: 'default-root-folder', rootFolderOpen: 'default-root-folder-opened', ext, ext2, files, fn } };
};

/* ---------- 3. Catppuccin Icons ---------- */
const buildCat = () => {
  const icons = loadIcons('catppuccin-icons.json');
  const raw = readJson('catppuccin-maps.json');
  const ok = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => icons[v] || icons[v + '-open']));
  return { icons, map: { name: 'Catppuccin Icons', file: 'file', folder: 'folder', folderOpen: 'folder-open', rootFolder: 'folder', rootFolderOpen: 'folder-open', ext: ok(raw.ext), files: ok(raw.files), fn: ok(raw.fn) } };
};

const built = { material: buildMaterial(), vscode: buildVsc(), catppuccin: buildCat() };

const out = {};
for (const [id, p] of Object.entries(built)) {
  const keep = new Set([p.map.file, p.map.folder, p.map.folderOpen, p.map.rootFolder, p.map.rootFolderOpen]);
  for (const key of ['ext', 'ext2', 'files', 'fn', 'fno']) for (const v of Object.values(p.map[key] || {})) keep.add(v);
  for (const [name, tup] of Object.entries(p.icons)) if (/id="/.test(tup[0])) keep.delete(name); // gradient ids collide when inlined multiple times in one document
  const icons = {};
  for (const n of keep) if (p.icons[n]) icons[n] = p.icons[n];
  const strip = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => icons[v]));
  const map = { ...p.map };
  for (const key of ['ext', 'ext2', 'files', 'fn', 'fno']) if (map[key]) map[key] = strip(map[key]);
  out[id] = { label: map.name, icons, map };
  console.log(id, 'icons', Object.keys(icons).length, 'loader', 'ext', Object.keys(map.ext).length, 'files', Object.keys(map.files || {}).length, 'folders', Object.keys(map.fn || {}).length, 'folderOpen', Object.keys(map.fno || {}).length);
}

const js = `// Generated by build-icons.mjs — do not edit by hand.
// Icon artwork: Material Icon Theme (MIT), VSCode Icons (MIT), Catppuccin Icons (MIT). See vendor/*-LICENSE.
window.FNPAD_ICON_PACKS = ${JSON.stringify(out)};
`;
fs.writeFileSync(path.join(dir, 'icons-data.js'), js);
console.log('icons-data.js', (Buffer.byteLength(js) / 1024 / 1024).toFixed(2), 'MB');
