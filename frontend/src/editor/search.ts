export interface SearchOptions {
  caseSensitive: boolean;
  wholeWord: boolean;
  regex: boolean;
}

export interface SearchMatch {
  from: number;
  to: number;
  text: string;
  groups: (string | undefined)[];
  named?: Record<string, string | undefined>;
}

export interface CompiledSearch {
  re: RegExp | null;
  error: string | null;
}

export function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function validateRegex(pattern: string): string | null {
  try {
    // eslint-disable-next-line no-new
    new RegExp(pattern, 'gm');
    return null;
  } catch (e) {
    return (e as Error).message || '无效的正则表达式';
  }
}

export function compileSearch(query: string, opts: SearchOptions): CompiledSearch {
  if (!query) return { re: null, error: null };
  let pattern = opts.regex ? query : escapeRegExp(query);
  if (opts.wholeWord) pattern = `\\b(?:${pattern})\\b`;
  try {
    const flags = 'gm' + (opts.caseSensitive ? '' : 'i');
    return { re: new RegExp(pattern, flags), error: null };
  } catch (e) {
    return { re: null, error: (e as Error).message || '无效的正则表达式' };
  }
}

/** Find all matches in `text`. Offsets are relative to the start of `text`. */
export function findMatchesInText(text: string, query: string, opts: SearchOptions, limit = 50000, offsetBase = 0, isRegexOverride?: boolean): { matches: SearchMatch[]; error: string | null; truncated: boolean } {
  const { re, error } = compileSearch(query, { ...opts, regex: isRegexOverride ?? opts.regex });
  if (error) return { matches: [], error, truncated: false };
  if (!re || !query) return { matches: [], error: null, truncated: false };
  const matches: SearchMatch[] = [];
  let truncated = false;
  let m: RegExpExecArray | null;
  let guard = 0;
  while ((m = re.exec(text)) !== null) {
    if (m[0].length === 0) {
      // zero-width match: advance one code point to avoid infinite loops
      const cp = text.codePointAt(re.lastIndex);
      re.lastIndex += cp !== undefined && cp > 0xffff ? 2 : 1;
      if (re.lastIndex > text.length) {
        // allow a final zero-width match at end previously recorded; stop
        if (m.index >= text.length) break;
      }
    }
    matches.push({
      from: offsetBase + m.index,
      to: offsetBase + m.index + m[0].length,
      text: m[0],
      groups: m.slice(1),
      named: m.groups ? { ...m.groups } : undefined,
    });
    if (matches.length >= limit) { truncated = true; break; }
    if (++guard > limit * 4 + 100000) break;
  }
  return { matches, error: null, truncated };
}

/** Find matches directly with a compiled regex (used for replace over full text). */
export function findMatchesWithRegex(text: string, re: RegExp, limit = 200000): SearchMatch[] {
  const out: SearchMatch[] = [];
  re.lastIndex = 0;
  let m: RegExpExecArray | null;
  let guard = 0;
  while ((m = re.exec(text)) !== null) {
    if (m[0].length === 0) {
      const cp = text.codePointAt(re.lastIndex);
      re.lastIndex += cp !== undefined && cp > 0xffff ? 2 : 1;
      if (re.lastIndex > text.length && m.index >= text.length) break;
    }
    out.push({ from: m.index, to: m.index + m[0].length, text: m[0], groups: m.slice(1), named: m.groups ? { ...m.groups } : undefined });
    if (out.length >= limit) break;
    if (++guard > limit * 4 + 100000) break;
  }
  return out;
}

