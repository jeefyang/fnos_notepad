// Minimal global event bus for the app.
type Handler = (...args: any[]) => void;
const map = new Map<string, Set<Handler>>();

export function on(ev: string, fn: Handler): () => void {
  let set = map.get(ev);
  if (!set) { set = new Set(); map.set(ev, set); }
  set.add(fn);
  return () => { set!.delete(fn); };
}

export function emit(ev: string, ...args: any[]): void {
  const set = map.get(ev);
  if (!set) return;
  for (const fn of [...set]) {
    try { fn(...args); } catch (e) { console.error('[bus]', ev, e); }
  }
}

export const bus = { on, emit };
