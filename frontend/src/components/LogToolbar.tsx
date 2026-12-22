import { useEffect, useRef, useState } from 'preact/hooks';
import type { AppApi } from '../state';
import type { DocModel, LogLevelFilter } from '../model/doc';
import { Icon } from '../icons';

const LEVELS: { id: LogLevelFilter; label: string }[] = [
  { id: 'all', label: '全部' },
  { id: 'error', label: '错误' },
  { id: 'warn', label: '警告' },
  { id: 'info', label: '信息' },
  { id: 'debug', label: '调试' },
];

export function LogToolbar({ app, doc }: { app: AppApi; doc: DocModel }) {
  const init = doc.logFilter || { query: '', level: 'all' as LogLevelFilter };
  const [query, setQuery] = useState(init.query);
  const [level, setLevel] = useState<LogLevelFilter>(init.level);
  const [, bump] = useState(0);
  const lastApplied = useRef(`${init.level}\u0000${init.query}`);
  const inputRef = useRef<HTMLInputElement>(null);

  const ctrl = () => {
    const c = app.getController(doc.key);
    return c && !c.destroyed ? c : null;
  };

  const apply = (rawQuery: string, lv: LogLevelFilter) => {
    const q = rawQuery.trim();
    const sig = `${lv}\u0000${q}`;
    const cfg = q || lv !== 'all' ? { query: q, level: lv } : undefined;
    doc.logFilter = cfg;
    if (sig !== lastApplied.current) {
      lastApplied.current = sig;
      const c = ctrl();
      if (c) c.setLogFilter(cfg ?? null);
    }
    bump((v) => v + 1);
  };

  useEffect(() => {
    const c = ctrl();
    if (c && doc.logFilter) c.setLogFilter(doc.logFilter);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [doc.key]);

  const firstQuery = useRef(true);
  useEffect(() => {
    if (firstQuery.current) { firstQuery.current = false; return; }
    const t = window.setTimeout(() => apply(query, level), 110);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query]);

  const step = (delta: number) => {
    const c = ctrl();
    if (c) c.stepLogFilter(delta);
    bump((v) => v + 1);
  };

  const clear = () => {
    setQuery('');
    setLevel('all');
    apply('', 'all');
    inputRef.current?.focus();
  };

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      step(e.shiftKey ? -1 : 1);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      clear();
      inputRef.current?.blur();
    }
  };

  const c = ctrl();
  const fstate = c ? c.getLogFilter() : null;
  const active = query.trim().length > 0 || level !== 'all';
  const matchCount = fstate?.lines.length ?? 0;
  const curIdx = fstate?.current ?? -1;
  const totalLines = c ? c.view.state.doc.lines : (fstate?.total || doc.text.split('\n').length);

  return (
    <div class="log-bar" role="toolbar" aria-label="日志过滤工具栏">
      <span class="log-bar-label"><Icon name="list" size={13} /> 日志</span>
      <div class="log-filter-box">
        <Icon name="search" size={12} />
        <input ref={inputRef} class="log-filter-input" type="text" spellcheck={false} autocomplete="off"
          placeholder="过滤关键词（Enter 下一个 / Shift+Enter 上一个）" value={query}
          aria-label="日志过滤关键词"
          onInput={(e) => setQuery((e.currentTarget as HTMLInputElement).value)}
          onKeyDown={onKeyDown} />
      </div>
      <div class="log-levels" role="group" aria-label="按日志级别过滤">
        {LEVELS.map((l) => (
          <button key={l.id} type="button" class={`log-level-btn lv-${l.id}${level === l.id ? ' on' : ''}`}
            aria-pressed={level === l.id}
            onClick={() => { setLevel(l.id); apply(query, l.id); }}>
            {l.label}
          </button>
        ))}
      </div>
      <span class={`log-count${active && matchCount === 0 ? ' none' : ''}`}>
        {active
          ? matchCount
            ? `匹配 ${matchCount} 行${fstate?.truncated ? '+' : ''}${curIdx >= 0 ? ` · ${curIdx + 1}/${matchCount}` : ''}`
            : `无匹配${fstate?.truncated ? '（仅扫描前 8 MB）' : ''}`
          : `共 ${totalLines.toLocaleString()} 行`}
      </span>
      <button type="button" class="ibtn" title="上一处匹配 (Shift+Enter)" disabled={!matchCount} onClick={() => step(-1)}><Icon name="prev" size={13} /></button>
      <button type="button" class="ibtn" title="下一处匹配 (Enter)" disabled={!matchCount} onClick={() => step(1)}><Icon name="next" size={13} /></button>
      {active && (
        <button type="button" class="ibtn" title="清除过滤" onClick={clear}><Icon name="close" size={13} /></button>
      )}
      <button type="button" class="ibtn log-bar-close" title="隐藏日志过滤栏" aria-label="隐藏日志过滤栏"
        onClick={() => { doc.logBarHidden = true; app.force(); }}><Icon name="close" size={13} /></button>
    </div>
  );
}
