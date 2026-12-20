export type FormatLang = 'json' | 'yaml' | 'xml' | 'sql';

export interface FormatOptions {
  tabSize: number;
  insertSpaces: boolean;
  languageId?: string;
}

export interface TextDiagnostic {
  line: number;   // 1-based
  column: number; // 1-based
  message: string;
  severity: 'error' | 'warning';
}

function offsetToLineCol(text: string, offset: number): { line: number; column: number } {
  const pos = Math.max(0, Math.min(text.length, offset));
  let line = 1;
  let last = -1;
  for (let i = 0; i < pos; i++) {
    if (text.charCodeAt(i) === 10) { line++; last = i; }
  }
  return { line, column: pos - last };
}

export function positionFromError(text: string, err: unknown): { line: number; column: number; message: string } {
  const msg = err instanceof Error ? err.message : String(err);
  let line = 1, column = 1;
  let m = /line (\d+) column (\d+)/i.exec(msg);
  if (m) { line = Number(m[1]); column = Number(m[2]); }
  else {
    m = /position (\d+)/i.exec(msg);
    if (m) { const p = offsetToLineCol(text, Number(m[1])); line = p.line; column = p.column; }
    else if (/end of JSON input|Unexpected end/i.test(msg)) {
      const p = offsetToLineCol(text, text.length); line = p.line; column = p.column;
    }
  }
  return { line, column, message: msg.replace(/^JSON\.parse: /, '') };
}

export function validateJson(text: string): TextDiagnostic[] {
  if (!text.trim()) return [];
  try {
    JSON.parse(text);
    return [];
  } catch (e) {
    const p = positionFromError(text, e);
    return [{ line: p.line, column: p.column, message: p.message, severity: 'error' }];
  }
}

export async function validateYaml(text: string): Promise<TextDiagnostic[]> {
  if (!text.trim()) return [];
  try {
    const YAML = await import('yaml');
    const doc = YAML.parseDocument(text);
    const out: TextDiagnostic[] = [];
    for (const err of doc.errors) {
      const lp = (err as any).linePos && (err as any).linePos[0];
      out.push({ line: lp?.line || 1, column: lp?.col || 1, message: err.message, severity: 'error' });
    }
    for (const w of doc.warnings) {
      const lp = (w as any).linePos && (w as any).linePos[0];
      out.push({ line: lp?.line || 1, column: lp?.col || 1, message: w.message, severity: 'warning' });
    }
    return out.slice(0, 50);
  } catch (e) {
    return [{ line: 1, column: 1, message: (e as Error).message || String(e), severity: 'error' }];
  }
}

export async function validateXml(text: string): Promise<TextDiagnostic[]> {
  if (!text.trim()) return [];
  try {
    const { XMLValidator } = await import('fast-xml-parser');
    const res: any = XMLValidator.validate(text, { allowBooleanAttributes: true });
    if (res === true) return [];
    const err = res?.err;
    return [{ line: err?.line || 1, column: err?.col || 1, message: err?.msg || 'XML 格式错误', severity: 'error' }];
  } catch (e) {
    return [{ line: 1, column: 1, message: (e as Error).message || String(e), severity: 'error' }];
  }
}

export async function validateText(lang: FormatLang | undefined, text: string): Promise<TextDiagnostic[]> {
  if (!lang) return [];
  try {
    if (lang === 'json') return validateJson(text);
    if (lang === 'yaml') return await validateYaml(text);
    if (lang === 'xml') return await validateXml(text);
    return [];
  } catch {
    return [];
  }
}

export async function formatText(lang: FormatLang, text: string, opts: FormatOptions): Promise<{ ok: boolean; text?: string; error?: string }> {
  const indent = opts.insertSpaces ? ' '.repeat(opts.tabSize) : '\t';
  try {
    if (lang === 'json') {
      if (!text.trim()) return { ok: true, text };
      const parsed = JSON.parse(text);
      return { ok: true, text: JSON.stringify(parsed, null, indent) + '\n' };
    }
    if (lang === 'yaml') {
      const YAML = await import('yaml');
      const doc = YAML.parseDocument(text);
      if (doc.errors.length) return { ok: false, error: doc.errors[0].message };
      return { ok: true, text: doc.toString({ indent: opts.insertSpaces ? opts.tabSize : 2, lineWidth: 0 }) };
    }
    if (lang === 'xml') {
      const { XMLParser, XMLBuilder } = await import('fast-xml-parser');
      const parser = new XMLParser({
        preserveOrder: true,
        ignoreAttributes: false,
        attributeNamePrefix: '@_',
        textNodeName: '#text',
        trimValues: false,
        parseTagValue: false,
        parseAttributeValue: false,
        commentPropName: '#comment',
        cdataPropName: '#cdata',
        processEntities: true,
        htmlEntities: false,
      });
      const nodes = parser.parse(text);
      const builder = new XMLBuilder({
        preserveOrder: true,
        ignoreAttributes: false,
        attributeNamePrefix: '@_',
        textNodeName: '#text',
        commentPropName: '#comment',
        cdataPropName: '#cdata',
        format: true,
        indentBy: indent,
        suppressEmptyNode: false,
        processEntities: true,
      });
      return { ok: true, text: builder.build(nodes).trim() + '\n' };
    }
    if (lang === 'sql') {
      const mod: any = await import('sql-formatter');
      const format = mod.format || mod.default?.format;
      const language = sqlDialect(opts.languageId);
      return {
        ok: true,
        text: format(text, { language, tabWidth: opts.tabSize, useTabs: !opts.insertSpaces, keywordCase: 'upper', linesBetweenQueries: 1 }) + '\n',
      };
    }
  } catch (e) {
    return { ok: false, error: (e as Error).message || String(e) };
  }
  return { ok: false, error: '当前语言不支持格式化' };
}

function sqlDialect(langId?: string): string {
  switch (langId) {
    case 'mysql':
    case 'mariadb-sql': return 'mysql';
    case 'pgsql':
    case 'postgresql': return 'postgresql';
    case 'sqlite': return 'sqlite';
    case 'plsql': return 'plsql';
    case 'ms-sql': return 'transactsql';
    case 'solr': return 'sql';
    default: return 'sql';
  }
}

export async function minifyJson(text: string): Promise<{ ok: boolean; text?: string; error?: string }> {
  try {
    return { ok: true, text: JSON.stringify(JSON.parse(text)) };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}
