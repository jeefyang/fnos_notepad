import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';
import type { AppApi } from '../state';
import type { Entry } from '../types';
import type { CtxMenuItem } from '../commands';
import { FileIcon, Icon } from '../icons';
import { basename, dirname, fmtDateTime, fmtBytes, isInside, matchFilter, placeFloatingByAnchor } from '../util';
import { on as busOn } from '../bus';
import { PickerPopover } from './common';

const TREE_INDENTS = [8, 20, 32, 44, 56, 61, 66, 71, 76];
const ROW_H = 25;
const indentX = (depth: number) => TREE_INDENTS[Math.min(depth, TREE_INDENTS.length - 1)];
const guideXs = (depth: number) => {
  const out: number[] = [];
  for (let k = 1; k < depth; k++) out.push(indentX(k) + 7);
  return out;
};

interface Row {
  path: string;
  entry: Entry;
  chain: Entry[];
  depth: number;
  isDir: boolean;
  expanded: boolean;
  headPath: string;
}

function InlineInput({ initial, selectStem, onCommit, onCancel }: {
  initial: string; selectStem?: boolean; onCommit: (v: string) => Promise<boolean> | boolean; onCancel: () => void;
}) {
  const ref = useRef<HTMLInputElement>(null);
  const finished = useRef(false);
  const busy = useRef(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.focus();
    if (selectStem) {
      const i = initial.lastIndexOf('.');
      if (i > 0) el.setSelectionRange(0, i); else el.select();
    } else el.select();
  }, []);
  const submit = async () => {
    if (busy.current || finished.current) return;
    busy.current = true;
    const v = ref.current?.value ?? initial;
    const ok = await onCommit(v);
    busy.current = false;
    if (ok) finished.current = true;
    else { const el = ref.current; if (el) { el.focus(); el.select(); } }
  };
  return (
    <input ref={ref} class="tname-input" value={initial} spellcheck={false} autocomplete="off"
      onClick={(e) => e.stopPropagation()} onDblClick={(e) => e.stopPropagation()} onMouseDown={(e) => e.stopPropagation()}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === 'Enter') { e.preventDefault(); void submit(); }
        else if (e.key === 'Escape') { e.preventDefault(); finished.current = true; onCancel(); }
      }}
      onBlur={() => { if (finished.current) return; if (busy.current) return; void submit().then(() => { if (!finished.current) { /* keep */ } }); }}
    />
  );
}

