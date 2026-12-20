use crate::error::ApiError;
use encoding_rs::{Encoding, BIG5, EUC_JP, EUC_KR, GB18030, ISO_2022_JP, SHIFT_JIS, UTF_16BE, UTF_16LE, UTF_8};
use serde_json::json;

pub struct EncEntry {
    pub id: &'static str,
    pub name: &'static str,
    pub enc: &'static Encoding,
}

/// Curated encoding table. GBK/GB2312 map to GB18030 (superset, WHATWG-compatible).
pub const ENCODINGS: &[EncEntry] = &[
    EncEntry { id: "utf-8", name: "UTF-8", enc: UTF_8 },
    EncEntry { id: "gb18030", name: "GB18030", enc: GB18030 },
    EncEntry { id: "big5", name: "Big5", enc: BIG5 },
    EncEntry { id: "shift_jis", name: "Shift_JIS", enc: SHIFT_JIS },
    EncEntry { id: "euc-jp", name: "EUC-JP", enc: EUC_JP },
    EncEntry { id: "iso-2022-jp", name: "ISO-2022-JP", enc: ISO_2022_JP },
    EncEntry { id: "euc-kr", name: "EUC-KR", enc: EUC_KR },
    EncEntry { id: "utf-16le", name: "UTF-16 LE", enc: UTF_16LE },
    EncEntry { id: "utf-16be", name: "UTF-16 BE", enc: UTF_16BE },
    EncEntry { id: "windows-1252", name: "Windows-1252", enc: encoding_rs::WINDOWS_1252 },
    EncEntry { id: "windows-1250", name: "Windows-1250", enc: encoding_rs::WINDOWS_1250 },
    EncEntry { id: "windows-1251", name: "Windows-1251", enc: encoding_rs::WINDOWS_1251 },
    EncEntry { id: "windows-1253", name: "Windows-1253", enc: encoding_rs::WINDOWS_1253 },
    EncEntry { id: "windows-1254", name: "Windows-1254", enc: encoding_rs::WINDOWS_1254 },
    EncEntry { id: "windows-1255", name: "Windows-1255", enc: encoding_rs::WINDOWS_1255 },
    EncEntry { id: "windows-1256", name: "Windows-1256", enc: encoding_rs::WINDOWS_1256 },
    EncEntry { id: "windows-1257", name: "Windows-1257", enc: encoding_rs::WINDOWS_1257 },
    EncEntry { id: "windows-1258", name: "Windows-1258", enc: encoding_rs::WINDOWS_1258 },
    EncEntry { id: "windows-874", name: "Windows-874", enc: encoding_rs::WINDOWS_874 },
    EncEntry { id: "koi8-r", name: "KOI8-R", enc: encoding_rs::KOI8_R },
    EncEntry { id: "koi8-u", name: "KOI8-U", enc: encoding_rs::KOI8_U },
    EncEntry { id: "iso-8859-2", name: "ISO-8859-2", enc: encoding_rs::ISO_8859_2 },
    EncEntry { id: "iso-8859-3", name: "ISO-8859-3", enc: encoding_rs::ISO_8859_3 },
    EncEntry { id: "iso-8859-4", name: "ISO-8859-4", enc: encoding_rs::ISO_8859_4 },
    EncEntry { id: "iso-8859-5", name: "ISO-8859-5", enc: encoding_rs::ISO_8859_5 },
    EncEntry { id: "iso-8859-6", name: "ISO-8859-6", enc: encoding_rs::ISO_8859_6 },
    EncEntry { id: "iso-8859-7", name: "ISO-8859-7", enc: encoding_rs::ISO_8859_7 },
    EncEntry { id: "iso-8859-8", name: "ISO-8859-8", enc: encoding_rs::ISO_8859_8 },
    EncEntry { id: "iso-8859-8-i", name: "ISO-8859-8-I", enc: encoding_rs::ISO_8859_8_I },
    EncEntry { id: "iso-8859-10", name: "ISO-8859-10", enc: encoding_rs::ISO_8859_10 },
    EncEntry { id: "iso-8859-13", name: "ISO-8859-13", enc: encoding_rs::ISO_8859_13 },
    EncEntry { id: "iso-8859-14", name: "ISO-8859-14", enc: encoding_rs::ISO_8859_14 },
    EncEntry { id: "iso-8859-15", name: "ISO-8859-15", enc: encoding_rs::ISO_8859_15 },
    EncEntry { id: "iso-8859-16", name: "ISO-8859-16", enc: encoding_rs::ISO_8859_16 },
    EncEntry { id: "macintosh", name: "Macintosh", enc: encoding_rs::MACINTOSH },
    EncEntry { id: "x-mac-cyrillic", name: "x-mac-cyrillic", enc: encoding_rs::X_MAC_CYRILLIC },
    EncEntry { id: "ibm866", name: "IBM866", enc: encoding_rs::IBM866 },
];

