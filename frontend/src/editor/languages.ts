import { LanguageDescription, LanguageSupport, StreamLanguage } from '@codemirror/language';
import { languages as builtinLangs } from '@codemirror/language-data';

export interface LangInfo {
  id: string;
  name: string;
  alias: string;
  exts: string[];
  desc?: LanguageDescription;
  custom?: 'plain' | 'log' | 'dotenv' | 'properties';
  comment?: { line?: string; block?: [string, string] };
  /** Languages that have dedicated formatting / validation / table support */
  format?: 'json' | 'yaml' | 'xml' | 'sql';
  table?: boolean;
  log?: boolean;
}

const EXTRA_COMMENTS: Record<string, { line?: string; block?: [string, string] }> = {
  shell: { line: '#' }, python: { line: '#', block: ['"""', '"""'] }, yaml: { line: '#' }, toml: { line: '#' },
  properties: { line: '#' }, nginx: { line: '#' }, dockerfile: { line: '#' }, cmake: { line: '#' },
  ruby: { line: '#' }, perl: { line: '#' }, powershell: { line: '#' }, r: { line: '#' }, julia: { line: '#' },
  makefile: { line: '#' }, sql: { line: '--', block: ['/*', '*/'] }, lua: { line: '--', block: ['--[[', ']]'] },
  haskell: { line: '--', block: ['{-', '-}'] }, mysql: { line: '--', block: ['/*', '*/'] }, pgsql: { line: '--', block: ['/*', '*/'] },
  plsql: { line: '--', block: ['/*', '*/'] }, sqlite: { line: '--', block: ['/*', '*/'] }, mssql: { line: '--', block: ['/*', '*/'] },
  erlang: { line: '%' }, latex: { line: '%' }, tex: { line: '%' }, prolog: { line: '%' },
  lisp: { line: ';' }, clojure: { line: ';' }, scheme: { line: ';' }, ini: { line: ';' },
  vb: { line: "'" }, vbnet: { line: "'" }, vbs: { line: "'" },
  html: { block: ['<!--', '-->'] }, xml: { block: ['<!--', '-->'] }, markdown: { block: ['<!--', '-->'] }, vue: { block: ['<!--', '-->'] },
  svelte: { block: ['<!--', '-->'] }, handlebars: { block: ['{{!', '}}'] },
  css: { block: ['/*', '*/'] }, scss: { block: ['/*', '*/'], line: '//' }, less: { block: ['/*', '*/'], line: '//' },
  c: { line: '//', block: ['/*', '*/'] }, cpp: { line: '//', block: ['/*', '*/'] }, java: { line: '//', block: ['/*', '*/'] },
  csharp: { line: '//', block: ['/*', '*/'] }, javascript: { line: '//', block: ['/*', '*/'] }, typescript: { line: '//', block: ['/*', '*/'] },
  jsx: { line: '//', block: ['/*', '*/'] }, tsx: { line: '//', block: ['/*', '*/'] }, go: { line: '//', block: ['/*', '*/'] },
  rust: { line: '//', block: ['/*', '*/'] }, php: { line: '//', block: ['/*', '*/'] }, swift: { line: '//', block: ['/*', '*/'] },
  kotlin: { line: '//', block: ['/*', '*/'] }, scala: { line: '//', block: ['/*', '*/'] }, dart: { line: '//', block: ['/*', '*/'] },
  groovy: { line: '//', block: ['/*', '*/'] }, objectivec: { line: '//', block: ['/*', '*/'] }, protobuf: { line: '//', block: ['/*', '*/'] },
  graphql: { line: '#' }, nix: { line: '#', block: ['/*', '*/'] },
  elixir: { line: '#' }, crystal: { line: '#' }, coffee: { line: '#' }, tcl: { line: '#' },
  fortran: { line: '!' }, cobol: { line: '*' }, pascal: { line: '//', block: ['{', '}'] },
  verilog: { line: '//', block: ['/*', '*/'] }, vhdl: { line: '--' }, smalltalk: { block: ['"', '"'] },
  apl: { line: '⍝' }, diff: {}, json: {}, jsonld: {}, batch: { line: 'REM' },
};

