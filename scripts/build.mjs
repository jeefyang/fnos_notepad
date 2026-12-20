#!/usr/bin/env node
// 肥牛文本（fnpad）构建脚本：递增版本号并记录更新日志 → 前端构建 → WSL 内 cargo 构建 musl 静态后端 → fnpack 打包
// 用法：node scripts/build.mjs [--note "更新说明"]... [--version x.y.z | --no-bump] [--skip-frontend] [--skip-backend]
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..');
const frontendDir = path.join(root, 'frontend');
const backendDir = path.join(root, 'backend');
const packDir = path.join(root, 'packaging', 'fnpad');
const distDir = path.join(root, 'dist');
const changelogPath = path.join(root, 'CHANGELOG.md');
const fnpackExe = process.env.FNPACK || path.join(root, '.tools', 'fnpack.exe');
const wslDistro = process.env.FNPAD_WSL_DISTRO || 'Ubuntu';

class BuildError extends Error {}

function log(msg) {
  console.log(`\x1b[36m[build]\x1b[0m ${msg}`);
}

function die(msg) {
  throw new BuildError(msg);
}

function usage(msg) {
  if (msg) console.error(`\x1b[31m[build] ${msg}\x1b[0m`);
  console.error(`用法：node scripts/build.mjs [选项]

选项：
  --note "说明"        本次更新说明，可多次传入（每条成为 CHANGELOG 中的一个列表项）
  --version x.y.z      指定本次打包的版本号（默认在当前版本上递增补丁号，如 0.0.1 → 0.0.2）
  --no-bump            不递增版本号、不修改 CHANGELOG，只重新构建并打包当前版本
  --skip-frontend      跳过前端构建
  --skip-backend       跳过后端构建
  -h, --help           显示本帮助`);
  process.exit(msg ? 1 : 0);
}

function parseArgs(argv) {
  const opts = { skipFrontend: false, skipBackend: false, noBump: false, version: null, notes: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--skip-frontend') opts.skipFrontend = true;
    else if (a === '--skip-backend') opts.skipBackend = true;
    else if (a === '--no-bump') opts.noBump = true;
    else if (a === '-h' || a === '--help') usage();
    else if (a === '--version' || a.startsWith('--version=')) {
      const v = a.includes('=') ? a.slice(a.indexOf('=') + 1) : argv[++i];
      if (!v) die('--version 需要一个版本号，例如 0.1.0');
      opts.version = v;
    } else if (a === '--note' || a.startsWith('--note=')) {
      const v = a.includes('=') ? a.slice(a.indexOf('=') + 1) : argv[++i];
      if (v === undefined) die('--note 需要一段更新说明');
      opts.notes.push(v);
    } else {
      usage(`未知参数：${a}`);
    }
  }
  if (opts.noBump && opts.version) die('--no-bump 与 --version 不能同时使用');
  return opts;
}

// 记录本脚本改动的文件，构建失败时全部回滚，避免留下半成品版本号
const pendingWrites = [];
function writeTracked(file, content) {
  const old = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : null;
  if (old === content) return false;
  pendingWrites.push({ file, old });
  fs.writeFileSync(file, content);
  return true;
}
function rollbackWrites() {
  for (const { file, old } of pendingWrites.reverse()) {
    try {
      if (old === null) fs.rmSync(file, { force: true });
      else fs.writeFileSync(file, old);
    } catch { /* ignore */ }
  }
  pendingWrites.length = 0;
}

function run(cmd, cmdArgs, opts = {}) {
  log(`$ ${cmd} ${cmdArgs.join(' ')}`);
  const res = spawnSync(cmd, cmdArgs, {
    cwd: opts.cwd || root,
    stdio: 'inherit',
    env: { ...process.env, ...(opts.env || {}) },
    shell: opts.shell ?? false,
  });
  if (res.error) die(`${cmd} 启动失败：${res.error.message}`);
  if (res.status !== 0) die(`${cmd} 退出码 ${res.status}`);
  return res;
}

function readVersion() {
  const cargo = fs.readFileSync(path.join(backendDir, 'Cargo.toml'), 'utf8');
  const m = cargo.match(/^\s*version\s*=\s*"([^"]+)"/m);
  if (!m) die('无法从 backend/Cargo.toml 读取 version');
  return m[1];
}

function validateVersion(v) {
  if (!/^\d+\.\d+\.\d+$/.test(v)) die(`版本号格式应为 x.y.z（当前：${v}）`);
  return v;
}

function bumpPatch(v) {
  const m = validateVersion(v).match(/^(\d+)\.(\d+)\.(\d+)$/);
  return `${m[1]}.${m[2]}.${Number(m[3]) + 1}`;
}

