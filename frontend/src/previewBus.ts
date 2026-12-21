export interface ScrollSyncBus {
  fromEditor: (ratio: number) => void;
  fromPreview: (ratio: number) => void;
  subscribe: (fn: (source: 'editor' | 'preview', ratio: number) => void) => () => void;
  reset: () => void;
}

export function makeScrollSync(): ScrollSyncBus {
  const subs = new Set<(source: 'editor' | 'preview', ratio: number) => void>();
  let lastSource: 'editor' | 'preview' | null = null;
  let lastAt = 0;
  return {
    fromEditor: (r) => { if (Date.now() - lastAt < 150 && lastSource === 'preview') return; lastSource = 'editor'; lastAt = Date.now(); subs.forEach((f) => f('editor', r)); },
    fromPreview: (r) => { if (Date.now() - lastAt < 150 && lastSource === 'editor') return; lastSource = 'preview'; lastAt = Date.now(); subs.forEach((f) => f('preview', r)); },
    subscribe: (fn) => { subs.add(fn); return () => { subs.delete(fn); }; },
    reset: () => { lastSource = null; lastAt = 0; },
  };
}