export const CUSTOM_LANGS: LangInfo[] = [
  { id: 'plaintext', name: '纯文本', alias: 'Plain Text', exts: ['txt', 'text'], custom: 'plain', comment: {} },
  { id: 'log', name: '日志', alias: 'Log', exts: ['log', 'out', 'err', 'trace'], custom: 'log', log: true, comment: {} },
  { id: 'dotenv', name: 'Dotenv', alias: 'Environment Variables', exts: ['env', 'env.local', 'env.example'], custom: 'dotenv', comment: { line: '#' } },
  { id: 'properties', name: 'Properties / INI', alias: 'INI', exts: ['ini', 'cfg', 'conf', 'properties', 'prefs', 'editorconfig', 'gitconfig'], custom: 'properties', comment: { line: '#' } },
  { id: 'csv', name: 'CSV', alias: 'Comma Separated Values', exts: ['csv'], custom: 'plain', table: true, comment: {} },
  { id: 'tsv', name: 'TSV', alias: 'Tab Separated Values', exts: ['tsv', 'tab'], custom: 'plain', table: true, comment: {} },
];

function cleanId(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9+#.-]+/g, '-').replace(/^-|-$/g, '');
}

function descExts(d: LanguageDescription): string[] {
  return d.extensions.map((e) => e.toLowerCase());
}

/** All language descriptions we expose, indexed by a stable id. */
export const LANG_LIST: LangInfo[] = (() => {
  const list: LangInfo[] = [...CUSTOM_LANGS];
  // Order matters for name-collision ids; dedupe by id with suffix.
  const used = new Set(list.map((l) => l.id));
  for (const d of builtinLangs) {
    let id = cleanId(d.name);
    if (used.has(id)) id = id + '-' + descExts(d).join('-');
    if (used.has(id)) continue;
    used.add(id);
    list.push({
      id,
      name: d.name,
      alias: d.alias.concat(d.name).join(' '),
      exts: descExts(d),
      desc: d,
      comment: EXTRA_COMMENTS[id],
      format: id === 'json' || id === 'json-ld' ? 'json' : id === 'yaml' ? 'yaml' : id === 'xml' ? 'xml' : id === 'sql' || ['mysql', 'pgsql', 'sqlite', 'plsql', 'mariadb-sql', 'ms-sql', 'solr', 'cql'].includes(id) ? 'sql' : undefined,
    });
    // alias heuristics: SQL dialects share format
    const last = list[list.length - 1];
    if (/postgres|mysql|sqlite|plsql|maria|sql server|sql$|cql/i.test(d.name) && !last.format) last.format = 'sql';
  }
  return list;
})();

const LANG_BY_ID = new Map(LANG_LIST.map((l) => [l.id, l]));

const FILENAME_TABLE: Record<string, string> = {
  dockerfile: 'dockerfile', 'dockerfile.dev': 'dockerfile', 'dockerfile.prod': 'dockerfile', containerfile: 'dockerfile',
  makefile: 'makefile', gnumakefile: 'makefile', 'makefile.am': 'makefile', cmakelists: 'cmake', 'cmakelists.txt': 'cmake',
  '.env': 'dotenv', '.env.local': 'dotenv', '.env.example': 'dotenv', '.env.production': 'dotenv', '.env.development': 'dotenv', '.env.sample': 'dotenv',
  '.gitignore': 'properties', '.gitattributes': 'properties', '.editorconfig': 'properties', '.npmrc': 'properties', '.prettierrc': 'json',
  '.bashrc': 'shell', '.zshrc': 'shell', '.profile': 'shell', '.bash_profile': 'shell', '.zprofile': 'shell',
  'nginx.conf': 'nginx', 'nginx.conf.default': 'nginx', '.htaccess': 'nginx',
  'package.json': 'json', 'tsconfig.json': 'json', 'compose.yaml': 'yaml', 'docker-compose.yml': 'yaml', 'docker-compose.yaml': 'yaml',
  'jenkinsfile': 'groovy', 'gemfile': 'ruby', 'rakefile': 'ruby', 'vagrantfile': 'ruby', 'brewfile': 'ruby',
  'cargo.lock': 'toml', 'cargo.toml': 'toml', 'pyproject.toml': 'toml', 'go.mod': 'go-mod', 'go.sum': 'go-sum',
  'readme': 'markdown', 'license': 'plaintext', 'hosts': 'properties', 'authorized_keys': 'plaintext',
  '.eslintrc': 'json', '.babelrc': 'json', '.prettierrc.json': 'json', 'crontab': 'shell', '.vimrc': 'properties',
  'requirements.txt': 'plaintext', '.bash_history': 'shell', '.zsh_history': 'shell',
};