/** Expand replacement-template escapes (\n, \t, \r, \\) and $ references (for regex mode). */
export function expandReplacement(template: string, match: SearchMatch | null, regexMode: boolean): string {
  let out = '';
  for (let i = 0; i < template.length; i++) {
    const c = template[i];
    if (c === '\\' && i + 1 < template.length) {
      const n = template[++i];
      if (n === 'n') out += '\n';
      else if (n === 't') out += '\t';
      else if (n === 'r') out += '\r';
      else if (n === '\\') out += '\\';
      else out += '\\' + n;
      continue;
    }
    if (c === '$' && regexMode && match) {
      const next = template[i + 1];
      if (next === '$') { out += '$'; i++; continue; }
      if (next === '&') { out += match.text; i++; continue; }
      if (next === '{') {
        const end = template.indexOf('}', i + 2);
        if (end > 0) {
          const name = template.slice(i + 2, end);
          out += match.named?.[name] ?? '';
          i = end;
          continue;
        }
      }
      if (next >= '0' && next <= '9') {
        let j = i + 1;
        while (j < template.length && j < i + 3 && template[j] >= '0' && template[j] <= '9') j++;
        let idx = parseInt(template.slice(i + 1, j), 10);
        if (idx >= 1 && idx <= match.groups.length) { out += match.groups[idx - 1] ?? ''; i = j - 1; continue; }
        idx = parseInt(next, 10);
        if (idx >= 1 && idx <= match.groups.length) { out += match.groups[idx - 1] ?? ''; i++; continue; }
      }
    }
    out += c;
  }
  return out;
}

/** VS Code-style preserve case transform. */
export function applyPreserveCase(matched: string, replacement: string): string {
  if (!matched || !replacement) return replacement;
  const letters = [...matched].filter((c) => /\p{L}/u.test(c));
  if (!letters.length) return replacement;
  const allUpper = letters.every((c) => c === c.toUpperCase() && c !== c.toLowerCase());
  const allLower = letters.every((c) => c === c.toLowerCase() && c !== c.toUpperCase());
  const first = letters[0];
  const firstUpper = first === first.toUpperCase() && first !== first.toLowerCase();
  if (allUpper && !allLower) return replacement.toUpperCase();
  if (allLower && !allUpper) return replacement.toLowerCase();
  if (firstUpper) {
    const chars = [...replacement];
    for (let i = 0; i < chars.length; i++) {
      if (/\p{L}/u.test(chars[i])) { chars[i] = chars[i].toUpperCase(); break; }
    }
    return chars.join('');
  }
  return replacement;
}

export interface ReplaceOutcome {
  text: string;
  count: number;
  error: string | null;
}

/** Replace all matches in `text`. */
export function replaceAllInText(text: string, query: string, templ: string, opts: SearchOptions, preserveCase: boolean): ReplaceOutcome {
  const { re, error } = compileSearch(query, opts);
  if (error) return { text, count: 0, error };
  if (!re || !query) return { text, count: 0, error: null };
  let count = 0;
  const out = text.replace(re, (...args) => {
    // args: match, p1..pn, offset, string, groups?
    const last = args[args.length - 1];
    const hasGroups = typeof last === 'object' && last !== null;
    const str = args[args.length - (hasGroups ? 2 : 1)];
    const offset = args[args.length - (hasGroups ? 3 : 2)] as number;
    const groups = args.slice(1, args.length - (hasGroups ? 3 : 2)) as (string | undefined)[];
    const matched = args[0] as string;
    count++;
    let rep = expandReplacement(templ, { from: offset, to: offset + matched.length, text: matched, groups, named: hasGroups ? (last as Record<string, string | undefined>) : undefined }, opts.regex);
    if (preserveCase) rep = applyPreserveCase(matched, rep);
    void str;
    return rep;
  });
  return { text: out, count, error: null };
}

/** Replace the n-th match (single replace). */
export function replaceOneInText(text: string, match: SearchMatch, templ: string, opts: SearchOptions, preserveCase: boolean): string {
  let rep = expandReplacement(templ, match, opts.regex);
  if (preserveCase) rep = applyPreserveCase(match.text, rep);
  return text.slice(0, match.from) + rep + text.slice(match.to);
}

/* ---------- helpers for global search highlighting ---------- */

export function highlightLine(lineText: string, column: number, endColumn: number, isRegex: boolean): { before: string; match: string; after: string } {
  const s = column < 0 ? 0 : column;
  const e = Math.max(s, endColumn);
  if (isRegex) {
    return { before: lineText.slice(0, 0), match: lineText.slice(0, endColumn >= 0 ? endColumn : lineText.length), after: lineText.slice(endColumn) };
  }
  return { before: lineText.slice(0, s), match: lineText.slice(s, e), after: lineText.slice(e) };
}