pub fn lookup(label: &str) -> Option<&'static EncEntry> {
    let l = label.trim().to_ascii_lowercase().replace('_', "-");
    let l = match l.as_str() {
        "gbk" | "gb2312" | "gb-2312" | "gb18030" | "x-gbk" => "gb18030",
        "utf8" | "utf-8" | "utf-8-bom" | "utf8-bom" => "utf-8",
        "utf16le" | "utf-16-le" | "utf-16le" => "utf-16le",
        "utf16be" | "utf-16-be" | "utf-16be" => "utf-16be",
        "latin1" | "iso-8859-1" | "iso8859-1" | "ascii" | "us-ascii" | "cp1252" => "windows-1252",
        "sjis" | "shift-jis" | "shiftjis" | "cp932" => "shift_jis",
        "eucjp" | "euc_jp" => "euc-jp",
        "euckr" | "euc_kr" | "cp949" => "euc-kr",
        "cp1250" => "windows-1250",
        "cp1251" => "windows-1251",
        "cp1253" => "windows-1253",
        "cp1254" => "windows-1254",
        "cp1255" => "windows-1255",
        "cp1256" => "windows-1256",
        "cp1257" => "windows-1257",
        "cp1258" => "windows-1258",
        "cp874" => "windows-874",
        "iso8859-2" => "iso-8859-2",
        "iso8859-15" => "iso-8859-15",
        "mac" | "macroman" => "macintosh",
        "cp866" => "ibm866",
        other => other,
    };
    if let Some(e) = ENCODINGS.iter().find(|e| e.id == l) {
        return Some(e);
    }
    Encoding::for_label(l.as_bytes()).and_then(|enc| ENCODINGS.iter().find(|e| e.enc == enc))
}

pub fn canonical_id(label: &str) -> Option<&'static str> {
    lookup(label).map(|e| e.id)
}

#[derive(Debug, Clone)]
pub struct DecodeResult {
    pub encoding: &'static str,
    pub encoding_name: &'static str,
    pub bom: bool,
    pub eol: &'static str,
    pub text: String,
    pub replacement_count: usize,
}

/// Sniff an encoding from a file head sample (BOM / UTF-16 pattern / UTF-8 / chardetng).
/// Returns `(encoding, has_bom)`. Used for giant-file range reads and streaming search.
pub fn sniff_encoding(sample: &[u8]) -> (&'static Encoding, bool) {
    if sample.len() >= 3 && sample[0] == 0xEF && sample[1] == 0xBB && sample[2] == 0xBF {
        return (UTF_8, true);
    }
    if sample.len() >= 2 && sample[0] == 0xFF && sample[1] == 0xFE {
        return (UTF_16LE, true);
    }
    if sample.len() >= 2 && sample[0] == 0xFE && sample[1] == 0xFF {
        return (UTF_16BE, true);
    }
    if sample.len() >= 4 {
        let s = &sample[..sample.len().min(4096)];
        let half = s.len() / 2;
        if half > 0 {
            let zeros_even = s.iter().step_by(2).filter(|&&b| b == 0).count();
            let zeros_odd = s.iter().skip(1).step_by(2).filter(|&&b| b == 0).count();
            if zeros_odd > half / 3 && zeros_even == 0 {
                return (UTF_16LE, false);
            }
            if zeros_even > half / 3 && zeros_odd == 0 {
                return (UTF_16BE, false);
            }
        }
    }
    if !sample.contains(&0) {
        let valid = match std::str::from_utf8(sample) {
            Ok(_) => true,
            Err(e) => e.error_len().is_none() && e.valid_up_to() + 3 >= sample.len(),
        };
        if valid {
            return (UTF_8, false);
        }
    }
    let mut det = chardetng::EncodingDetector::new();
    det.feed(sample, true);
    let guess = det.guess(None, true);
    let mut candidate: &'static Encoding = guess;
    if candidate != GB18030 && candidate != UTF_8 && candidate != BIG5 && candidate != EUC_KR && candidate != SHIFT_JIS && candidate != EUC_JP {
        let (_t, _, had_err) = GB18030.decode(sample);
        if !had_err {
            candidate = GB18030;
        }
    }
    (candidate, false)
}