export function Explorer({ app }: { app: AppApi }) {
  const S = app.S;
  const treeRef = useRef<HTMLDivElement>(null);
  const [scrollTop, setScrollTop] = useState(S.treeScrollTop || 0);
  const [viewH, setViewH] = useState(600);
  const [dropTarget, setDropTarget] = useState<string | null>(null);
  const [dragPaths, setDragPaths] = useState<string[] | null>(null);
  const [rootPop, setRootPop] = useState(false);
  const [rootPos, setRootPos] = useState<{ x: number; y: number; flipX: boolean; flipY: boolean } | null>(null);
  const rootBtnRef = useRef<HTMLButtonElement>(null);
  const rootPopRef = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (!rootPop) { setRootPos(null); return; }
    const update = () => {
      const btn = rootBtnRef.current; const pop = rootPopRef.current;
      if (!btn || !pop) return;
      const br = btn.getBoundingClientRect();
      const pr = pop.getBoundingClientRect();
      setRootPos(placeFloatingByAnchor(br, pr.width, pr.height, 'below', { align: 'start', gap: 4, margin: 8 }));
    };
    update();
    window.addEventListener('resize', update);
    return () => window.removeEventListener('resize', update);
  }, [rootPop]);
  const filterRef = useRef<HTMLInputElement>(null);
  const revealPathRef = useRef<string | null>(null);
  const rafRef = useRef(0);

  const filter = S.treeFilter.trim();
  const root = S.treeRoot;

  /** Build compact chain for a dir entry, using already-loaded lists. */
  const chainFor = (entry: Entry): Entry[] => {
    const chain: Entry[] = [entry];
    let cur = entry;
    while (chain.length < 12) {
      const list = S.tree.get(cur.path);
      if (!list || list.length !== 1) break;
      const only = list[0];
      if (only.kind !== 'dir') break;
      chain.push(only);
      cur = only;
    }
    return chain;
  };

  const rows = useMemo<Row[]>(() => {
    const out: Row[] = [];
    if (filter) {
      const walk = (dir: string, depth: number): Row[] => {
        const list = S.tree.get(dir);
        if (!list) return [];
        const acc: Row[] = [];
        for (const e of list) {
          if (e.kind === 'dir') {
            const kids = walk(e.path, depth + 1);
            if (matchFilter(e.name, filter) || kids.length) {
              const chain = chainFor(e);
              const leaf = chain[chain.length - 1];
              acc.push({ path: leaf.path, entry: leaf, chain, depth, isDir: true, expanded: true, headPath: chain[0].path });
              if (kids.length && S.treeLoaded.has(leaf.path)) acc.push(...kids);
            }
          } else if (matchFilter(e.name, filter)) {
            acc.push({ path: e.path, entry: e, chain: [e], depth, isDir: false, expanded: false, headPath: e.path });
          }
        }
        return acc;
      };
      out.push(...walk(root, 0));
      return out;
    }
    const walk = (dir: string, depth: number) => {
      const list = S.tree.get(dir);
      if (!list) return;
      for (const e of list) {
        if (e.kind === 'dir') {
          const chain = chainFor(e);
          const leaf = chain[chain.length - 1];
          const head = chain[0].path;
          const expanded = S.treeExpanded.has(head) || S.treeExpanded.has(leaf.path);
          out.push({ path: leaf.path, entry: leaf, chain, depth, isDir: true, expanded, headPath: head });
          if (expanded) walk(leaf.path, depth + 1);
        } else {
          out.push({ path: e.path, entry: e, chain: [e], depth, isDir: false, expanded: false, headPath: e.path });
        }
      }
    };
    walk(root, 0);
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [S.treeTick, root, filter, S.treeExpanded, S.tree, S.settings.showHidden, S.settings.treeSort, S.settings.foldersFirst]);

  /* ---------- virtualization (only for very large listings) ---------- */
  const virtual = rows.length > 400;
  const startIdx = virtual ? Math.max(0, Math.floor(scrollTop / ROW_H) - 8) : 0;
  const endIdx = virtual ? Math.min(rows.length, Math.ceil((scrollTop + viewH) / ROW_H) + 8) : rows.length;

  useEffect(() => {
    const el = treeRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setViewH(el.clientHeight));
    ro.observe(el);
    setViewH(el.clientHeight);
    // restore scroll from session
    if (S.treeScrollTop) el.scrollTop = S.treeScrollTop;
    if (S.treeScrollLeft) el.scrollLeft = S.treeScrollLeft;
    return () => ro.disconnect();
  }, []);

  /* ---------- reveal / scroll helpers ---------- */
  const scrollRowIntoView = (path: string) => {
    const el = treeRef.current;
    if (!el) return false;
    const row = [...el.querySelectorAll<HTMLElement>('.trow[data-path]')].find((r) => r.dataset.path === path);
    if (!row) return false;
    const er = el.getBoundingClientRect();
    const rr = row.getBoundingClientRect();
    const padY = 6;
    if (rr.top < er.top + padY) el.scrollTop += rr.top - er.top - padY;
    else if (rr.bottom > er.top + el.clientHeight - padY) el.scrollTop += rr.bottom - er.top - el.clientHeight + padY;
    const nameEl = (row.querySelector('.tname') as HTMLElement | null) || row;
    const nr = nameEl.getBoundingClientRect();
    const padX = 10;
    const avail = el.clientWidth - padX * 2;
    if (nr.width > avail) el.scrollLeft += nr.left - er.left - padX;
    else if (nr.right > er.left + el.clientWidth - padX) el.scrollLeft += nr.right - (er.left + el.clientWidth - padX);
    else if (nr.left < er.left + padX) el.scrollLeft += nr.left - (er.left + padX);
    el.scrollLeft = Math.max(0, el.scrollLeft);
    if (virtual) setScrollTop(el.scrollTop);
    return true;
  };

  useEffect(() => {
    const un1 = busOn('tree-reveal', (path: string) => {
      revealPathRef.current = path;
      // if virtualized, jump scroll roughly to the row index
      const idx = rows.findIndex((r) => r.path === path || r.chain.some((c) => c.path === path));
      const el = treeRef.current;
      if (el && idx >= 0 && virtual) {
        el.scrollTop = Math.max(0, idx * ROW_H - el.clientHeight / 2);
        setScrollTop(el.scrollTop);
      }
      window.requestAnimationFrame(() => {
        if (!scrollRowIntoView(path)) {
          // row might not be rendered yet; try again after a tick
          window.setTimeout(() => scrollRowIntoView(path), 60);
        }
      });
    });
    const un2 = busOn('tree-ensure-visible', (path: string) => {
      window.requestAnimationFrame(() => { scrollRowIntoView(path); });
      window.setTimeout(() => scrollRowIntoView(path), 80);
    });
    const un3 = busOn('tree-focus', () => { treeRef.current?.focus(); });
    return () => { un1(); un2(); un3(); };
  }, [rows.length, virtual]);

  /* ---------- actions ---------- */
  const select = (path: string, e: MouseEvent | KeyboardEvent) => {
    const mod = e.ctrlKey || e.metaKey;
    if (e.shiftKey && S.treeAnchor) {
      const a = rows.findIndex((r) => r.path === S.treeAnchor);
      const b = rows.findIndex((r) => r.path === path);
      if (a >= 0 && b >= 0) {
        const [lo, hi] = a < b ? [a, b] : [b, a];
        S.treeSelected = new Set(rows.slice(lo, hi + 1).map((r) => r.path));
        app.force();
        return;
      }
    }
    if (mod) {
      if (S.treeSelected.has(path)) S.treeSelected.delete(path); else S.treeSelected.add(path);
      S.treeAnchor = path;
    } else {
      S.treeSelected = new Set([path]);
      S.treeAnchor = path;
    }
    app.force();
  };

  const toggleRow = async (row: Row) => {
    if (row.expanded) {
      for (const c of row.chain) S.treeExpanded.delete(c.path);
      S.treeExpanded.delete(row.headPath);
      S.treeExpanded.delete(row.path);
      S.treeTick++;
      app.scheduleSessionSave();
      app.force();
      return;
    }
    // expand full single-child chain, loading lists as needed
    let cur = row.entry;
    S.treeExpanded.add(row.chain[0].path);
    for (let guard = 0; guard < 12; guard++) {
      if (!S.treeLoaded.has(cur.path)) await app.refreshDir(cur.path);
      const list = S.tree.get(cur.path) || [];
      if (list.length === 1 && list[0].kind === 'dir') { cur = list[0]; S.treeExpanded.add(cur.path); }
      else break;
    }
    S.treeTick++;
    app.scheduleSessionSave();
    app.force();
  };

  const openFile = async (path: string, opts: { preview?: boolean; split?: boolean } = {}) => {
    if (opts.split) {
      app.focusGroup(S.activeGroup);
      app.splitEditor(S.activeGroup, 'row');
    }
    const gid = S.activeGroup;
    await app.openDoc(path, { preview: opts.preview, groupId: gid });
    if (opts.preview === false) {
      const d = S.docs.get(path);
      if (d) app.convertPreviewTab(d);
      app.force();
    }
  };

  const onRowClick = (row: Row, e: MouseEvent) => {
    select(row.path, e);
    if (e.ctrlKey || e.metaKey || e.shiftKey) return;
    if (row.isDir) { if (e.detail < 2 || e.detail === 2) void toggleRow(row); return; }
    if (e.detail >= 2) {
      const d = S.docs.get(row.path);
      void openFile(row.path, { preview: false });
      if (d) app.convertPreviewTab(d);
    } else {
      void openFile(row.path, { preview: true });
    }
  };

  const onRowDblClick = (row: Row, e: MouseEvent) => {
    e.preventDefault();
    if (row.isDir) return;
    void openFile(row.path, { preview: false });
    const d = S.docs.get(row.path);
    if (d) { app.convertPreviewTab(d); app.force(); }
  };

  const targetDirForCreate = (): string => {
    const sel = [...S.treeSelected];
    if (!sel.length) return root;
    const first = sel[0];
    const e = rows.find((r) => r.path === first);
    if (e?.isDir) return e.path;
    const parent = dirname(first);
    return isInside(root, parent) ? parent : root;
  };

  const openRowMenu = (row: Row | null, e: MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (row && !S.treeSelected.has(row.path)) { S.treeSelected = new Set([row.path]); S.treeAnchor = row.path; app.force(); }
    const paths = row ? [...S.treeSelected] : [];
    const dir = row ? (row.isDir ? row.path : dirname(row.path)) : root;
    const inClip = !!S.clipboard && S.clipboard.paths.length > 0;
    const isFav = (S.settings.favorites || []).includes(dir);
    const items: CtxMenuItem[] = [];
    if (row && !row.isDir) {
      items.push(
        { label: '打开', onClick: () => void openFile(row.path, { preview: false }) },
        { label: '打开到侧边', onClick: () => void openFile(row.path, { preview: false, split: true }) },
        { label: '在资源管理器上显示', onClick: () => void app.locateInTree(row.path) },
        { separator: true },
        { label: '复制路径', onClick: () => void app.copyPath(row.path, 'full') },
        { label: '复制相对路径', onClick: () => void app.copyPath(row.path, 'relative') },
      );
      if (paths.length === 2 && paths.every((p) => { const r = rows.find((x) => x.path === p); return r && !r.isDir; })) {
        items.push({ label: '比较所选文件', onClick: () => void app.compareFiles(paths[0], paths[1]) });
      }
      const d = S.docs.get(row.path);
      if (d) items.push({ label: '与磁盘已保存版本对比', disabled: !d.loadedOnce || d.binary || d.image, onClick: () => void app.compareWithDiskForDoc(d) });
      items.push({ label: '历史版本…', onClick: () => app.openHistory(row.path) }, { label: '文件信息', onClick: () => app.showFileInfo(row.path) }, { separator: true });
    } else {
      items.push(
        { label: '新建文件…', onClick: () => app.createEntry(dir, 'file') },
        { label: '新建文件夹…', onClick: () => app.createEntry(dir, 'folder') },
        { separator: true },
        { label: '上传文件…', onClick: () => app.pickAndUpload(dir) },
        { label: '粘贴', shortcut: 'Ctrl+V', disabled: !inClip, onClick: () => void app.pasteInto(dir) },
        { separator: true },
        { label: isFav ? '取消收藏' : '收藏目录', onClick: () => app.toggleFavorite(dir) },
        { label: '下载文件夹（zip）', onClick: () => app.downloadPath(dir) },
      );
      if (dir !== root) items.push({ label: '设为根目录', onClick: () => void app.openFolderAsRoot(dir) });
      if (!row) items.push({ label: '复制路径', onClick: () => void app.copyPath(dir, 'full') });
      items.push({ label: '刷新', shortcut: 'F5', onClick: () => { for (const p of new Set([root, ...paths.filter((x) => rows.find((r) => r.path === x)?.isDir)])) void app.refreshDir(p); if (filter) app.refreshTree(); } });
      items.push({ label: '全部折叠', onClick: () => { S.treeExpanded.clear(); app.scheduleSessionSave(); app.force(); } });
      items.push({ separator: true });
    }
    if (paths.length) {
      const kindOf = (p: string) => rows.find((x) => x.path === p || x.chain.some((c) => c.path === p))?.isDir;
      const fileSel = paths.filter((p) => kindOf(p) !== true);
      items.push(
        { label: '复制', shortcut: 'Ctrl+C', onClick: () => app.copyEntries(paths, false) },
        { label: '剪切', shortcut: 'Ctrl+X', onClick: () => app.copyEntries(paths, true) },
      );
      if (row) items.push({ label: '复制到…', onClick: () => void app.moveEntriesTo(paths, dir, true) });
      if (paths.length === 2 && paths.every((p) => { const r = rows.find((x) => x.path === p || x.chain.some((c) => c.path === p)); return r && r.isDir; })) {
        items.push({ label: '比较所选文件夹', onClick: () => app.openFolderCompare(paths[0], paths[1]) });
      }
      items.push({ separator: true });
      if (paths.length > 1) {
        items.push({ label: `批量重命名…（${paths.length} 项）`, onClick: () => app.openBatchRename(paths) });
        if (fileSel.length) items.push({ label: `批量转换编码/换行…（${fileSel.length} 个文件）`, onClick: () => app.openBatchConvert(fileSel) });
        items.push({ separator: true });
      }
      items.push({ label: '重命名…', shortcut: 'F2', disabled: paths.length !== 1, onClick: () => app.renameEntry(paths[0]) });
      items.push({ label: '删除', shortcut: 'Delete', danger: true, onClick: () => void app.deleteEntries(paths) });
      if (row && !row.isDir) items.push({ separator: true }, { label: '下载', onClick: () => app.downloadPath(row.path) });
    }
    app.showContextMenu(e.clientX, e.clientY, items);
  };

  const onKeyDown = (e: KeyboardEvent) => {
    const target = e.target as HTMLElement;
    if (target.closest('input, textarea')) return;
    const sel = [...S.treeSelected];
    const cur = sel[0] || null;
    const idx = cur ? rows.findIndex((r) => r.path === cur || r.chain.some((c) => c.path === cur)) : -1;
    const moveTo = (i: number) => {
      if (i < 0 || i >= rows.length) return;
      const r = rows[i];
      S.treeSelected = new Set([r.path]); S.treeAnchor = r.path;
      app.force();
      window.requestAnimationFrame(() => scrollRowIntoView(r.path));
    };
    const mod = e.ctrlKey || e.metaKey;
    if (mod && e.key.toLowerCase() === 'a') { e.preventDefault(); S.treeSelected = new Set(rows.map((r) => r.path)); app.force(); return; }
    if (mod && e.key.toLowerCase() === 'c') { if (sel.length) { e.preventDefault(); app.copyEntries(sel, false); } return; }
    if (mod && e.key.toLowerCase() === 'x') { if (sel.length) { e.preventDefault(); app.copyEntries(sel, true); } return; }
    if (mod && e.key.toLowerCase() === 'v') { e.preventDefault(); void app.pasteInto(targetDirForCreate()); return; }
    switch (e.key) {
      case 'ArrowDown': e.preventDefault(); moveTo(idx < 0 ? 0 : Math.min(rows.length - 1, idx + 1)); break;
      case 'ArrowUp': e.preventDefault(); moveTo(idx < 0 ? rows.length - 1 : Math.max(0, idx - 1)); break;
      case 'Home': e.preventDefault(); moveTo(0); break;
      case 'End': e.preventDefault(); moveTo(rows.length - 1); break;
      case 'PageDown': e.preventDefault(); moveTo(Math.min(rows.length - 1, (idx < 0 ? 0 : idx) + Math.floor(viewH / ROW_H))); break;
      case 'PageUp': e.preventDefault(); moveTo(Math.max(0, (idx < 0 ? 0 : idx) - Math.floor(viewH / ROW_H))); break;
      case 'ArrowRight': {
        e.preventDefault();
        const r = rows[idx]; if (!r) break;
        if (r.isDir && !r.expanded) void toggleRow(r);
        else if (r.isDir && idx + 1 < rows.length && rows[idx + 1].depth > r.depth) moveTo(idx + 1);
        break;
      }
      case 'ArrowLeft': {
        e.preventDefault();
        const r = rows[idx]; if (!r) break;
        if (r.isDir && r.expanded) void toggleRow(r);
        else { const parent = dirname(r.path); const pi = rows.findIndex((x) => x.path === parent || x.chain.some((c) => c.path === parent)); if (pi >= 0) moveTo(pi); }
        break;
      }
      case 'Enter': {
        e.preventDefault();
        const r = rows[idx]; if (r) { if (r.isDir) void toggleRow(r); else void openFile(r.path, { preview: false }); }
        break;
      }
      case ' ': {
        e.preventDefault();
        const r = rows[idx]; if (r) { if (r.isDir) void toggleRow(r); else void openFile(r.path, { preview: true }); }
        break;
      }
      case 'F2': if (cur) { e.preventDefault(); app.renameEntry(cur); } break;
      case 'Delete': case 'Backspace': if (sel.length) { e.preventDefault(); void app.deleteEntries(sel); } break;
      case 'F5': e.preventDefault(); app.refreshTree(); break;
      case 'Escape': if (S.treeFilter) { S.treeFilter = ''; if (filterRef.current) filterRef.current.value = ''; } else { S.treeSelected.clear(); } app.force(); break;
      default: break;
    }
  };

  /* ---------- drag & drop ---------- */
  const onDragStart = (row: Row, e: DragEvent) => {
    e.stopPropagation();
    const paths = S.treeSelected.has(row.path) && S.treeSelected.size > 0 ? [...S.treeSelected] : [row.path];
    if (!S.treeSelected.has(row.path)) { S.treeSelected = new Set([row.path]); app.force(); }
    setDragPaths(paths);
    try {
      e.dataTransfer!.effectAllowed = 'copyMove';
      e.dataTransfer!.setData('application/x-fnpad-paths', JSON.stringify(paths));
      e.dataTransfer!.setData('text/plain', paths.join('\n'));
    } catch { /* ignore */ }
  };
  const onDragEnd = () => { setDragPaths(null); setDropTarget(null); };
  const dirAcceptsDrop = (e: DragEvent): boolean => {
    const types = e.dataTransfer?.types || [];
    return types.includes('application/x-fnpad-paths') || types.includes('Files');
  };
  const onRowDragOver = (row: Row, e: DragEvent) => {
    if (!dirAcceptsDrop(e)) return;
    if (!row.isDir) return;
    // internal move onto itself/child guard
    e.preventDefault();
    e.stopPropagation();
    if (dragPaths && dragPaths.some((p) => row.path === p || isInside(p, row.path))) { e.dataTransfer!.dropEffect = 'none'; return; }
    e.dataTransfer!.dropEffect = (e.ctrlKey || e.altKey) ? 'copy' : 'move';
    if (dropTarget !== row.path) setDropTarget(row.path);
  };
  const onRowDrop = async (row: Row, e: DragEvent) => {
    if (!row.isDir) return;
    e.preventDefault();
    e.stopPropagation();
    setDropTarget(null);
    const dest = row.path;
    const files = e.dataTransfer?.files;
    if (files && files.length) { await app.uploadFiles([...files], dest); return; }
    const raw = e.dataTransfer?.getData('application/x-fnpad-paths');
    let paths: string[] = [];
    try { paths = raw ? JSON.parse(raw) : []; } catch { /* ignore */ }
    if (!paths.length) return;
    const copy = e.ctrlKey || e.altKey;
    await app.moveEntriesTo(paths, dest, copy);
    S.treeSelected = new Set([dest]);
    setDragPaths(null);
    app.force();
  };
  const onContainerDragOver = (e: DragEvent) => {
    if (!dirAcceptsDrop(e)) return;
    if ((e.target as HTMLElement).closest('.trow.is-dir')) return;
    e.preventDefault();
    e.dataTransfer!.dropEffect = dragPaths ? 'move' : 'copy';
    if (dropTarget !== root) setDropTarget(root);
  };
  const onContainerDrop = async (e: DragEvent) => {
    if ((e.target as HTMLElement).closest('.trow.is-dir')) return;
    e.preventDefault();
    setDropTarget(null);
    const files = e.dataTransfer?.files;
    if (files && files.length) { await app.uploadFiles([...files], root); return; }
    const raw = e.dataTransfer?.getData('application/x-fnpad-paths');
    let paths: string[] = [];
    try { paths = raw ? JSON.parse(raw) : []; } catch { /* ignore */ }
    if (paths.length) await app.moveEntriesTo(paths, root, e.ctrlKey || e.altKey);
    setDragPaths(null);
  };

  /* ---------- root selector ---------- */
  const rootName = () => {
    const r = S.roots.find((x) => x.path === root);
    if (r) return r.name || root;
    return root === '/' ? '/' : basename(root) || root;
  };

  const inlineRow = (dir: string, depth: number) => {
    const ie = S.inlineEdit;
    if (!ie || (ie.mode !== 'newFile' && ie.mode !== 'newFolder') || ie.dir !== dir) return null;
    return (
      <div class="trow vf-node editing is-dir" style={{ paddingLeft: `${indentX(depth)}px` }} key="__inline-new">
        {guideXs(depth).map((x, i) => <span key={i} class="tguide" style={{ left: `${x}px` }} />)}
        <span class="tw" />
        {ie.mode === 'newFolder'
          ? <FileIcon name={ie.value || '新建文件夹'} path={dir + '/' + (ie.value || '新建文件夹')} kind="dir" size={15} />
          : <FileIcon name={(ie.value || '未命名.md').split('/').pop()!} path={dir + '/' + (ie.value || '未命名.md')} size={15} />}
        <InlineInput initial={ie.value || ''} onCommit={(v) => app.submitInlineEdit(v)} onCancel={() => app.cancelInlineEdit()} />
      </div>
    );
  };

  const renderRow = (row: Row) => {
    const leaf = row.entry;
    const isCompact = row.chain.length > 1;
    const selected = S.treeSelected.has(row.path) || row.chain.some((c) => S.treeSelected.has(c.path));
    const d = row.isDir ? undefined : S.docs.get(row.path);
    const dirty = d?.dirty;
    const fav = row.isDir && (S.settings.favorites || []).includes(row.path);
    const loading = row.isDir && S.treeLoading.has(row.path);
    const renaming = S.inlineEdit?.mode === 'rename' && S.inlineEdit.path === row.path;
    return (
      <div
        key={row.path}
        class={`trow vf-node${selected ? ' selected' : ''}${renaming ? ' editing' : ''}${row.isDir ? ' is-dir' : ''}${row.expanded ? ' is-open' : ''}${isCompact ? ' compact-row' : ''}${dropTarget === row.path ? ' drop-into' : ''}${dragPaths?.includes(row.path) ? ' dragging' : ''}`}
        data-path={row.path}
        style={{ paddingLeft: `${indentX(row.depth)}px` }}
        title={`${row.chain.map((c) => c.name).join('/')}\n${row.path}${leaf.mtimeMs ? `\n${fmtBytes(leaf.size)} · ${fmtDateTime(leaf.mtimeMs)}` : ''}`}
        draggable={!renaming}
        onClick={(e) => onRowClick(row, e as MouseEvent)}
        onDblClick={(e) => onRowDblClick(row, e as MouseEvent)}
        onContextMenu={(e) => openRowMenu(row, e as MouseEvent)}
        onDragStart={(e) => onDragStart(row, e as DragEvent)}
        onDragEnd={onDragEnd}
        onDragOver={(e) => onRowDragOver(row, e as DragEvent)}
        onDragLeave={(e) => { if (dropTarget === row.path) setDropTarget(null); void e; }}
        onDrop={(e) => void onRowDrop(row, e as DragEvent)}
        role="treeitem"
        aria-selected={selected}
      >
        {guideXs(row.depth).map((x, i) => <span key={i} class="tguide" style={{ left: `${x}px` }} />)}
        {row.isDir
          ? <span class="tw twist" onClick={(e) => { e.stopPropagation(); void toggleRow(row); }}>{loading ? <span class="tspin" /> : <Icon name={row.expanded ? 'chevronD' : 'chevronR'} size={12} />}</span>
          : <span class="tw" />}
        <FileIcon name={leaf.name} path={row.path} kind={row.isDir ? 'dir' : 'file'} open={row.expanded} size={15} langId={d?.languageOverride || undefined} />
        {renaming
          ? <InlineInput initial={S.inlineEdit?.value || leaf.name} selectStem onCommit={(v) => app.submitInlineEdit(v)} onCancel={() => app.cancelInlineEdit()} />
          : isCompact
            ? <span class="tname tchain"><span class="tchain-pre">{row.chain.slice(0, -1).map((c) => c.name).join('/')}/</span><span class="tchain-leaf">{leaf.name}</span></span>
            : <span class="tname">{leaf.name}</span>}
        {fav && <span class="tfav" title="已收藏"><Icon name="star" size={11} /></span>}
        {dirty && <span class="tdirty" title="未保存" />}
      </div>
    );
  };

  /* Build rendered nodes, injecting inline new-entry rows at the top of target dirs */
  const newDirTargets = new Set<string>();
  if (S.inlineEdit && (S.inlineEdit.mode === 'newFile' || S.inlineEdit.mode === 'newFolder') && S.inlineEdit.dir) newDirTargets.add(S.inlineEdit.dir);

  const nodes: any[] = [];
  if (virtual) {
    if (startIdx > 0) nodes.push(<div key="__pad-top" style={{ height: `${startIdx * ROW_H}px` }} />);
  }
  if (!filter && newDirTargets.has(root) && startIdx === 0) nodes.push(inlineRow(root, 0));
  let lastDepth = -1;
  let lastWasDir = false;
  for (let i = startIdx; i < endIdx; i++) {
    const row = rows[i];
    // inject "new" row at the top of an expanded dir's children
    if (lastWasDir && row.depth === lastDepth + 1 && newDirTargets.has(rows[i - 1]?.path || '')) {
      const parentRow = rows[i - 1];
      const el = inlineRow(parentRow.path, row.depth);
      if (el) nodes.push(el);
    }
    nodes.push(renderRow(row));
    // if an expanded dir has no loaded children yet (empty) and is a target for new entry, show inline row right after it
    const list = row.isDir ? S.tree.get(row.path) : undefined;
    const next = rows[i + 1];
    const hasChild = next && next.depth > row.depth;
    if (!filter && row.isDir && row.expanded && newDirTargets.has(row.path) && !hasChild && list && S.treeLoaded.has(row.path)) {
      const el = inlineRow(row.path, row.depth + 1);
      if (el) nodes.push(el);
    }
    lastDepth = row.depth;
    lastWasDir = row.isDir && row.expanded;
  }
  if (virtual && endIdx < rows.length) nodes.push(<div key="__pad-bot" style={{ height: `${(rows.length - endIdx) * ROW_H}px` }} />);

  const emptyMsg = () => {
    if (S.treeError) return S.treeError;
    if (!S.treeLoaded.has(root)) return '正在加载…';
    if (filter) return '没有匹配的文件';
    return '空目录';
  };

  return (
    <>
      <div class="vf-head">
        <span class="vf-title">资源管理器</span>
        <div class="vf-head-acts">
          <button class="ibtn" title="新建文件" onClick={() => app.createEntry(targetDirForCreate(), 'file')}><Icon name="fileplus" size={15} /></button>
          <button class="ibtn" title="新建文件夹" onClick={() => app.createEntry(targetDirForCreate(), 'folder')}><Icon name="folderplus" size={15} /></button>
          <button class="ibtn" title="上传文件" onClick={() => app.pickAndUpload(targetDirForCreate())}><Icon name="upload" size={15} /></button>
          <button class="ibtn" title="刷新资源管理器" onClick={() => app.refreshTree()}><Icon name="refresh" size={15} /></button>
          <button class="ibtn side-collapse" title="收起侧栏 (Ctrl+B)" onClick={() => app.toggleSidebar()}><Icon name="sidebar" size={15} /></button>
        </div>
      </div>
      <div class="root-wrap">
        <button ref={rootBtnRef} class={`root-pill${dropTarget === root ? ' drop-into' : ''}`} title={root} onClick={() => setRootPop((v) => !v)}
          onDragOver={(e) => { if (dirAcceptsDrop(e as DragEvent)) { e.preventDefault(); if (dropTarget !== root) setDropTarget(root); } }}
          onDragLeave={() => { if (dropTarget === root) setDropTarget(null); }}
          onDrop={(e) => { if ((e.target as HTMLElement).closest('.root-pop')) return; void onContainerDrop(e as DragEvent); }}>
          <FileIcon name={rootName()} path={root} kind="dir" root size={14} open={!!S.treeExpanded.has(root)} />
          <span class="tname">{rootName()}</span>
          <Icon name="chevronD" size={12} cls="sm" />
        </button>
        {rootPop && (
          <div ref={rootPopRef} class={`root-pop${rootPos?.flipX ? ' flip-x' : ''}${rootPos?.flipY ? ' flip-y' : ''}`}
            style={{ left: `${rootPos?.x ?? 0}px`, top: `${rootPos?.y ?? 0}px`, visibility: rootPos ? 'visible' : 'hidden' }}>
            <PickerPopover
              title="选择根目录" subtitle={root} searchable={false} anchor="left" width={300}
              sections={[
                { label: '存储卷', items: S.roots.map((r) => ({ id: r.path, name: r.name || r.path, desc: r.path === r.name ? '' : r.path, section: 'roots' })) },
                ...(S.settings.favorites?.length ? [{ label: '收藏', items: S.settings.favorites.map((f) => ({ id: f, name: basename(f) || f, desc: f, section: 'fav' })) }] : []),
                { label: '当前', items: [{ id: root, name: rootName(), desc: root }] },
              ]}
              value={root}
              onPick={(id) => { setRootPop(false); if (id !== root) void app.openFolderAsRoot(id); }}
              onClose={() => setRootPop(false)}
              footer={
                <button class="pp-copy" style={{ width: '100%', justifyContent: 'center' }} onClick={() => {
                  setRootPop(false);
                  app.openModal({ type: 'prompt', title: '跳转到目录', label: '输入目录绝对路径', value: root === '/' ? '/' : root + '/', placeholder: '/vol1/notes', confirmLabel: '打开', onConfirm: async (v) => {
                    if (!v.startsWith('/')) throw new Error('请输入以 / 开头的绝对路径');
                    await app.openFolderAsRoot(v);
                  } });
                }}><Icon name="folder" size={13} /><span>输入路径跳转…</span></button>
              }
            />
          </div>
        )}
      </div>
      <div class="vf-tree-filter">
        <span class="sr-ic"><Icon name="search" size={13} /></span>
        <input ref={filterRef} class="vf-tree-filter-input" placeholder="过滤文件（如 *.md）" spellcheck={false} aria-label="过滤文件"
          value={S.treeFilter}
          onInput={(e) => { S.treeFilter = (e.target as HTMLInputElement).value; app.force(); }}
          onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); S.treeFilter = ''; (e.target as HTMLInputElement).value = ''; app.force(); treeRef.current?.focus(); } }} />
        {S.treeFilter && <button class="ibtn" title="清除过滤" onClick={() => { S.treeFilter = ''; if (filterRef.current) filterRef.current.value = ''; app.force(); }}><Icon name="close" size={11} /></button>}
      </div>
      <div ref={treeRef} class="tree explorer-tree" tabIndex={0} role="tree" aria-label="资源管理器文件树"
        onKeyDown={(e) => onKeyDown(e as KeyboardEvent)}
        onScroll={(e) => { const el = e.currentTarget as HTMLElement; S.treeScrollTop = el.scrollTop; S.treeScrollLeft = el.scrollLeft; if (virtual) { if (rafRef.current) return; rafRef.current = window.requestAnimationFrame(() => { rafRef.current = 0; setScrollTop(el.scrollTop); }); } }}
        onContextMenu={(e) => openRowMenu(null, e as MouseEvent)}
        onDragOver={(e) => onContainerDragOver(e as DragEvent)}
        onDragLeave={(e) => { if (!(e.currentTarget as HTMLElement).contains(e.relatedTarget as Node)) setDropTarget(null); }}
        onDrop={(e) => void onContainerDrop(e as DragEvent)}
      >
        {rows.length === 0 && !newDirTargets.size
          ? <div class="tree-empty">{emptyMsg()}</div>
          : <div class="tree-inner">{nodes}</div>}
      </div>
      <div class="vf-side-foot">
        <label class="chk" title="显示以 . 开头的隐藏文件和目录">
          <span class={`chkbox${S.settings.showHidden ? ' on' : ''}`} onClick={(e) => { e.preventDefault(); app.applySettings({ showHidden: !S.settings.showHidden }, { persist: true }); }}>{S.settings.showHidden && <Icon name="check" size={10} />}</span>
          <span onClick={() => app.applySettings({ showHidden: !S.settings.showHidden }, { persist: true })}>显示隐藏文件</span>
        </label>
        <button class="vf-trash-btn" title="打开回收站" onClick={() => app.openModal({ type: 'trash' })}>
          <Icon name="trash" size={13} /><span>回收站</span>{S.trashCount > 0 && <span class="vf-trash-count">{S.trashCount}</span>}
        </button>
      </div>
    </>
  );
}

export function explorerDirLabel(p: string): string { return p === '/' ? '/' : basename(p); }
