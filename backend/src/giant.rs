use crate::error::ApiError;
use crate::search::compile_search;
use crate::textcodec;
use axum::body::Body;
use axum::extract::{Query, State};
use axum::http::{header, HeaderValue};
use axum::response::{IntoResponse, Response};
use axum::Json;
use encoding_rs::{CoderResult, Encoding, UTF_16BE, UTF_16LE, UTF_8};
use serde::Deserialize;
use serde_json::{json, Value};
use std::collections::HashMap;
use std::fs::{self, File};
use std::io::{Read, Seek, SeekFrom};
use std::path::Path;
use std::sync::{Arc, Mutex, OnceLock};
use std::time::Instant;
use tokio::sync::mpsc;

const INDEX_BUF: usize = 1 << 20;
const MAX_BACKTRACK: u64 = 256 * 1024;

fn encoded_len(s: &str, enc: &'static Encoding) -> usize {
    if enc == UTF_8 {
        s.len()
    } else if is_utf16(enc) {
        s.encode_utf16().count() * 2
    } else {
        enc.encode(s).0.len()
    }
}

fn decode_into(dec: &mut encoding_rs::Decoder, mut bytes: &[u8], last: bool, out: &mut String) {
    for _ in 0..64 {
        let want = dec.max_utf8_buffer_length(bytes.len()).unwrap_or(bytes.len() * 4 + 16).max(16);
        out.reserve(want);
        let (res, read, _replaced) = dec.decode_to_string(bytes, out, last);
        bytes = &bytes[read..];
        if matches!(res, CoderResult::InputEmpty) && bytes.is_empty() {
            return;
        }
        if read == 0 && !matches!(res, CoderResult::OutputFull) {
            return;
        }
    }
}

/* ======================= line index (cached) ======================= */

struct LineIndex {
    size: u64,
    mtime_ms: u64,
    starts: Vec<u64>,
    eol: &'static str,
}

fn index_cache() -> &'static Mutex<HashMap<String, Arc<LineIndex>>> {
    static CACHE: OnceLock<Mutex<HashMap<String, Arc<LineIndex>>>> = OnceLock::new();
    CACHE.get_or_init(|| Mutex::new(HashMap::new()))
}

fn is_utf16(enc: &'static Encoding) -> bool {
    enc == UTF_16LE || enc == UTF_16BE
}

fn build_index(p: &Path, enc: &'static Encoding, size: u64, mtime_ms: u64) -> std::io::Result<LineIndex> {
    let mut f = File::open(p)?;
    let mut buf = vec![0u8; INDEX_BUF];
    let mut starts: Vec<u64> = vec![0];
    let mut crlf = 0u64;
    let mut lf = 0u64;
    let mut cr = 0u64;
    let mut pending_cr = false;
    if is_utf16(enc) {
        let le = enc == UTF_16LE;
        let mut unit_pos = 0u64;
        let mut pending: Option<u8> = None;
        loop {
            let n = f.read(&mut buf)?;
            if n == 0 {
                break;
            }
            let mut idx = 0usize;
            loop {
                let (b0, b1) = if let Some(pb) = pending.take() {
                    if idx >= n {
                        pending = Some(pb);
                        break;
                    }
                    let b1 = buf[idx];
                    idx += 1;
                    (pb, b1)
                } else {
                    if idx + 1 >= n {
                        if idx < n {
                            pending = Some(buf[idx]);
                        }
                        break;
                    }
                    let b0 = buf[idx];
                    let b1 = buf[idx + 1];
                    idx += 2;
                    (b0, b1)
                };
                let unit = if le { (b0 as u16) | ((b1 as u16) << 8) } else { ((b0 as u16) << 8) | (b1 as u16) };
                let at = unit_pos;
                unit_pos += 2;
                if pending_cr {
                    pending_cr = false;
                    if unit == 0x000A {
                        crlf += 1;
                        starts.push(at + 2);
                        continue;
                    }
                    cr += 1;
                    starts.push(at);
                }
                if unit == 0x000D {
                    pending_cr = true;
                } else if unit == 0x000A {
                    lf += 1;
                    starts.push(at + 2);
                }
            }
        }
        if pending_cr {
            cr += 1;
            starts.push(unit_pos);
        }
    } else {
        let mut pos = 0u64;
        loop {
            let n = f.read(&mut buf)?;
            if n == 0 {
                break;
            }
            for i in 0..n {
                let b = buf[i];
                let at = pos + i as u64;
                if pending_cr {
                    pending_cr = false;
                    if b == b'\n' {
                        crlf += 1;
                        starts.push(at + 1);
                        continue;
                    }
                    cr += 1;
                    starts.push(at);
                }
                if b == b'\r' {
                    pending_cr = true;
                } else if b == b'\n' {
                    lf += 1;
                    starts.push(at + 1);
                }
            }
            pos += n as u64;
        }
        if pending_cr {
            cr += 1;
            starts.push(pos);
        }
    }
    let eol = if crlf == 0 && lf == 0 && cr == 0 {
        "lf"
    } else if crlf >= lf && crlf >= cr {
        "crlf"
    } else if lf >= cr {
        "lf"
    } else {
        "cr"
    };
    Ok(LineIndex { size, mtime_ms, starts, eol })
}