pub fn detect_eol(text: &str) -> &'static str {
    let bytes = text.as_bytes();
    let mut crlf = 0usize;
    let mut lf = 0usize;
    let mut cr = 0usize;
    let mut i = 0;
    while i < bytes.len() {
        if bytes[i] == b'\r' {
            if i + 1 < bytes.len() && bytes[i + 1] == b'\n' {
                crlf += 1;
                i += 2;
                continue;
            } else {
                cr += 1;
            }
        } else if bytes[i] == b'\n' {
            lf += 1;
        }
        i += 1;
    }
    if crlf == 0 && lf == 0 && cr == 0 {
        return "lf";
    }
    if crlf >= lf && crlf >= cr {
        "crlf"
    } else if lf >= cr {
        "lf"
    } else {
        "cr"
    }
}

pub fn normalize_eol(text: &str) -> String {
    if !text.contains('\r') {
        return text.to_string();
    }
    let mut out = String::with_capacity(text.len());
    let mut chars = text.chars().peekable();
    while let Some(c) = chars.next() {
        if c == '\r' {
            if chars.peek() == Some(&'\n') {
                chars.next();
            }
            out.push('\n');
        } else {
            out.push(c);
        }
    }
    out
}

fn strip_bom<'a>(bytes: &'a [u8], enc: &'static Encoding) -> (bool, &'a [u8]) {
    if bytes.len() >= 3 && bytes[0] == 0xEF && bytes[1] == 0xBB && bytes[2] == 0xBF {
        return (true, &bytes[3..]);
    }
    if enc == UTF_16LE || enc == UTF_16BE {
        let le = bytes.len() >= 2 && bytes[0] == 0xFF && bytes[1] == 0xFE;
        let be = bytes.len() >= 2 && bytes[0] == 0xFE && bytes[1] == 0xFF;
        if enc == UTF_16LE && le {
            return (true, &bytes[2..]);
        }
        if enc == UTF_16BE && be {
            return (true, &bytes[2..]);
        }
    } else {
        if bytes.len() >= 2 && bytes[0] == 0xFF && bytes[1] == 0xFE {
            return (true, &bytes[2..]);
        }
        if bytes.len() >= 2 && bytes[0] == 0xFE && bytes[1] == 0xFF {
            return (true, &bytes[2..]);
        }
    }
    (false, bytes)
}

/// Guess an encoding for raw bytes. Returns (encoding, bom, replacement_count, text_with_native_eol).
pub fn decode_auto(bytes: &[u8]) -> DecodeResult {
    // 1. BOM
    if bytes.len() >= 3 && bytes[0] == 0xEF && bytes[1] == 0xBB && bytes[2] == 0xBF {
        return finish_auto(bytes, UTF_8, true);
    }
    if bytes.len() >= 2 && bytes[0] == 0xFF && bytes[1] == 0xFE {
        return finish_auto(bytes, UTF_16LE, true);
    }
    if bytes.len() >= 2 && bytes[0] == 0xFE && bytes[1] == 0xFF {
        return finish_auto(bytes, UTF_16BE, true);
    }
    // 2. Valid UTF-8 without NUL
    if !bytes.contains(&0) && std::str::from_utf8(bytes).is_ok() {
        return finish_auto(bytes, UTF_8, false);
    }
    // 3. Look for UTF-16 without BOM (many NULs at odd or even positions)
    if bytes.len() >= 4 && bytes.len() % 2 == 0 {
        let sample = &bytes[..bytes.len().min(4096)];
        let zeros_even = sample.iter().step_by(2).filter(|&&b| b == 0).count();
        let zeros_odd = sample.iter().skip(1).step_by(2).filter(|&&b| b == 0).count();
        let half = sample.len() / 2;
        if half > 0 && zeros_odd > half / 3 && zeros_even == 0 {
            return finish_auto(bytes, UTF_16LE, false);
        }
        if half > 0 && zeros_even > half / 3 && zeros_odd == 0 {
            return finish_auto(bytes, UTF_16BE, false);
        }
    }
    // 4. chardetng
    let mut det = chardetng::EncodingDetector::new();
    det.feed(bytes, true);
    let guess = det.guess(None, true);
    let mut candidate: &'static Encoding = guess;
    // Chinese files: chardetng often mislabels short GBK as windows-1252; prefer GB18030 when it decodes losslessly.
    if candidate != GB18030 && candidate != UTF_8 && candidate != BIG5 && candidate != EUC_KR && candidate != SHIFT_JIS && candidate != EUC_JP {
        let (_t, _, had_err) = GB18030.decode(bytes);
        if !had_err {
            candidate = GB18030;
        }
    }
    let mut res = finish_auto(bytes, candidate, false);
    // If the guess produced replacement chars, try other CJK candidates
    if res.replacement_count > 0 {
        for alt in [GB18030, BIG5, UTF_8, SHIFT_JIS, EUC_KR, EUC_JP] {
            if alt == candidate {
                continue;
            }
            let (_t, _, err) = alt.decode(bytes);
            if !err {
                return finish_auto(bytes, alt, false);
            }
        }
    }
    res.encoding = canonical_id(res.encoding_name).unwrap_or("utf-8");
    res
}