function today() {
  const d = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function escapeRegExp(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function winToWslPath(p) {
  const abs = path.resolve(p);
  const m = abs.match(/^([A-Za-z]):[\\/](.*)$/);
  if (!m) die(`无法把路径转换为 WSL 路径：${abs}`);
  return `/mnt/${m[1].toLowerCase()}/${m[2].replace(/\\/g, '/')}`;
}

const CHANGELOG_HEADER = `# 更新日志（CHANGELOG）

> 版本号唯一来源为 \`backend/Cargo.toml\`。每次运行 \`node scripts/build.mjs\` 会自动递增补丁版本号（如 \`0.0.1\` → \`0.0.2\`），把本次更新说明写入本文件顶部，并同步到 \`backend/Cargo.lock\`、\`packaging/fnpad/manifest\` 与 \`frontend/package.json\`；最新版本排在最前。
>
> 常用参数：\`node scripts/build.mjs --note "更新说明"\`（可多次 \`--note\`）；\`node scripts/build.mjs --no-bump\`（不递增版本号、不改本文件，用于重打当前版本）。
`;

function updateChangelog(version, notes) {
  const items = (notes.length ? notes : ['常规更新与修复。'])
    .flatMap((n) => n.split(/\r?\n/))
    .map((n) => n.trim())
    .filter(Boolean);
  const entry = `## ${version} — ${today()}\n\n${items.map((n) => `- ${n}`).join('\n')}`;
  const text = fs.existsSync(changelogPath) ? fs.readFileSync(changelogPath, 'utf8') : CHANGELOG_HEADER;
  const firstHeading = text.search(/^## /m);
  const head = (firstHeading >= 0 ? text.slice(0, firstHeading) : text).trimEnd() + '\n\n';
  const rest = firstHeading >= 0 ? text.slice(firstHeading) : '';
  const sections = rest.split(/^(?=## )/m).filter((s) => s.trim().length > 0);
  const headerRe = new RegExp(`^##\\s+${escapeRegExp(version)}(?:$|\\s)`);
  const dup = sections.findIndex((s) => headerRe.test(s.split('\n')[0]));
  if (dup >= 0) sections.splice(dup, 1);
  sections.unshift(entry);
  const next = head + sections.map((s) => `${s.trimEnd()}\n`).join('\n');
  if (writeTracked(changelogPath, next)) log(`CHANGELOG.md 已记录 ${version} 的更新说明`);
}

// 同步本次更新说明到 manifest 的 changelog 字段（按 HTML 展示，单行）
function updateManifestChangelog(notes) {
  const manifestPath = path.join(packDir, 'manifest');
  const manifest = fs.readFileSync(manifestPath, 'utf8');
  const items = (notes.length ? notes : ['常规更新与修复。'])
    .flatMap((n) => n.split(/\r?\n/))
    .map((n) => n.trim().replace(/\s+/g, ' '))
    .filter(Boolean);
  const text = `<ul>${items.map((n) => `<li>${manifestText(n)}</li>`).join('')}</ul>`;
  assertManifestValue('changelog', text);
  const lines = manifest.split(/\r?\n/);
  const idx = lines.findIndex((l) => /^\s*changelog\s*=/.test(l));
  const line = `changelog             = ${text}`;
  if (idx >= 0) lines[idx] = line;
  else {
    const di = lines.findIndex((l) => /^\s*desc\s*=/.test(l));
    lines.splice(di >= 0 ? di + 1 : lines.length, 0, line);
  }
  if (writeTracked(manifestPath, lines.join('\n'))) log(`packaging/fnpad/manifest 已写入 changelog（HTML 更新说明）`);
}

// fnpack 解析/重写 manifest 字段值时有两个坑：① 值里的 ASCII `;` 和 `#` 被当作 INI 注释，
// 会在该字符处把值拆成两行（HTML 实体 &lt; 里的分号也会触发）；② 值里的反引号会让 fnpack
// 把整个值改写成 `"""…"""` 三引号形式。这里用全角字符替代这些字符，文本中的 & < > 也不再
// 做 HTML 实体转义，避免生成分号。
function manifestText(s) {
  return s
    .replace(/&/g, '＆')
    .replace(/</g, '＜')
    .replace(/>/g, '＞')
    .replace(/;/g, '；')
    .replace(/#/g, '＃')
    .replace(/`/g, '｀');
}

function assertManifestValue(field, value) {
  if (/[;#`\r\n]/.test(value)) die(`manifest 字段 ${field} 的值不能包含 ASCII ; # \` 或换行（fnpack 会拆行/改写成三引号）`);
  if (/^"|"$/.test(value)) die(`manifest 字段 ${field} 的值不能以双引号开头或结尾（fnpack 会去掉引号）`);
}

const BASE_DESC = '快、低内存的肥牛文本编辑器';

// 侧载应用（手动安装）的应用中心描述页只渲染 desc（支持 HTML），不展示 changelog 字段；
// 因此把 CHANGELOG.md 的版本历史（最新在前）转成单行 HTML 拼进 desc，让描述页能看到每版更新说明。
function updateManifestDesc() {
  const manifestPath = path.join(packDir, 'manifest');
  const manifest = fs.readFileSync(manifestPath, 'utf8');
  const sections = fs.existsSync(changelogPath)
    ? fs.readFileSync(changelogPath, 'utf8')
      .split(/^(?=## )/m)
      .slice(1)
      .map((s) => {
        const lines = s.split(/\r?\n/);
        const m = lines[0].match(/^##\s+(\S+)\s+—\s+(.+)$/);
        const version = m ? m[1] : lines[0].replace(/^##\s+/, '').trim();
        const date = m ? m[2].trim() : '';
        const items = lines.slice(1).map((l) => l.trim()).filter((l) => l.startsWith('- ')).map((l) => l.slice(2).trim());
        return { version, date, items };
      })
      .filter((s) => s.version)
    : [];
  const parts = [`<p>${manifestText(BASE_DESC)}</p>`];
  if (sections.length) {
    parts.push('<h3>版本历史</h3>');
    for (const s of sections) {
      parts.push(`<p><b>v${manifestText(s.version)}</b>${s.date ? `（${manifestText(s.date)}）` : ''}</p>`);
      if (s.items.length) parts.push(`<ul>${s.items.map((n) => `<li>${manifestText(n)}</li>`).join('')}</ul>`);
    }
  }
  const desc = parts.join('');
  assertManifestValue('desc', desc);
  const lines = manifest.split(/\r?\n/);
  const idx = lines.findIndex((l) => /^\s*desc\s*=/.test(l));
  const line = `desc                  = ${desc}`;
  if (idx >= 0) lines[idx] = line;
  else lines.splice(2, 0, line);
  if (writeTracked(manifestPath, lines.join('\n'))) log(`packaging/fnpad/manifest 已写入 desc（含 ${sections.length} 个版本的 HTML 版本历史）`);
}

function syncVersionFiles(version) {
  const cargoPath = path.join(backendDir, 'Cargo.toml');
  const cargo = fs.readFileSync(cargoPath, 'utf8');
  const nextCargo = cargo.replace(/^(\s*version\s*=\s*")[^"]+(")/m, `$1${version}$2`);
  if (writeTracked(cargoPath, nextCargo)) log(`backend/Cargo.toml 版本号已更新为 ${version}`);

  const lockPath = path.join(backendDir, 'Cargo.lock');
  if (fs.existsSync(lockPath)) {
    const lock = fs.readFileSync(lockPath, 'utf8');
    const nextLock = lock.replace(/(\[\[package\]\]\r?\nname = "fnpad-backend"\r?\nversion = ")[^"]+(")/, `$1${version}$2`);
    if (writeTracked(lockPath, nextLock)) log(`backend/Cargo.lock 版本号已更新为 ${version}`);
  }

  const manifestPath = path.join(packDir, 'manifest');
  const manifest = fs.readFileSync(manifestPath, 'utf8');
  const nextManifest = manifest.replace(/^version\s*=.*$/m, `version               = ${version}`);
  if (writeTracked(manifestPath, nextManifest)) log(`packaging/fnpad/manifest 版本号已更新为 ${version}`);

  const pkgPath = path.join(frontendDir, 'package.json');
  const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
  if (pkg.version !== version) {
    pkg.version = version;
    if (writeTracked(pkgPath, `${JSON.stringify(pkg, null, 2)}\n`)) log(`frontend/package.json 版本号已更新为 ${version}`);
  }

  const pkgLockPath = path.join(frontendDir, 'package-lock.json');
  if (fs.existsSync(pkgLockPath)) {
    const lock = JSON.parse(fs.readFileSync(pkgLockPath, 'utf8'));
    let dirty = false;
    if (lock.version !== version) { lock.version = version; dirty = true; }
    if (lock.packages && lock.packages[''] && lock.packages[''].version !== version) {
      lock.packages[''].version = version;
      dirty = true;
    }
    if (dirty && writeTracked(pkgLockPath, `${JSON.stringify(lock, null, 2)}\n`)) log(`frontend/package-lock.json 版本号已更新为 ${version}`);
  }

  const versionTsPath = path.join(frontendDir, 'src', 'version.ts');
  const nextVersionTs = `// 由 scripts/build.mjs 在打包时写入，供界面在 sysinfo 未返回前显示版本号。\nexport const APP_VERSION = '${version}';\n`;
  if (writeTracked(versionTsPath, nextVersionTs)) log(`frontend/src/version.ts 版本号已更新为 ${version}`);
}

function buildFrontend() {
  log('1/4 构建前端（frontend/dist，供 rust-embed 嵌入）');
  const npmCmd = process.platform === 'win32' ? 'npm.cmd' : 'npm';
  run(npmCmd, ['run', 'build'], { cwd: frontendDir, shell: process.platform === 'win32' });
  const indexHtml = path.join(frontendDir, 'dist', 'index.html');
  if (!fs.existsSync(indexHtml)) die('frontend/dist/index.html 不存在');
}

function buildBackend() {
  log('2/4 在 WSL 内构建后端（x86_64-unknown-linux-musl 静态二进制）');
  const script = winToWslPath(path.join(__dirname, 'wsl-build.sh'));
  const res = spawnSync(
    'wsl.exe',
    ['-d', wslDistro, '-u', 'root', '--', 'bash', script],
    {
      cwd: root,
      stdio: 'inherit',
      env: { ...process.env, WSL_UTF8: '1', MSYS_NO_PATHCONV: '1', MSYS2_ARG_CONV_EXCL: '*', CARGO_TARGET_DIR: process.env.CARGO_TARGET_DIR || '/root/fnpad-target' },
    },
  );
  if (res.error) die(`wsl.exe 启动失败：${res.error.message}`);
  if (res.status !== 0) die(`WSL 内 cargo 构建失败（退出码 ${res.status}）`);
  const bin = path.join(packDir, 'app', 'server', 'fnpad-backend');
  if (!fs.existsSync(bin) || fs.statSync(bin).size < 100_000) die('后端二进制未拷贝到打包目录');
}

function pack(version) {
  log('3/4 校验打包目录');
  if (!fs.existsSync(fnpackExe)) die(`找不到 fnpack：${fnpackExe}（可用环境变量 FNPACK 指定）`);
  for (const rel of ['manifest', 'ICON.PNG', 'ICON_256.PNG', 'cmd/main', 'app/ui/config', 'app/ui/images/icon_64.png', 'app/ui/images/icon_256.png']) {
    if (!fs.existsSync(path.join(packDir, rel))) die(`打包目录缺少文件：${rel}`);
  }
  fs.mkdirSync(path.join(packDir, 'wizard'), { recursive: true });
  run(fnpackExe, ['build', '--nosign', '--directory', packDir]);
  log('4/4 收集 fpk 产物到 dist/');
  fs.mkdirSync(distDir, { recursive: true });
  const target = path.join(distDir, `fnpad-${version}.fpk`);
  const candidates = [
    path.join(root, `fnpad-${version}.fpk`),
    path.join(root, 'fnpad.fpk'),
    path.join(distDir, 'fnpad.fpk'),
    path.join(packDir, '..', 'fnpad.fpk'),
  ];
  const found = candidates.find((p) => fs.existsSync(p));
  if (!found) die('未找到 fnpack 生成的 fnpad.fpk');
  fs.rmSync(target, { force: true });
  fs.renameSync(found, target);
  const size = (fs.statSync(target).size / 1024).toFixed(1);
  log(`完成：${path.relative(root, target)}（${size} KB）`);
}

function main() {
  const opts = parseArgs(process.argv.slice(2));
  const current = validateVersion(readVersion());
  const version = opts.noBump ? current : validateVersion(opts.version || bumpPatch(current));
  log(`肥牛文本 v${version}${opts.noBump ? `（保持当前版本，不修改 CHANGELOG）` : current === version ? `（重写该版本条目）` : `（上一版本 v${current}）`}`);
  syncVersionFiles(version);
  if (!opts.noBump) { updateChangelog(version, opts.notes); updateManifestChangelog(opts.notes); updateManifestDesc(); }
  if (!opts.skipFrontend) buildFrontend();
  if (!opts.skipBackend) buildBackend();
  pack(version);
}

try {
  main();
} catch (e) {
  rollbackWrites();
  if (e instanceof BuildError) {
    console.error(`\x1b[31m[build] 失败：${e.message}\x1b[0m`);
  } else {
    console.error(`\x1b[31m[build] 失败：${e && e.stack ? e.stack : e}\x1b[0m`);
  }
  process.exit(1);
}
