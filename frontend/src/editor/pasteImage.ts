const IMAGE_EXT_RE = /\.(png|jpe?g|gif|webp|svg|bmp|ico|avif|tiff?)$/i;
const MIME_EXT: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/gif': 'gif',
  'image/webp': 'webp',
  'image/svg+xml': 'svg',
  'image/bmp': 'bmp',
  'image/x-icon': 'ico',
  'image/vnd.microsoft.icon': 'ico',
  'image/avif': 'avif',
  'image/tiff': 'tiff',
};

export function isImageFile(file: File): boolean {
  return (file.type || '').toLowerCase().startsWith('image/') || IMAGE_EXT_RE.test(file.name || '');
}

/** Image files carried by a paste event (screenshots, copied image files). */
export function clipboardImageFiles(dt: DataTransfer | null): File[] {
  if (!dt) return [];
  const out: File[] = [];
  const seen = new Set<File>();
  const add = (f: File | null) => {
    if (f && isImageFile(f) && !seen.has(f)) { seen.add(f); out.push(f); }
  };
  if (dt.items) {
    for (const it of Array.from(dt.items)) {
      if (it.kind === 'file') add(it.getAsFile());
    }
  }
  if (!out.length && dt.files) {
    for (const f of Array.from(dt.files)) add(f);
  }
  return out;
}

/** Image files from a drop event; non-image files are ignored (and left to the editor's default handling when there are no images). */
export function droppedImageFiles(dt: DataTransfer | null): File[] {
  if (!dt || !dt.files || !dt.files.length) return [];
  return Array.from(dt.files).filter((f) => isImageFile(f));
}

export function imageExtForFile(file: File): string {
  const t = (file.type || '').toLowerCase();
  if (MIME_EXT[t]) return MIME_EXT[t];
  const m = /\.([a-z0-9]+)$/i.exec(file.name || '');
  const e = (m ? m[1] : '').toLowerCase();
  if (e === 'jpeg') return 'jpg';
  if (e === 'tif') return 'tiff';
  if (['png', 'jpg', 'gif', 'webp', 'svg', 'bmp', 'ico', 'avif', 'tiff'].includes(e)) return e;
  return 'png';
}

/** `image-YYYYMMDD-HHmmss.<ext>` (local time); the backend appends ` (1)`, ` (2)` on name conflicts. */
export function pastedImageName(ext: string, d: Date = new Date()): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `image-${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}.${ext}`;
}

/** Encode a relative path for use inside a Markdown link destination (keeps it parseable even with spaces or parentheses). */
export function encodeMarkdownPath(rel: string): string {
  return rel
    .split('/')
    .map((seg) => encodeURIComponent(seg).replace(/[()]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`))
    .join('/');
}