fn finish_auto(bytes: &[u8], enc: &'static Encoding, bom: bool) -> DecodeResult {
    let (bom_found, data) = strip_bom(bytes, enc);
    let (text, had_err) = enc.decode_without_bom_handling(data);
    let (text, repl) = if had_err {
        let t = text.into_owned();
        let count = t.matches('\u{FFFD}').count();
        (t, count)
    } else {
        (text.into_owned(), 0)
    };
    let eol = detect_eol(&text);
    let text = normalize_eol(&text);
    let name = enc.name();
    DecodeResult {
        encoding: canonical_id(name).unwrap_or_else(|| {
            if enc == UTF_8 { "utf-8" } else { "utf-8" }
        }),
        encoding_name: name,
        bom: bom || bom_found,
        eol,
        text,
        replacement_count: repl,
    }
}

/// Decode with an explicit encoding label. `bom` None = auto-detect BOM for that encoding.
pub fn decode_with(bytes: &[u8], label: &str, bom: Option<bool>) -> Result<DecodeResult, ApiError> {
    let entry = lookup(label).ok_or_else(|| ApiError::bad_request(format!("不支持的编码：{label}")))?;
    let enc = entry.enc;
    let (bom_found, data) = strip_bom(bytes, enc);
    let has_bom = if bom == Some(false) { false } else { bom_found };
    let (text, had_err) = enc.decode_without_bom_handling(data);
    let (text, repl) = if had_err {
        let t = text.into_owned();
        let count = t.matches('\u{FFFD}').count();
        (t, count)
    } else {
        (text.into_owned(), 0)
    };
    let eol = detect_eol(&text);
    let text = normalize_eol(&text);
    Ok(DecodeResult {
        encoding: entry.id,
        encoding_name: entry.name,
        bom: has_bom,
        eol,
        text,
        replacement_count: repl,
    })
}

pub struct EncodeError {
    pub char_index: usize,
    pub line: usize,
    pub column: usize,
    pub ch: char,
}

/// Encode normalized text (with \n) into bytes with target encoding/BOM/EOL.
pub fn encode_with(text: &str, label: &str, bom: bool, eol: &str) -> Result<Vec<u8>, ApiError> {
    let entry = lookup(label).ok_or_else(|| ApiError::bad_request(format!("不支持的编码：{label}")))?;
    let enc = entry.enc;

    // EOL conversion for non-UTF-16 first? encoding_rs encodes U+000D/LF fine.
    let mut normalized = String::with_capacity(text.len() + 16);
    match eol {
        "crlf" => {
            for c in text.chars() {
                if c == '\n' {
                    normalized.push_str("\r\n");
                } else {
                    normalized.push(c);
                }
            }
        }
        "cr" => {
            for c in text.chars() {
                if c == '\n' {
                    normalized.push('\r');
                } else {
                    normalized.push(c);
                }
            }
        }
        _ => normalized.push_str(text),
    }

    let (bytes, _enc, had_errors) = enc.encode(&normalized);
    if had_errors {
        // locate first unrepresentable char (in original text coordinates)
        let chars: Vec<(usize, char)> = text.char_indices().collect();
        for (ci, &(idx, ch)) in chars.iter().enumerate() {
            if ch == '\n' {
                continue;
            }
            let mut buf = [0u8; 4];
            let s = ch.encode_utf8(&mut buf);
            let (cow, _, err) = enc.encode(s);
            let _ = cow;
            if err {
                let before = &text[..idx];
                let line = before.matches('\n').count() + 1;
                let column = before.rsplit('\n').next().map(|s| s.chars().count()).unwrap_or(0) + 1;
                return Err(ApiError::new(
                    axum::http::StatusCode::UNPROCESSABLE_ENTITY,
                    "encoding_error",
                    format!("当前编码（{}）无法表示字符「{ch}」（U+{:04X}），请改用 UTF-8 保存", entry.name, ch as u32),
                )
                .with_detail(json!({"charIndex": ci, "line": line, "column": column, "char": ch.to_string(), "codePoint": ch as u32, "encoding": entry.id})));
            }
        }
        return Err(ApiError::new(
            axum::http::StatusCode::UNPROCESSABLE_ENTITY,
            "encoding_error",
            format!("当前编码（{}）无法表示部分字符，请改用 UTF-8 保存", entry.name),
        ));
    }

    let mut out = Vec::with_capacity(bytes.len() + 4);
    if bom {
        if enc == UTF_8 {
            out.extend_from_slice(&[0xEF, 0xBB, 0xBF]);
        } else if enc == UTF_16LE {
            out.extend_from_slice(&[0xFF, 0xFE]);
        } else if enc == UTF_16BE {
            out.extend_from_slice(&[0xFE, 0xFF]);
        }
    }
    out.extend_from_slice(&bytes);
    Ok(out)
}

