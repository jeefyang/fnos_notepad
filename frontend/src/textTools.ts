export function base64Encode(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let bin = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    bin += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(bin);
}

export function base64Decode(text: string): string {
  let s = text.replace(/\s+/g, '').replace(/-/g, '+').replace(/_/g, '/');
  if (!s) return '';
  if (!/^[A-Za-z0-9+/]*={0,2}$/.test(s)) throw new Error('不是有效的 Base64 内容');
  while (s.length % 4) s += '=';
  let bin: string;
  try { bin = atob(s); } catch { throw new Error('不是有效的 Base64 内容'); }
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  try { return new TextDecoder('utf-8', { fatal: true }).decode(bytes); }
  catch { throw new Error('Base64 解码结果不是有效的 UTF-8 文本'); }
}

export function urlEncode(text: string): string { return encodeURIComponent(text); }

export function urlDecode(text: string): string {
  try { return decodeURIComponent(text); }
  catch { throw new Error('包含无效的 URL 转义序列'); }
}

export function jsonEscape(text: string): string { return JSON.stringify(text).slice(1, -1); }

export function jsonUnescape(text: string): string {
  const trimmed = text.trim();
  if (trimmed.length >= 2 && trimmed.startsWith('"') && trimmed.endsWith('"')) {
    try {
      const v = JSON.parse(trimmed);
      if (typeof v === 'string') return v;
    } catch { /* try raw escape body below */ }
  }
  try {
    const v = JSON.parse('"' + text + '"');
    if (typeof v === 'string') return v;
  } catch { /* fall through */ }
  throw new Error('不是有效的 JSON 转义字符串');
}

function pad2(n: number, width = 2): string { return String(n).padStart(width, '0'); }

export function formatLocalDateTime(ms: number, withMs = false): string {
  const dt = new Date(ms);
  if (Number.isNaN(dt.getTime())) return '';
  let out = `${dt.getFullYear()}-${pad2(dt.getMonth() + 1)}-${pad2(dt.getDate())} ${pad2(dt.getHours())}:${pad2(dt.getMinutes())}:${pad2(dt.getSeconds())}`;
  if (withMs) out += `.${pad2(dt.getMilliseconds(), 3)}`;
  return out;
}

export function timestampToDate(text: string): string {
  return text.replace(/(?<!\d)(\d{10}|\d{13})(?!\d)/g, (m) => {
    const ms = m.length === 13 ? Number(m) : Number(m) * 1000;
    if (!Number.isFinite(ms)) return m;
    const out = formatLocalDateTime(ms, m.length === 13);
    return out || m;
  });
}

export function dateToTimestamp(text: string): string {
  const re = /(?<!\d)(\d{4})[-/](\d{1,2})[-/](\d{1,2})(?:[T ](\d{1,2}):(\d{2})(?::(\d{2})(?:\.(\d{1,3}))?)?(?:\s*(Z|[+-]\d{2}:?\d{2}))?)?(?!\d)/g;
  return text.replace(re, (m, ys: string, mos: string, ds: string, hs?: string, mins?: string, ss?: string, frac?: string, tz?: string) => {
    const y = Number(ys), mo = Number(mos), d = Number(ds);
    if (mo < 1 || mo > 12 || d < 1 || d > 31) return m;
    const H = hs !== undefined ? Number(hs) : 0;
    const M = mins !== undefined ? Number(mins) : 0;
    const S = ss !== undefined ? Number(ss) : 0;
    if (H > 23 || M > 59 || S > 59) return m;
    const msPart = frac !== undefined ? Number(String(frac).padEnd(3, '0')) : 0;
    let ms: number;
    if (tz) {
      const tzNorm = tz === 'Z' ? 'Z' : tz.replace(/^([+-]\d{2}):?(\d{2})$/, '$1:$2');
      const iso = `${ys}-${pad2(mo)}-${pad2(d)}T${pad2(H)}:${pad2(M)}:${pad2(S)}.${pad2(msPart, 3)}${tzNorm}`;
      ms = Date.parse(iso);
    } else {
      const dt = new Date(y, mo - 1, d, H, M, S, msPart);
      if (dt.getFullYear() !== y || dt.getMonth() !== mo - 1 || dt.getDate() !== d) return m;
      ms = dt.getTime();
    }
    if (!Number.isFinite(ms)) return m;
    return ms % 1000 === 0 ? String(Math.floor(ms / 1000)) : String(ms);
  });
}

function rotr(x: number, n: number): number { return (x >>> n) | (x << (32 - n)); }
function rotl(x: number, n: number): number { return ((x << n) | (x >>> (32 - n))) >>> 0; }

const K256 = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);