fn get_index(p: &Path, enc: &'static Encoding, size: u64, mtime_ms: u64) -> Result<Arc<LineIndex>, ApiError> {
    let enc_id = textcodec::canonical_id(enc.name()).unwrap_or("utf-8");
    let key = format!("{}\u{1}{}", p.to_string_lossy(), enc_id);
    if let Ok(cache) = index_cache().lock() {
        if let Some(ix) = cache.get(&key) {
            if ix.size == size && ix.mtime_ms == mtime_ms {
                return Ok(ix.clone());
            }
        }
    }
    let ix = Arc::new(build_index(p, enc, size, mtime_ms)?);
    if let Ok(mut cache) = index_cache().lock() {
        if cache.len() >= 6 {
            if let Some(k) = cache.keys().next().cloned() {
                cache.remove(&k);
            }
        }
        cache.insert(key, ix.clone());
    }
    Ok(ix)
}

/* ======================= range window ======================= */

fn mtime_ms_of(meta: &fs::Metadata) -> u64 {
    meta.modified()
        .ok()
        .and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok())
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

fn bom_len(enc: &'static Encoding, head: &[u8]) -> usize {
    if enc == UTF_8 {
        if head.len() >= 3 && head[0] == 0xEF && head[1] == 0xBB && head[2] == 0xBF {
            return 3;
        }
    } else if enc == UTF_16LE {
        if head.len() >= 2 && head[0] == 0xFF && head[1] == 0xFE {
            return 2;
        }
    } else if enc == UTF_16BE {
        if head.len() >= 2 && head[0] == 0xFE && head[1] == 0xFF {
            return 2;
        }
    }
    0
}

fn read_at(f: &mut File, offset: u64, len: usize) -> std::io::Result<Vec<u8>> {
    f.seek(SeekFrom::Start(offset))?;
    let mut buf = vec![0u8; len];
    let mut n = 0usize;
    while n < len {
        let r = f.read(&mut buf[n..])?;
        if r == 0 {
            break;
        }
        n += r;
    }
    buf.truncate(n);
    Ok(buf)
}

/// Resolve the effective encoding: explicit label or auto-sniff from the file head.
pub fn resolve_encoding(p: &Path, label: Option<&str>) -> Result<(&'static Encoding, bool), ApiError> {
    let explicit = label.filter(|s| !s.is_empty() && *s != "auto");
    let mut f = File::open(p)?;
    let head = read_at(&mut f, 0, 64 * 1024)?;
    if let Some(l) = explicit {
        let entry = textcodec::lookup(l).ok_or_else(|| ApiError::bad_request(format!("不支持的编码：{l}")))?;
        return Ok((entry.enc, bom_len(entry.enc, &head) > 0));
    }
    let (enc, bom) = textcodec::sniff_encoding(&head);
    Ok((enc, bom || bom_len(enc, &head) > 0))
}