const SHEBANG_TABLE: [RegExp, string][] = [
  [/^#!.*\b(ba|z|da|k)?sh\b/, 'shell'], [/^#!.*\benv\s+(?:python|python3)\b/, 'python'], [/^#!.*\bpython[0-9.]*\b/, 'python'],
  [/^#!.*\bnode\b/, 'javascript'], [/^#!.*\bruby\b/, 'ruby'], [/^#!.*\bperl\b/, 'perl'], [/^#!.*\bphp\b/, 'php'],
  [/^#!.*\blua\b/, 'lua'], [/^#!.*\bawk\b/, 'shell'], [/^#!.*\b(ts|deno)\b/, 'typescript'], [/^#!.*\bRscript\b/, 'r'],
];

export function getLang(id: string | null | undefined): LangInfo | undefined {
  if (!id) return undefined;
  return LANG_BY_ID.get(id);
}

export function getLangByName(name: string): LangInfo | undefined {
  const n = name.toLowerCase();
  return LANG_LIST.find((l) => l.name.toLowerCase() === n) || LANG_LIST.find((l) => l.alias.toLowerCase().includes(n));
}

/** Detect a language from file name (and optional first line / settings overrides). */
export function detectLanguage(fileName: string, firstLine = '', overrides: Record<string, string> = {}): LangInfo {
  const lower = fileName.toLowerCase();
  // user overrides: key can be `*.ext` or exact filename
  for (const [pattern, langId] of Object.entries(overrides || {})) {
    const p = pattern.toLowerCase();
    if (p === lower || (p.startsWith('*.') && lower.endsWith(p.slice(1)))) {
      const l = getLang(langId);
      if (l) return l;
    }
  }
  // full filename table
  if (FILENAME_TABLE[lower]) {
    const l = getLang(FILENAME_TABLE[lower]);
    if (l) return l;
  }
  // language-data filename matchers (Dockerfile, nginx.conf, Gemfile, etc.)
  for (const info of LANG_LIST) {
    if (info.desc?.filename && info.desc.filename.test(fileName)) return info;
  }
  // extension (two-part extension first: .d.ts, .test.ts not needed but check ext2 via dot count)
  const parts = lower.split('.');
  if (parts.length > 2) {
    const two = parts.slice(-2).join('.');
    const found = LANG_LIST.find((l) => l.id === two || (l.id === 'd' && two === 'd.ts'));
    if (found) return found;
  }
  const ext = parts.length > 1 ? parts[parts.length - 1] : '';
  if (ext) {
    // custom order first (log/dotenv/etc.)
    for (const l of CUSTOM_LANGS) {
      if (l.exts.includes(ext)) {
        // .conf -> properties unless nginx matcher already matched; .log -> log
        return l;
      }
    }
    for (const info of LANG_LIST) {
      if (info.exts.includes(ext)) return info;
    }
  }
  // shebang
  if (firstLine.startsWith('#!')) {
    for (const [re, id] of SHEBANG_TABLE) {
      if (re.test(firstLine)) {
        const l = getLang(id);
        if (l) return l;
      }
    }
  }
  return LANG_BY_ID.get('plaintext')!;
}

export function detectLanguageByExt(ext: string): LangInfo | undefined {
  const e = ext.toLowerCase();
  return LANG_LIST.find((l) => l.exts.includes(e));
}

const loadedSupport = new Map<string, LanguageSupport | null>();

export async function loadLanguageSupport(info: LangInfo | undefined): Promise<LanguageSupport | null> {
  if (!info) return null;
  if (loadedSupport.has(info.id)) return loadedSupport.get(info.id)!;
  let support: LanguageSupport | null = null;
  try {
    if (info.desc) {
      support = await info.desc.load();
    } else if (info.custom === 'properties' || info.custom === 'dotenv') {
      const { properties } = await import('@codemirror/legacy-modes/mode/properties');
      support = new LanguageSupport(StreamLanguage.define(properties));
    } else {
      support = null; // plain / log handled by plaintext + custom decoration
    }
  } catch {
    support = null;
  }
  loadedSupport.set(info.id, support);
  return support;
}

/** Comment tokens for toggle-line-comment when the language support lacks them. */
export function commentTokensFor(info: LangInfo | undefined, stateTokens?: { line?: string; block?: { open: string; close: string } }): { line?: string; block?: { open: string; close: string } } {
  if (stateTokens && (stateTokens.line || stateTokens.block)) return stateTokens;
  const c = info?.comment;
  if (!c) return {};
  if (c.line) return { line: c.line, block: c.block ? { open: c.block[0], close: c.block[1] } : undefined };
  if (c.block) return { block: { open: c.block[0], close: c.block[1] } };
  return {};
}

export const LANGUAGE_TABLE_FOR_MENU = LANG_LIST;
