// Maps the editor's internal language ids (see editor/languages.ts) to VS Code language ids,
// which is what file icon themes key their `languageIds` table on.
import { detectLanguage } from '../editor/languages';

const ALIASES: Record<string, string[]> = {
  'c++': ['cpp'],
  'c#': ['csharp'],
  'f#': ['fsharp'],
  'objective-c++': ['objective-cpp'],
  jsx: ['javascriptreact', 'jsx'],
  tsx: ['typescriptreact', 'tsx'],
  shell: ['shellscript', 'shell', 'bash'],
  'vb.net': ['vb'],
  protobuf: ['proto', 'proto3', 'protobuf'],
  latex: ['latex', 'tex'],
  stex: ['latex', 'tex'],
  'json-ld': ['jsonld', 'json-ld', 'json'],
  dotenv: ['dotenv', 'env'],
  tsv: ['tsv', 'csv'],
  'properties-files': ['properties', 'ini'],
  'mariadb-sql': ['sql'],
  'ms-sql': ['sql'],
  mysql: ['sql'],
  sqlite: ['sql'],
  solr: ['sql'],
  postgresql: ['pgsql', 'sql'],
  plsql: ['plsql', 'sql'],
  'common-lisp': ['lisp', 'common-lisp'],
  'closure-stylesheets-gss': ['gss'],
  gherkin: ['gherkin', 'cucumber', 'feature'],
  mathematica: ['wolfram', 'mathematica'],
  octave: ['matlab', 'octave'],
  'angular-template': ['ng-template', 'html'],
  'web-idl': ['webidl'],
  spreadsheet: ['csv', 'excel'],
  'tiki-wiki': ['tiki'],
  'ttcn-cfg': ['ttcn-cfg', 'ttcn'],
  'rpm-spec': ['rpm-spec', 'spec'],
  cluster: ['clusters'],
};

// Extensions where our CodeMirror-based detection disagrees with VS Code (or has no language).
const EXT_OVERRIDES: Record<string, string[]> = {
  svg: ['svg', 'xml'],
  zsh: ['shellscript'],
  fish: ['shellscript', 'fish'],
  bash: ['shellscript'],
  bat: ['bat'],
  cmd: ['bat'],
  ps1: ['powershell'],
  psm1: ['powershell'],
  psd1: ['powershell'],
  svelte: ['svelte'],
  astro: ['astro'],
  mdx: ['mdx', 'markdown'],
  zig: ['zig'],
  nim: ['nim'],
  gleam: ['gleam'],
  ex: ['elixir'],
  exs: ['elixir'],
  eex: ['elixir'],
  heex: ['elixir'],
  tf: ['terraform'],
  tfvars: ['terraform'],
  hcl: ['hcl'],
  kt: ['kotlin'],
  kts: ['kotlin'],
  gradle: ['groovy'],
  hbs: ['handlebars', 'html'],
  mustache: ['handlebars', 'html'],
  m: ['objective-c'],
  mm: ['objective-cpp'],
  v: ['verilog'],
  sv: ['systemverilog'],
  svh: ['systemverilog'],
  fsx: ['fsharp'],
  fsi: ['fsharp'],
  proto: ['proto'],
  vb: ['vb', 'vbnet'],
  vbs: ['vbscript'],
  r: ['r'],
  jl: ['julia'],
  lua: ['lua'],
  cs: ['csharp'],
  rs: ['rust'],
  rb: ['ruby'],
  rsx: ['rust'],
  prisma: ['prisma'],
  sol: ['solidity'],
  nix: ['nix'],
  graphql: ['graphql'],
  gql: ['graphql'],
  dockerignore: ['ignore', 'dockerignore'],
};

function propertiesCandidates(lower: string): string[] {
  const base = lower.slice(lower.lastIndexOf('/') + 1);
  if (base === '.editorconfig' || base.endsWith('.editorconfig')) return ['editorconfig', 'properties', 'ini'];
  if (/^\.(gitignore|gitattributes|npmignore|dockerignore|eslintignore|prettierignore|hgignore)$/.test(base)) return ['ignore', 'gitignore', 'properties', 'ini'];
  if (base === 'hosts') return ['hosts', 'properties', 'ini'];
  if (base.endsWith('.properties')) return ['properties', 'ini'];
  if (base.endsWith('.ini') || base.endsWith('.cfg') || base.endsWith('.conf')) return ['ini', 'properties'];
  return ['properties', 'ini'];
}

const cache = new Map<string, string[]>();

/** Candidate VS Code language ids for a file (first one a theme defines wins). */
export function vsLangCandidates(name: string, internalId?: string): string[] {
  const lower = name.toLowerCase();
  const key = lower + '\0' + (internalId || '');
  const hit = cache.get(key);
  if (hit) return hit;
  const res = compute(lower, internalId);
  if (cache.size > 4000) cache.clear();
  cache.set(key, res);
  return res;
}

const NAME_LANG: [RegExp, string[]][] = [
  [/^(gnu)?makefile$|\.mk$/i, ['makefile']],
  [/^requirements.*\.txt$/i, ['pip-requirements']],
  [/^dockerfile$|^containerfile$/i, ['dockerfile']],
  [/^cmakelists\.txt$/i, ['cmake']],
  [/^jenkinsfile$/i, ['groovy']],
  [/^caddyfile$/i, ['caddyfile']],
  [/^justfile$/i, ['just']],
  [/^\.(bash|zsh|ksh|profile|bashrc|zshrc|bash_profile|zprofile)$/i, ['shellscript']],
  [/^\.(gitignore|gitattributes|dockerignore|npmignore|eslintignore|prettierignore)$/i, ['ignore', 'gitignore']],
  [/^\.editorconfig$/i, ['editorconfig', 'properties']],
];

function compute(lower: string, internalId?: string): string[] {
  const base = lower.slice(lower.lastIndexOf('/') + 1);
  const dot = base.lastIndexOf('.');
  const ext = dot > 0 ? base.slice(dot + 1) : '';
  if (internalId && internalId !== 'plaintext') {
    if (internalId === 'properties' || internalId === 'properties-files') return propertiesCandidates(lower);
    return ALIASES[internalId] || [internalId];
  }
  const nameHit = NAME_LANG.find(([re]) => re.test(base));
  if (nameHit) return nameHit[1];
  if (base === '.env' || base.startsWith('.env.') || base.endsWith('.env')) return ['dotenv', 'env'];
  const ov = EXT_OVERRIDES[ext];
  if (ov) return ov;
  const info = detectLanguage(lower);
  if (info.id === 'plaintext') return ext === 'txt' || ext === 'text' ? ['plaintext', 'text'] : [];
  if (info.id === 'properties' || info.id === 'properties-files') return propertiesCandidates(lower);
  return ALIASES[info.id] || [info.id];
}