export function sha256Hex(text: string): string {
  const bytes = new TextEncoder().encode(text);
  const bitLen = bytes.length * 8;
  const paddedLen = Math.ceil((bytes.length + 9) / 64) * 64;
  const buf = new Uint8Array(paddedLen);
  buf.set(bytes);
  buf[bytes.length] = 0x80;
  const dv = new DataView(buf.buffer);
  dv.setUint32(paddedLen - 8, Math.floor(bitLen / 0x100000000), false);
  dv.setUint32(paddedLen - 4, bitLen >>> 0, false);
  let h0 = 0x6a09e667, h1 = 0xbb67ae85, h2 = 0x3c6ef372, h3 = 0xa54ff53a;
  let h4 = 0x510e527f, h5 = 0x9b05688c, h6 = 0x1f83d9ab, h7 = 0x5be0cd19;
  const w = new Uint32Array(64);
  for (let off = 0; off < paddedLen; off += 64) {
    for (let i = 0; i < 16; i++) w[i] = dv.getUint32(off + i * 4, false);
    for (let i = 16; i < 64; i++) {
      const w15 = w[i - 15], w2 = w[i - 2];
      const s0 = rotr(w15, 7) ^ rotr(w15, 18) ^ (w15 >>> 3);
      const s1 = rotr(w2, 17) ^ rotr(w2, 19) ^ (w2 >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
    }
    let a = h0, b = h1, c = h2, d = h3, e = h4, f = h5, g = h6, h = h7;
    for (let i = 0; i < 64; i++) {
      const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
      const ch = (e & f) ^ (~e & g);
      const t1 = (h + S1 + ch + K256[i] + w[i]) >>> 0;
      const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const t2 = (S0 + maj) >>> 0;
      h = g; g = f; f = e; e = (d + t1) >>> 0; d = c; c = b; b = a; a = (t1 + t2) >>> 0;
    }
    h0 = (h0 + a) >>> 0; h1 = (h1 + b) >>> 0; h2 = (h2 + c) >>> 0; h3 = (h3 + d) >>> 0;
    h4 = (h4 + e) >>> 0; h5 = (h5 + f) >>> 0; h6 = (h6 + g) >>> 0; h7 = (h7 + h) >>> 0;
  }
  return [h0, h1, h2, h3, h4, h5, h6, h7].map((x) => x.toString(16).padStart(8, '0')).join('');
}

export function sha1Hex(text: string): string {
  const bytes = new TextEncoder().encode(text);
  const bitLen = bytes.length * 8;
  const paddedLen = Math.ceil((bytes.length + 9) / 64) * 64;
  const buf = new Uint8Array(paddedLen);
  buf.set(bytes);
  buf[bytes.length] = 0x80;
  const dv = new DataView(buf.buffer);
  dv.setUint32(paddedLen - 8, Math.floor(bitLen / 0x100000000), false);
  dv.setUint32(paddedLen - 4, bitLen >>> 0, false);
  let h0 = 0x67452301, h1 = 0xefcdab89, h2 = 0x98badcfe, h3 = 0x10325476, h4 = 0xc3d2e1f0;
  const w = new Uint32Array(80);
  for (let off = 0; off < paddedLen; off += 64) {
    for (let i = 0; i < 16; i++) w[i] = dv.getUint32(off + i * 4, false);
    for (let i = 16; i < 80; i++) w[i] = rotl((w[i - 3] ^ w[i - 8] ^ w[i - 14] ^ w[i - 16]) >>> 0, 1);
    let a = h0, b = h1, c = h2, d = h3, e = h4;
    for (let i = 0; i < 80; i++) {
      let f: number, k: number;
      if (i < 20) { f = (b & c) | (~b & d); k = 0x5a827999; }
      else if (i < 40) { f = b ^ c ^ d; k = 0x6ed9eba1; }
      else if (i < 60) { f = (b & c) | (b & d) | (c & d); k = 0x8f1bbcdc; }
      else { f = b ^ c ^ d; k = 0xca62c1d6; }
      const t = (rotl(a, 5) + f + e + k + w[i]) >>> 0;
      e = d; d = c; c = rotl(b, 30); b = a; a = t;
    }
    h0 = (h0 + a) >>> 0; h1 = (h1 + b) >>> 0; h2 = (h2 + c) >>> 0; h3 = (h3 + d) >>> 0; h4 = (h4 + e) >>> 0;
  }
  return [h0, h1, h2, h3, h4].map((x) => x.toString(16).padStart(8, '0')).join('');
}

export function makeUuid(): string {
  const c: any = (globalThis as any).crypto;
  if (c && typeof c.randomUUID === 'function') {
    try { return c.randomUUID(); } catch { /* fall through */ }
  }
  const bytes = new Uint8Array(16);
  if (c && typeof c.getRandomValues === 'function') c.getRandomValues(bytes);
  else for (let i = 0; i < 16; i++) bytes[i] = Math.floor(Math.random() * 256);
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes).map((b) => b.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

export async function jsonToYaml(text: string): Promise<string> {
  let value: unknown;
  try { value = JSON.parse(text); } catch (e) { throw new Error(`JSON 解析失败：${(e as Error).message}`); }
  const Y: any = await import('yaml');
  return Y.stringify(value, { lineWidth: 0 });
}

export async function yamlToJson(text: string): Promise<string> {
  const Y: any = await import('yaml');
  let docs: any[];
  try { docs = Y.parseAllDocuments(text, { uniqueKeys: false }); } catch (e) { throw new Error(`YAML 解析失败：${(e as Error).message}`); }
  if (!docs.length) throw new Error('YAML 内容为空');
  const values: unknown[] = [];
  for (const doc of docs) {
    if (doc.errors?.length) throw new Error(`YAML 解析失败：${doc.errors[0].message}`);
    values.push(doc.toJS());
  }
  return JSON.stringify(docs.length === 1 ? values[0] : values, null, 2);
}
