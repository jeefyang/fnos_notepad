import { basename, dirname } from './util';

export interface BatchRenameOpts {
  mode: 'replace' | 'template';
  find: string;
  replace: string;
  regex: boolean;
  caseSensitive: boolean;
  template: string;
  start: number;
  pad: number;
}

export type BatchRenameStatus = 'ok' | 'unchanged' | 'invalid' | 'duplicate' | 'conflict' | 'empty';

export interface BatchRenameRow {
  path: string;
  dir: string;
  oldName: string;
  newName: string;
  status: BatchRenameStatus;
  message: string;
}

export interface BatchRenamePlan {
  rows: BatchRenameRow[];
  error: string | null;
  okCount: number;
  hasErrors: boolean;
}

export interface BatchConvertOpts {
  encoding: string | null;
  eol: import('./types').Eol | null;
  bom: 'keep' | 'yes' | 'no';
}

export interface BatchConvertItem {
  path: string;
  name: string;
  status: 'ok' | 'skipped' | 'failed';
  message: string;
}

export function validateBatchName(name: string): string | null {
  const n = name.trim();
  if (!n) return '名称不能为空';
  if (n === '.' || n === '..') return '名称无效';
  if (/[\/\\:*?"<>|]/.test(n)) return '名称不能包含 / \\ : * ? " < > |';
  if (n.length > 255) return '名称过长';
  if (name !== n) return '名称首尾不能有空白';
  return null;
}

function splitFileName(name: string): { stem: string; ext: string } {
  const i = name.lastIndexOf('.');
  if (i > 0) return { stem: name.slice(0, i), ext: name.slice(i) };
  return { stem: name, ext: '' };
}

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function computeBatchRename(paths: string[], opts: BatchRenameOpts, existingByDir?: Map<string, string[]>): BatchRenamePlan {
  let regex: RegExp | null = null;
  let error: string | null = null;
  if (opts.mode === 'replace' && opts.regex && opts.find) {
    try { regex = new RegExp(opts.find, opts.caseSensitive ? 'g' : 'gi'); }
    catch (e) { error = `正则表达式无效：${(e as Error).message}`; }
  }
  const start = Number.isFinite(opts.start) ? Math.trunc(opts.start) : 1;
  const pad = Math.max(1, Math.min(8, Math.trunc(opts.pad) || 1));
  const rows: BatchRenameRow[] = paths.map((path, index) => {
    const dir = dirname(path);
    const oldName = basename(path);
    let newName = oldName;
    if (!error) {
      if (opts.mode === 'replace') {
        if (opts.find) {
          if (regex) {
            newName = oldName.replace(regex, opts.replace);
          } else if (opts.caseSensitive) {
            newName = oldName.split(opts.find).join(opts.replace);
          } else {
            newName = oldName.replace(new RegExp(escapeRegExp(opts.find), 'gi'), () => opts.replace);
          }
        }
      } else {
        const { stem, ext } = splitFileName(oldName);
        const num = String(start + index).padStart(pad, '0');
        newName = opts.template
          .replace(/\{name\}/g, stem)
          .replace(/\{ext\}/g, ext)
          .replace(/\{n\}/g, num);
      }
    }
    return { path, dir, oldName, newName, status: 'ok', message: '' };
  });
  if (error) {
    return { rows: rows.map((r) => ({ ...r, status: 'invalid', message: '—' })), error, okCount: 0, hasErrors: true };
  }

  // names that are actually moving away (an unchanged selected row still occupies its name)
  const movingOld = new Map<string, Set<string>>();
  for (const r of rows) {
    if (r.newName !== r.oldName) {
      let s = movingOld.get(r.dir);
      if (!s) { s = new Set(); movingOld.set(r.dir, s); }
      s.add(r.oldName);
    }
  }
  const targetCounts = new Map<string, number>();
  for (const r of rows) {
    if (r.newName !== r.oldName) {
      const k = r.dir + '\0' + r.newName;
      targetCounts.set(k, (targetCounts.get(k) || 0) + 1);
    }
  }
  for (const r of rows) {
    if (!r.newName) { r.status = 'empty'; r.message = '新名称为空'; continue; }
    const invalid = validateBatchName(r.newName);
    if (invalid) { r.status = 'invalid'; r.message = invalid; continue; }
    if (r.newName === r.oldName) { r.status = 'unchanged'; r.message = '不变'; continue; }
    if ((targetCounts.get(r.dir + '\0' + r.newName) || 0) > 1) {
      r.status = 'duplicate'; r.message = '与本次重命名中的其他项重名'; continue;
    }
    const moving = movingOld.get(r.dir) || new Set<string>();
    const siblings = existingByDir?.get(r.dir);
    if (siblings && siblings.some((n) => n === r.newName && !moving.has(n))) {
      r.status = 'conflict'; r.message = '目录中已存在同名项'; continue;
    }
  }
  const okCount = rows.filter((r) => r.status === 'ok').length;
  const hasErrors = rows.some((r) => r.status === 'invalid' || r.status === 'duplicate' || r.status === 'conflict' || r.status === 'empty');
  return { rows, error: null, okCount, hasErrors };
}