// ---------- binary / image detection ----------

const IMAGE_EXTS: &[(&str, &str)] = &[
    ("png", "image/png"),
    ("jpg", "image/jpeg"),
    ("jpeg", "image/jpeg"),
    ("gif", "image/gif"),
    ("webp", "image/webp"),
    ("bmp", "image/bmp"),
    ("svg", "image/svg+xml"),
    ("ico", "image/x-icon"),
    ("avif", "image/avif"),
    ("tif", "image/tiff"),
    ("tiff", "image/tiff"),
];

pub fn ext_lower(name: &str) -> String {
    match name.rfind('.') {
        Some(i) if i + 1 < name.len() => name[i + 1..].to_ascii_lowercase(),
        _ => String::new(),
    }
}

pub fn image_mime(name: &str, bytes: &[u8]) -> Option<&'static str> {
    let ext = ext_lower(name);
    let by_ext = IMAGE_EXTS.iter().find(|(e, _)| *e == ext).map(|(_, m)| *m)?;
    // verify magic for binary formats; SVG is text
    if by_ext == "image/svg+xml" {
        let head = &bytes[..bytes.len().min(512)];
        let s = String::from_utf8_lossy(head).to_ascii_lowercase();
        if s.contains("<svg") || s.contains("<?xml") {
            return Some(by_ext);
        }
        return None;
    }
    let magic_ok = match by_ext {
        "image/png" => bytes.starts_with(&[0x89, b'P', b'N', b'G']),
        "image/jpeg" => bytes.starts_with(&[0xFF, 0xD8, 0xFF]),
        "image/gif" => bytes.starts_with(b"GIF8"),
        "image/webp" => bytes.len() >= 12 && &bytes[0..4] == b"RIFF" && &bytes[8..12] == b"WEBP",
        "image/bmp" => bytes.starts_with(b"BM"),
        "image/x-icon" => bytes.starts_with(&[0, 0, 1, 0]),
        "image/avif" => bytes.len() >= 12 && &bytes[4..8] == b"ftyp",
        "image/tiff" => bytes.starts_with(&[0x49, 0x49, 0x2A, 0x00]) || bytes.starts_with(&[0x4D, 0x4D, 0x00, 0x2A]),
        _ => true,
    };
    if magic_ok {
        Some(by_ext)
    } else {
        None
    }
}

pub fn looks_binary(bytes: &[u8]) -> bool {
    let sample = &bytes[..bytes.len().min(8192)];
    if sample.is_empty() {
        return false;
    }
    // UTF-16 BOM => text
    if sample.len() >= 2 && ((sample[0] == 0xFF && sample[1] == 0xFE) || (sample[0] == 0xFE && sample[1] == 0xFF)) {
        return false;
    }
    if sample.contains(&0) {
        return true;
    }
    let mut ctrl = 0usize;
    for &b in sample {
        if b < 0x09 || (b > 0x0D && b < 0x20) || b == 0x7F {
            ctrl += 1;
        }
    }
    (ctrl as f64 / sample.len() as f64) > 0.10
}
