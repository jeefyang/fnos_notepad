export interface MobileLangOption {
  id: string;
  name: string;
  hljs: string | null;
  exts: string[];
  names?: string[];
}

export const MOBILE_LANGS: MobileLangOption[] = [
  { id: 'plaintext', name: '纯文本', hljs: null, exts: [] },
  { id: 'markdown', name: 'Markdown', hljs: 'markdown', exts: ['md', 'markdown', 'mdown', 'mkd', 'mdx'] },
  { id: 'javascript', name: 'JavaScript', hljs: 'javascript', exts: ['js', 'mjs', 'cjs', 'jsx'] },
  { id: 'typescript', name: 'TypeScript', hljs: 'typescript', exts: ['ts', 'tsx', 'mts', 'cts'] },
  { id: 'json', name: 'JSON', hljs: 'json', exts: ['json', 'jsonc', 'json5', 'webmanifest'], names: ['.babelrc', '.eslintrc', '.prettierrc'] },
  { id: 'html', name: 'HTML / XML', hljs: 'xml', exts: ['html', 'htm', 'xhtml', 'xml', 'svg', 'vue', 'svelte', 'plist'] },
  { id: 'css', name: 'CSS', hljs: 'css', exts: ['css'] },
  { id: 'scss', name: 'SCSS', hljs: 'scss', exts: ['scss'] },
  { id: 'less', name: 'Less', hljs: 'less', exts: ['less'] },
  { id: 'yaml', name: 'YAML', hljs: 'yaml', exts: ['yaml', 'yml'] },
  { id: 'toml', name: 'TOML / INI / Properties', hljs: 'ini', exts: ['toml', 'ini', 'cfg', 'conf', 'properties', 'env', 'gitignore', 'editorconfig', 'npmrc'], names: ['.env', '.env.local', '.env.example', '.gitignore', '.gitattributes', '.editorconfig', '.npmrc'] },
  { id: 'bash', name: 'Bash / Shell', hljs: 'bash', exts: ['sh', 'bash', 'zsh', 'fish', 'ksh', 'dockerfile'], names: ['dockerfile', 'containerfile', '.bashrc', '.zshrc', '.profile', '.bash_profile', 'crontab'] },
  { id: 'makefile', name: 'Makefile', hljs: 'makefile', exts: ['mk', 'mak'], names: ['makefile', 'gnumakefile', 'cmakelists.txt'] },
  { id: 'python', name: 'Python', hljs: 'python', exts: ['py', 'pyw', 'pyi', 'pyx'] },
  { id: 'go', name: 'Go', hljs: 'go', exts: ['go'] },
  { id: 'rust', name: 'Rust', hljs: 'rust', exts: ['rs'] },
  { id: 'c', name: 'C', hljs: 'c', exts: ['c', 'h'] },
  { id: 'cpp', name: 'C++', hljs: 'cpp', exts: ['cpp', 'cc', 'cxx', 'hpp', 'hh', 'hxx', 'ino'] },
  { id: 'csharp', name: 'C#', hljs: 'csharp', exts: ['cs'] },
  { id: 'java', name: 'Java', hljs: 'java', exts: ['java'] },
  { id: 'kotlin', name: 'Kotlin', hljs: 'kotlin', exts: ['kt', 'kts'] },
  { id: 'swift', name: 'Swift', hljs: 'swift', exts: ['swift'] },
  { id: 'objectivec', name: 'Objective-C', hljs: 'objectivec', exts: ['m', 'mm'] },
  { id: 'php', name: 'PHP', hljs: 'php', exts: ['php', 'phtml'] },
  { id: 'ruby', name: 'Ruby', hljs: 'ruby', exts: ['rb', 'gemspec'], names: ['gemfile', 'rakefile', 'vagrantfile'] },
  { id: 'perl', name: 'Perl', hljs: 'perl', exts: ['pl', 'pm'] },
  { id: 'lua', name: 'Lua', hljs: 'lua', exts: ['lua'] },
  { id: 'r', name: 'R', hljs: 'r', exts: ['r'] },
  { id: 'sql', name: 'SQL', hljs: 'sql', exts: ['sql', 'mysql', 'pgsql', 'sqlite'] },
  { id: 'graphql', name: 'GraphQL', hljs: 'graphql', exts: ['graphql', 'gql'] },
  { id: 'diff', name: 'Diff / Patch', hljs: 'diff', exts: ['diff', 'patch'] },
  { id: 'vbnet', name: 'VB.NET', hljs: 'vbnet', exts: ['vb', 'vbs'] },
  { id: 'wasm', name: 'WebAssembly', hljs: 'wasm', exts: ['wat', 'wast'] },
  { id: 'log', name: '日志', hljs: null, exts: ['log', 'out', 'err', 'trace'] },
];