fn trim_char_boundary(buf: &mut Vec<u8>, enc: &'static Encoding) {
    if is_utf16(enc) {
        if buf.len() % 2 == 1 {
            buf.pop();
        }
        return;
    }
    if enc == UTF_8 {
        let mut k = 0;
        while k < 3 && !buf.is_empty() && (buf[buf.len() - 1] & 0xC0) == 0x80 {
            buf.pop();
            k += 1;
        }
        if let Some(&last) = buf.last() {
            let need = if last >= 0xF0 {
                4
            } else if last >= 0xE0 {
                3
            } else if last >= 0xC0 {
                2
            } else {
                1
            };
            let mut have = 1usize;
            let mut i = buf.len() - 1;
            while have < need && i > 0 && (buf[i - 1] & 0xC0) == 0x80 {
                i -= 1;
                have += 1;
            }
            if have < need {
                buf.truncate(i);
            }
        }
    }
}

/// Find the end (relative index) of the last complete line terminator fully inside `buf`.
fn last_line_break(buf: &[u8], enc: &'static Encoding) -> Option<usize> {
    if is_utf16(enc) {
        let le = enc == UTF_16LE;
        let units = buf.len() / 2;
        let mut ui = units;
        while ui > 0 {
            ui -= 1;
            let b0 = buf[ui * 2];
            let b1 = buf[ui * 2 + 1];
            let unit = if le { (b0 as u16) | ((b1 as u16) << 8) } else { ((b0 as u16) << 8) | (b1 as u16) };
            if unit == 0x000A {
                return Some((ui + 1) * 2);
            }
            if unit == 0x000D {
                if ui + 1 >= units {
                    // trailing CR may pair with LF in the next chunk: keep looking earlier
                    continue;
                }
                let n0 = buf[(ui + 1) * 2];
                let n1 = buf[(ui + 1) * 2 + 1];
                let next = if le { (n0 as u16) | ((n1 as u16) << 8) } else { ((n0 as u16) << 8) | (n1 as u16) };
                if next != 0x000A {
                    return Some((ui + 1) * 2);
                }
            }
        }
        return None;
    }
    let mut i = buf.len();
    while i > 0 {
        i -= 1;
        if buf[i] == b'\n' {
            return Some(i + 1);
        }
        if buf[i] == b'\r' {
            if i + 1 >= buf.len() {
                continue;
            }
            if buf[i + 1] != b'\n' {
                return Some(i + 1);
            }
        }
    }
    None
}

pub struct RangeRequest {
    pub offset: u64,
    pub line: Option<u64>,
    pub before: Option<u64>,
    pub length: u64,
    pub encoding: Option<String>,
}

