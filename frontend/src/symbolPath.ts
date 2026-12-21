export interface SymbolCrumb { label: string; line: number }

function indentOf(line: string, tabSize: number): number {
  let n = 0;
  for (const ch of line) {
    if (ch === ' ') n++;
    else if (ch === '\t') n += Math.max(1, tabSize);
    else break;
  }
  return n;
}

const CONTROL = new Set(['if', 'for', 'while', 'switch', 'catch', 'with', 'else', 'do', 'try', 'finally', 'return', 'function', 'synchronized', 'foreach', 'using', 'lock', 'match', 'when', 'typeof', 'sizeof']);

const DECL_RES: RegExp[] = [
  /^\s*(?:export\s+)?(?:default\s+)?(?:declare\s+)?(?:async\s+)?(?:abstract\s+)?(?:public\s+|private\s+|protected\s+|static\s+|virtual\s+|inline\s+|override\s+|sealed\s+)*(?:function\*?|class|interface|type|enum|namespace|module|struct|trait|impl|protocol|extension|record|union)\s+([A-Za-z_$][\w$]*)/,
  /^\s*(?:pub(?:\([^)]*\))?\s+)?(?:async\s+)?(?:unsafe\s+)?(?:const\s+)?fn\s+([A-Za-z_][\w]*)/,
  /^\s*(?:async\s+)?def\s+([A-Za-z_][\w]*)/,
  /^\s*(?:public\s+|private\s+|protected\s+|static\s+|async\s+)?func\s+(?:\([^)]*\)\s*)?([A-Za-z_][\w]*)/,
  /^\s*(?:export\s+)?(?:default\s+)?(?:async\s+)?(?:const|let|var|val)\s+([A-Za-z_$][\w$]*)\s*(?::[^=]+)?=\s*(?:async\s*)?(?:function\b|\([^)]*\)\s*(?::[^=]+)?=>|[A-Za-z_$][\w$]*\s*=>|class\b)/,
  /^\s*(?:public\s+|private\s+|protected\s+|static\s+|async\s+|override\s+|virtual\s+|abstract\s+|inline\s+|readonly\s+|get\s+|set\s+|\*)*\s*([A-Za-z_$][\w$]*)\s*\([^;{}]*\)\s*(?::\s*[^{};]+)?\{\s*$/,
  /^\s*([A-Za-z_$][\w$]*)\s*:\s*(?:async\s*)?(?:function\b|\([^)]*\)\s*(?::[^=]+)?=>|[A-Za-z_$][\w$]*\s*=>)/,
];

function declName(line: string, cssLike: boolean): string | null {
  const t = line.trim();
  if (!t) return null;
  if (t.startsWith('//') || t.startsWith('/*') || t.startsWith('*') || t.startsWith('<!--')) return null;
  if (cssLike) {
    const m = /^([.#@][\w-]+(?:\s*[>+~]\s*[.#\w-]+)*|@[\w-]+)\s*(?:\([^)]*\))?\s*\{/.exec(t);
    return m ? m[1].trim() : null;
  }
  for (let i = 0; i < DECL_RES.length; i++) {
    const m = DECL_RES[i].exec(line);
    if (!m) continue;
    const name = m[1];
    if (!name) continue;
    if (i >= DECL_RES.length - 2 && CONTROL.has(name)) continue;
    return name;
  }
  return null;
}

function cleanHeading(s: string): string {
  return s
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/<[^>]+>/g, '')
    .replace(/[*_`~]/g, '')
    .replace(/\s+/g, ' ')
    .trim() || s.trim();
}

function markdownCrumbs(lines: string[], cursorLine: number): SymbolCrumb[] {
  const stack: { level: number; label: string; line: number }[] = [];
  let start = 0;
  if (lines[0]?.trim() === '---') {
    for (let j = 1; j < Math.min(lines.length, 200); j++) {
      if (/^(---|\.\.\.)\s*$/.test(lines[j])) { start = j + 1; break; }
    }
  }
  let fence: { ch: string; len: number } | null = null;
  const limit = Math.min(lines.length, cursorLine);
  const push = (level: number, text: string, line: number) => {
    while (stack.length && stack[stack.length - 1].level >= level) stack.pop();
    stack.push({ level, label: cleanHeading(text), line });
  };
  for (let i = start; i < limit; i++) {
    const line = lines[i];
    if (fence) {
      const fm = /^ {0,3}(`{3,}|~{3,})/.exec(line);
      if (fm && fm[1][0] === fence.ch && fm[1].length >= fence.len) fence = null;
      continue;
    }
    const open = /^ {0,3}(`{3,}|~{3,})/.exec(line);
    if (open) { fence = { ch: open[1][0], len: open[1].length }; continue; }
    const atx = /^( {0,3})(#{1,6})(?:[ \t]+(.*?))?[ \t]*$/.exec(line);
    if (atx) {
      push(atx[2].length, (atx[3] || '').replace(/[ \t]+#+[ \t]*$/, ''), i + 1);
      continue;
    }
    if (line.trim() && i + 1 < lines.length && /^ {0,3}(=+|-+)\s*$/.test(lines[i + 1]) &&
      !/^ {0,3}(>|[-*+]\s|\d+[.)]\s|#|`{3}|~{3}|\|)/.test(line)) {
      push(lines[i + 1].trim()[0] === '=' ? 1 : 2, line, i + 1);
      i++;
    }
  }
  return stack.map((h) => ({ label: h.label, line: h.line }));
}

/** Compute a lightweight symbol path (heading chain / enclosing function-class chain) at a 1-based line. */
export function symbolPathAt(text: string, lang: { id: string; format?: string } | null | undefined, line: number, tabSize = 4): SymbolCrumb[] {
  if (!text || !lang) return [];
  const lines = text.split('\n');
  const total = lines.length;
  const cur = Math.max(1, Math.min(total, line || 1));
  if (lang.id === 'markdown') return markdownCrumbs(lines, cur);
  if (['plaintext', 'csv', 'tsv', 'diff', 'json', 'yaml', 'log'].includes(lang.id) || lang.format === 'json' || lang.format === 'yaml') return [];
  const cssLike = ['css', 'scss', 'less', 'sass'].includes(lang.id);
  const stack: { label: string; line: number; indent: number }[] = [];
  for (let i = 0; i < cur - 1; i++) {
    const l = lines[i];
    if (!l.trim()) continue;
    const ind = indentOf(l, tabSize);
    while (stack.length && ind <= stack[stack.length - 1].indent) stack.pop();
    const name = declName(l, cssLike);
    if (name) stack.push({ label: name, line: i + 1, indent: ind });
  }
  const curLine = lines[cur - 1] || '';
  if (curLine.trim()) {
    const ind = indentOf(curLine, tabSize);
    while (stack.length && ind <= stack[stack.length - 1].indent) stack.pop();
    const name = declName(curLine, cssLike);
    if (name) stack.push({ label: name, line: cur, indent: ind });
  }
  // de-duplicate adjacent repeats
  const out: SymbolCrumb[] = [];
  for (const s of stack) {
    if (out.length && out[out.length - 1].label === s.label) continue;
    out.push({ label: s.label, line: s.line });
  }
  return out;
}