const LANG_BY_ID = new Map(MOBILE_LANGS.map((l) => [l.id, l]));
const NAME_MAP = new Map<string, string>();
for (const l of MOBILE_LANGS) for (const n of l.names || []) NAME_MAP.set(n, l.id);
const EXT_MAP = new Map<string, string>();
for (const l of MOBILE_LANGS) for (const e of l.exts) if (!EXT_MAP.has(e)) EXT_MAP.set(e, l.id);

export function getMobileLang(id: string | null | undefined): MobileLangOption | undefined {
  return id ? LANG_BY_ID.get(id) : undefined;
}

export function detectMobileLang(fileName: string, firstLine = ''): string {
  const lower = (fileName || '').toLowerCase();
  if (lower.endsWith('.d.ts')) return 'typescript';
  if (NAME_MAP.has(lower)) return NAME_MAP.get(lower)!;
  const parts = lower.split('.');
  if (parts.length > 1) {
    const ext = parts[parts.length - 1];
    if (EXT_MAP.has(ext)) return EXT_MAP.get(ext)!;
  }
  if (firstLine.startsWith('#!')) {
    if (/python/.test(firstLine)) return 'python';
    if (/\bnode\b/.test(firstLine)) return 'javascript';
    if (/\bruby\b/.test(firstLine)) return 'ruby';
    if (/\bperl\b/.test(firstLine)) return 'perl';
    if (/\bphp\b/.test(firstLine)) return 'php';
    if (/\b(?:ba|z|da|k)?sh\b|\bawk\b/.test(firstLine)) return 'bash';
  }
  return 'plaintext';
}

let hljsPromise: Promise<any> | null = null;
let hljsLoaded: any = null;
function loadHljs(): Promise<any> {
  if (!hljsPromise) {
    hljsPromise = import('highlight.js/lib/common').then((m: any) => {
      hljsLoaded = m.default || m;
      return hljsLoaded;
    });
  }
  return hljsPromise;
}

const MAX_HIGHLIGHT_CHARS = 400 * 1024;

function escapeHtml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function escapeAttr(s: string): string {
  return escapeHtml(s).replace(/"/g, '&quot;');
}

/** Split highlight.js HTML output into balanced per-line HTML strings. */
function splitHighlightedHtml(html: string): string[] {
  const root = document.createElement('div');
  root.innerHTML = html;
  const lines: string[] = [];
  const open: string[] = [];
  let cur = '';
  const closeOpen = () => { for (let i = 0; i < open.length; i++) cur += '</span>'; };
  const reopen = () => { for (const cls of open) cur += cls ? `<span class="${escapeAttr(cls)}">` : ''; };
  const walk = (node: Node) => {
    for (const child of Array.from(node.childNodes)) {
      if (child.nodeType === Node.TEXT_NODE) {
        const parts = (child.textContent || '').split('\n');
        for (let i = 0; i < parts.length; i++) {
          if (i > 0) {
            closeOpen();
            lines.push(cur);
            cur = '';
            reopen();
          }
          cur += escapeHtml(parts[i]);
        }
      } else if (child.nodeType === Node.ELEMENT_NODE) {
        const el = child as HTMLElement;
        const cls = el.getAttribute('class') || '';
        if (cls) cur += `<span class="${escapeAttr(cls)}">`;
        open.push(cls);
        walk(el);
        open.pop();
        if (cls) cur += '</span>';
      }
    }
  };
  walk(root);
  closeOpen();
  lines.push(cur);
  return lines;
}

function highlightWith(hljs: any, text: string, langId: string, maxLines?: number): string[] | null {
  const opt = getMobileLang(langId);
  if (!hljs || !opt?.hljs || !text || text.length > MAX_HIGHLIGHT_CHARS) return null;
  const source = maxLines && maxLines > 0 ? text.split('\n').slice(0, maxLines).join('\n') : text;
  try {
    if (!hljs.getLanguage(opt.hljs)) return null;
    const html = hljs.highlight(source, { language: opt.hljs, ignoreIllegals: true }).value;
    return splitHighlightedHtml(html);
  } catch {
    return null;
  }
}

/** Synchronous highlight once the hljs chunk has loaded; returns null while loading. */
export function highlightMobileLinesSync(text: string, langId: string, maxLines?: number): string[] | null {
  return hljsLoaded ? highlightWith(hljsLoaded, text, langId, maxLines) : null;
}

export async function highlightMobileLines(text: string, langId: string, maxLines?: number): Promise<string[] | null> {
  const opt = getMobileLang(langId);
  if (!opt?.hljs || !text || text.length > MAX_HIGHLIGHT_CHARS) return null;
  try {
    const hljs = await loadHljs();
    return highlightWith(hljs, text, langId, maxLines);
  } catch {
    return null;
  }
}