pub fn read_range_sync(p: &Path, q: &RangeRequest) -> Result<Value, ApiError> {
    let meta = fs::metadata(p)?;
    if meta.is_dir() {
        return Err(ApiError::bad_request("目标是目录"));
    }
    let size = meta.len();
    let mtime_ms = mtime_ms_of(&meta);
    let (enc, bom) = resolve_encoding(p, q.encoding.as_deref())?;
    let index = get_index(p, enc, size, mtime_ms)?;
    let total_lines = index.starts.len() as u64;
    let length = q.length.clamp(4096, 4 * 1024 * 1024);

    let mut partial_start = false;
    let mut start: u64;
    let mut end_anchor: u64 = size;
    let mut before_mode = false;
    if let Some(before) = q.before {
        before_mode = true;
        end_anchor = before.min(size);
        let raw = end_anchor.saturating_sub(length);
        let li = index.starts.partition_point(|&s| s <= raw).saturating_sub(1);
        start = index.starts[li];
    } else {
        let line_start = if let Some(line) = q.line.filter(|l| *l > 0) {
            let li = (line - 1).min(total_lines.saturating_sub(1)) as usize;
            index.starts[li]
        } else {
            q.offset.min(size)
        };
        start = line_start;
        if size > 0 {
            let li = index.starts.partition_point(|&s| s <= line_start).saturating_sub(1);
            let ls = index.starts[li];
            if line_start - ls <= MAX_BACKTRACK {
                start = ls;
            } else {
                start = line_start;
                partial_start = true;
            }
        }
    }

    let to_read = if before_mode {
        end_anchor.saturating_sub(start) as usize
    } else {
        length.min(size.saturating_sub(start)) as usize
    };
    let mut f = File::open(p)?;
    let mut buf = read_at(&mut f, start, to_read)?;
    let mut end = start + buf.len() as u64;
    let mut truncated_line = false;
    if buf.is_empty() {
        end = start;
    } else if end < size {
        match last_line_break(&buf, enc) {
            Some(cut) if cut > 0 => {
                if cut < buf.len() {
                    buf.truncate(cut);
                    end = start + cut as u64;
                }
            }
            _ => {
                truncated_line = true;
                trim_char_boundary(&mut buf, enc);
                end = start + buf.len() as u64;
            }
        }
    }
    if before_mode {
        end_anchor = end;
    }
    let _ = end_anchor;
    let data = if start == 0 {
        let bl = bom_len(enc, &buf).min(buf.len());
        &buf[bl..]
    } else {
        &buf[..]
    };
    let (text_cow, _err) = enc.decode_without_bom_handling(data);
    let mut text = text_cow.into_owned();
    if end < size {
        // Drop the trailing terminator of a non-final page so its last displayed line number matches lastLine.
        if text.ends_with('\n') { text.pop(); if text.ends_with('\r') { text.pop(); } }
        else if text.ends_with('\r') { text.pop(); }
    }
    let first_line = (index.starts.partition_point(|&s| s <= start) as u64).max(1);
    let last_line = if end <= start {
        first_line
    } else if end >= size {
        total_lines.max(first_line)
    } else {
        (index.starts.partition_point(|&s| s < end) as u64).max(first_line)
    };
    Ok(json!({
        "path": p.to_string_lossy(),
        "offset": start,
        "end": end,
        "size": size,
        "mtimeMs": mtime_ms,
        "text": text,
        "encoding": textcodec::canonical_id(enc.name()).unwrap_or("utf-8"),
        "bom": bom,
        "eol": index.eol,
        "firstLine": first_line,
        "lastLine": last_line,
        "totalLines": total_lines,
        "eof": end >= size,
        "truncatedLine": truncated_line,
        "partialStart": partial_start,
    }))
}

/* ======================= single-file streaming search ======================= */

#[derive(Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct GiantSearchQuery {
    pub path: String,
    #[serde(default)]
    pub q: String,
    #[serde(default)]
    pub regex: Option<String>,
    #[serde(default)]
    pub case: Option<String>,
    #[serde(default)]
    pub whole_word: Option<String>,
    #[serde(default)]
    pub encoding: Option<String>,
    #[serde(default)]
    pub max: Option<usize>,
}

fn truthy(v: Option<&str>, default: bool) -> bool {
    match v {
        Some("1") | Some("true") | Some("yes") | Some("on") => true,
        Some("0") | Some("false") | Some("no") | Some("off") => false,
        _ => default,
    }
}

struct HitBuilder<'a> {
    regex: &'a regex::Regex,
}

impl<'a> HitBuilder<'a> {
    fn line_hits(&self, line: &str, line_no: u64, max_hits: usize, out: &mut Vec<Value>) -> bool {
        // returns true if hit limit was reached
        let trimmed = line.trim_end_matches(['\r', '\n']);
        for m in self.regex.find_iter(trimmed) {
            if m.start() == m.end() {
                continue;
            }
            if out.len() >= max_hits {
                return true;
            }
            let col = trimmed[..m.start()].chars().count();
            let end_col = trimmed[..m.end()].chars().count();
            let line_text: String = trimmed.chars().take(400).collect();
            let match_text: String = m.as_str().chars().take(200).collect();
            out.push(json!({
                "line": line_no,
                "column": col,
                "endColumn": end_col,
                "lineText": line_text,
                "matchText": match_text,
            }));
        }
        false
    }
}

