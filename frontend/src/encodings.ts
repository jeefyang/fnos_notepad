export interface EncodingOption { id: string; name: string; desc?: string; }

export const ENCODINGS: EncodingOption[] = [
  { id: 'auto', name: '自动探测', desc: '按 BOM / UTF-8 / 字符统计启发式识别' },
  { id: 'utf-8', name: 'UTF-8', desc: '无 BOM' },
  { id: 'utf-8-bom', name: 'UTF-8 with BOM', desc: '带 BOM（保存时写入 EF BB BF）' },
  { id: 'utf-16le', name: 'UTF-16 LE', desc: '小端' },
  { id: 'utf-16be', name: 'UTF-16 BE', desc: '大端' },
  { id: 'gb18030', name: 'GB18030', desc: '简体中文（超集）' },
  { id: 'gbk', name: 'GBK', desc: '简体中文（GB2312 超集，写入时使用 GB18030）' },
  { id: 'big5', name: 'Big5', desc: '繁体中文' },
  { id: 'shift_jis', name: 'Shift JIS', desc: '日文' },
  { id: 'euc-jp', name: 'EUC-JP', desc: '日文' },
  { id: 'euc-kr', name: 'EUC-KR', desc: '韩文' },
  { id: 'windows-1252', name: 'Windows-1252', desc: '西欧' },
  { id: 'iso-8859-1', name: 'ISO-8859-1', desc: '拉丁 1（写入时使用 Windows-1252）' },
  { id: 'windows-1251', name: 'Windows-1251', desc: '西里尔' },
  { id: 'koi8-r', name: 'KOI8-R', desc: '俄文' },
];

export function canonicalEncodingId(id: string | undefined | null): string {
  const l = String(id || '').trim().toLowerCase().replace(/_/g, '-');
  switch (l) {
    case 'utf8':
    case 'utf-8':
    case 'utf-8-bom':
    case 'utf8-bom':
      return 'utf-8';
    case 'gbk':
    case 'gb2312':
    case 'gb-2312':
    case 'gb18030':
    case 'x-gbk':
      return 'gb18030';
    case 'utf16le':
    case 'utf-16-le':
      return 'utf-16le';
    case 'utf16be':
    case 'utf-16-be':
      return 'utf-16be';
    case 'latin1':
    case 'iso-8859-1':
    case 'iso8859-1':
    case 'ascii':
    case 'us-ascii':
    case 'cp1252':
    case 'windows-1252':
      return 'windows-1252';
    case 'sjis':
    case 'shift-jis':
    case 'shiftjis':
    case 'cp932':
    case 'shift_jis':
      return 'shift_jis';
    case 'eucjp':
    case 'euc_jp':
    case 'euc-jp':
      return 'euc-jp';
    case 'euckr':
    case 'euc_kr':
    case 'cp949':
    case 'euc-kr':
      return 'euc-kr';
    default:
      return l;
  }
}

export function encodingOptionLabel(id: string): string {
  return ENCODINGS.find((e) => e.id === id)?.name || id.toUpperCase();
}