/// Blocking search over a single file, emitting NDJSON events through `send`.
pub fn search_range_blocking(
    p: &Path,
    q: &GiantSearchQuery,
    regex: regex::Regex,
    send: &dyn Fn(Value) -> bool,
) {
    let started = Instant::now();
    let meta = match fs::metadata(p) {
        Ok(m) => m,
        Err(e) => {
            let _ = send(json!({"type":"error","message": format!("无法读取文件：{e}")}));
            return;
        }
    };
    let size = meta.len();
    let (enc, bom) = match resolve_encoding(p, q.encoding.as_deref()) {
        Ok(v) => v,
        Err(e) => {
            let _ = send(json!({"type":"error","message": e.message}));
            return;
        }
    };
    let max = q.max.unwrap_or(2000).clamp(1, 20000);
    let total_lines_hint = get_index(p, enc, size, mtime_ms_of(&meta)).map(|ix| ix.starts.len() as u64).unwrap_or(0);
    let enc_id = textcodec::canonical_id(enc.name()).unwrap_or("utf-8");
    if !send(json!({
        "type":"begin",
        "path": p.to_string_lossy(),
        "size": size,
        "encoding": enc_id,
        "bom": bom,
        "totalLines": total_lines_hint,
    })) {
        return;
    }
    let mut f = match File::open(p) {
        Ok(f) => f,
        Err(e) => {
            let _ = send(json!({"type":"error","message": format!("无法打开文件：{e}")}));
            return;
        }
    };
    let mut dec = enc.new_decoder_without_bom_handling();
    let mut carry = String::new();
    let mut line_no = 0u64;
    let mut file_pos = 0u64;
    let mut first_chunk = true;
    let mut hits: Vec<Value> = Vec::new();
    let mut total = 0usize;
    let mut truncated = false;
    let mut last_progress = Instant::now();
    let mut scanned_emit = 0u64;
    let builder = HitBuilder { regex: &regex };
    let chunk_size = 1 << 20;
    let mut raw = vec![0u8; chunk_size];

    let mut flush_hits = |hits: &mut Vec<Value>, total: &mut usize, send: &dyn Fn(Value) -> bool| -> bool {
        if hits.is_empty() {
            return true;
        }
        let count = hits.len();
        let batch = std::mem::take(hits);
        *total += count;
        send(json!({"type":"hits","hits": batch, "total": *total}))
    };

    'outer: loop {
        let n = match f.read(&mut raw) {
            Ok(n) => n,
            Err(_) => break,
        };
        if n == 0 {
            break;
        }
        let mut chunk: &[u8] = &raw[..n];
        if first_chunk {
            first_chunk = false;
            if bom {
                let bl = bom_len(enc, chunk);
                chunk = &chunk[bl..];
            }
        }
        file_pos += n as u64;
        let mut decoded = String::new();
        decode_into(&mut dec, chunk, false, &mut decoded);
        carry.push_str(&decoded);
        // process all complete lines in carry (slice-based, no per-line allocation)
        let mut pos = 0usize;
        loop {
            let Some(rel) = carry[pos..].find(|c: char| c == '\n' || c == '\r') else { break; };
            let sep = pos + rel;
            let is_cr = carry.as_bytes()[sep] == b'\r';
            let mut end = sep + 1;
            if is_cr {
                // a CR at the chunk boundary may be the first half of CRLF
                if end == carry.len() { break; }
                if carry.as_bytes()[end] == b'\n' { end += 1; }
            }
            line_no += 1;
            let remaining = max.saturating_sub(total);
            let hit_limit = builder.line_hits(&carry[pos..end], line_no, remaining, &mut hits);
            pos = end;
            if hit_limit {
                truncated = true;
                break 'outer;
            }
            if hits.len() >= 200 {
                if !flush_hits(&mut hits, &mut total, send) {
                    return;
                }
            }
        }
        if pos > 0 {
            carry.drain(..pos);
        }
        // very long line without newline: flush periodically to bound memory
        if carry.len() > 8 * 1024 * 1024 {
            let piece = std::mem::take(&mut carry);
            // continuation of the current (unfinished) line
            let remaining = max.saturating_sub(total);
            if builder.line_hits(&piece, line_no + 1, remaining, &mut hits) {
                truncated = true;
                break 'outer;
            }
            if hits.len() >= 200 {
                if !flush_hits(&mut hits, &mut total, send) {
                    return;
                }
            }
        }
        if last_progress.elapsed().as_millis() >= 250 && file_pos.saturating_sub(scanned_emit) >= 4 * 1024 * 1024 {
            scanned_emit = file_pos;
            last_progress = Instant::now();
            if !send(json!({"type":"progress","scanned": file_pos, "size": size, "total": total + hits.len()})) {
                return;
            }
        }
    }
    // flush decoder + trailing partial line
    let mut tail = String::new();
    decode_into(&mut dec, &[], true, &mut tail);
    carry.push_str(&tail);
    if !carry.is_empty() {
        line_no += 1;
        let remaining = max.saturating_sub(total);
        if builder.line_hits(&carry, line_no, remaining, &mut hits) {
            truncated = true;
        }
    }
    if !flush_hits(&mut hits, &mut total, send) {
        return;
    }
    let _ = send(json!({
        "type":"done",
        "totalMatches": total,
        "truncated": truncated,
        "totalLines": line_no.max(total_lines_hint),
        "elapsedMs": started.elapsed().as_millis() as u64,
    }));
}

pub async fn search_range(State(st): State<crate::app_state::AppState>, Query(q): Query<GiantSearchQuery>) -> Result<Response, ApiError> {
    let p = crate::paths::validate(&st.config, &q.path)?;
    let meta = fs::metadata(&p)?;
    if meta.is_dir() {
        return Err(ApiError::bad_request("目标是目录"));
    }
    let is_regex = truthy(q.regex.as_deref(), false);
    let case_sensitive = truthy(q.case.as_deref(), false);
    let whole_word = truthy(q.whole_word.as_deref(), false);
    let compiled = compile_search(&q.q, is_regex, case_sensitive, whole_word).map_err(ApiError::bad_request)?;
    let (tx, rx) = mpsc::channel::<String>(64);
    let q2 = q.clone();
    tokio::task::spawn_blocking(move || {
        let send = |v: Value| -> bool { tx.blocking_send(format!("{v}\n")).is_ok() };
        search_range_blocking(&p, &q2, compiled.regex, &send);
    });
    let stream = tokio_stream::wrappers::ReceiverStream::new(rx);
    let body = Body::from_stream(tokio_stream::StreamExt::map(stream, |s| Ok::<_, std::io::Error>(axum::body::Bytes::from(s))));
    let mut res = Response::new(body);
    res.headers_mut().insert(header::CONTENT_TYPE, HeaderValue::from_static("application/x-ndjson; charset=utf-8"));
    res.headers_mut().insert(header::CACHE_CONTROL, HeaderValue::from_static("no-cache"));
    Ok(res.into_response())
}

pub async fn read_range(State(st): State<crate::app_state::AppState>, Query(q): Query<RangeQuery>) -> Result<Json<Value>, ApiError> {
    let p = crate::paths::validate(&st.config, &q.path)?;
    let req = RangeRequest { offset: q.offset, line: q.line, before: q.before, length: q.length, encoding: q.encoding };
    let v = tokio::task::spawn_blocking(move || read_range_sync(&p, &req))
        .await
        .map_err(|e| ApiError::internal(format!("read-range task failed: {e}")))??;
    Ok(Json(v))
}

#[derive(Deserialize)]
pub struct RangeQuery {
    pub path: String,
    #[serde(default)]
    pub offset: u64,
    #[serde(default)]
    pub line: Option<u64>,
    #[serde(default)]
    pub before: Option<u64>,
    #[serde(default = "default_range_len")]
    pub length: u64,
    pub encoding: Option<String>,
}

fn default_range_len() -> u64 {
    1024 * 1024
}
