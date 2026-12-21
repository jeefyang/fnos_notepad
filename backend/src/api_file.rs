use crate::app_state::{AppState, WriteBody};
use crate::error::ApiError;
use crate::fsops;
use crate::paths;
use crate::state;
use crate::textcodec;
use axum::body::Body;
use axum::extract::{Query, State};
use axum::http::{header, HeaderValue, StatusCode};
use axum::response::{IntoResponse, Response};
use axum::Json;
use serde::Deserialize;
use serde_json::json;
use std::fs;
use std::io::{Read, Seek, SeekFrom, Write};
use std::path::Path;
use tokio::io::AsyncReadExt;

#[derive(Deserialize)]
pub struct ReadQuery {
    pub path: String,
    pub encoding: Option<String>,
    pub bom: Option<String>,
}

pub(crate) fn content_disposition(filename: &str, inline: bool) -> String {
    let kind = if inline { "inline" } else { "attachment" };
    let ascii: String = filename
        .chars()
        .map(|c| if c.is_ascii_alphanumeric() || matches!(c, '.' | '-' | '_' | ' ' | '(' | ')') { c } else { '_' })
        .collect();
    let encoded = percent_encode(filename);
    format!("{kind}; filename=\"{ascii}\"; filename*=UTF-8''{encoded}")
}

pub fn percent_encode(s: &str) -> String {
    let mut out = String::new();
    for b in s.as_bytes() {
        if b.is_ascii_alphanumeric() || matches!(b, b'-' | b'_' | b'.' | b'~') {
            out.push(*b as char);
        } else {
            out.push_str(&format!("%{b:02X}"));
        }
    }
    out
}

// GET /api/file/read
pub async fn read_file(State(st): State<AppState>, Query(q): Query<ReadQuery>) -> Result<Response, ApiError> {
    let p = paths::validate(&st.config, &q.path)?;
    let meta = fs::metadata(&p).map_err(|e| {
        if e.kind() == std::io::ErrorKind::PermissionDenied {
            ApiError::forbidden(format!("没有权限读取文件：{}", p.display()))
        } else {
            ApiError::from(e)
        }
    })?;
    if meta.is_dir() {
        return Err(ApiError::bad_request("目标是目录，不能按文件读取"));
    }
    let size = meta.len();
    let mtime = meta
        .modified()
        .ok()
        .and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok())
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0);
    let name = p.file_name().map(|s| s.to_string_lossy().to_string()).unwrap_or_default();

    // PDF: served via raw viewer; return binary metadata without reading contents
    if textcodec::ext_lower(&name) == "pdf" {
        let mut head = vec![0u8; size.min(4096) as usize];
        if let Ok(mut f) = fs::File::open(&p) {
            let _ = f.read_exact(&mut head);
        }
        let is_pdf = head.starts_with(b"%PDF-") || textcodec::ext_lower(&name) == "pdf";
        if is_pdf {
            return Ok(Json(json!({
                "path": p.to_string_lossy(),
                "name": name,
                "size": size,
                "mtimeMs": mtime,
                "binary": true,
                "image": false,
                "pdf": true,
                "mime": "application/pdf",
                "text": null,
            }))
            .into_response());
        }
    }

    // Image by extension + magic
    let ext_mime = {
        let ext = textcodec::ext_lower(&name);
        match ext.as_str() {
            "png" | "jpg" | "jpeg" | "gif" | "webp" | "bmp" | "svg" | "ico" | "avif" | "tif" | "tiff" => true,
            _ => false,
        }
    };
    if ext_mime {
        let mut head = vec![0u8; size.min(4096) as usize];
        if let Ok(mut f) = fs::File::open(&p) {
            let _ = f.read_exact(&mut head);
        }
        if let Some(mime) = textcodec::image_mime(&name, &head) {
            return Ok(Json(json!({
                "path": p.to_string_lossy(),
                "size": size,
                "mtimeMs": mtime,
                "binary": true,
                "image": true,
                "mime": mime,
                "text": null,
            }))
            .into_response());
        }
    }

    if size > st.config.max_full_read_bytes {
        return Err(ApiError::new(
            StatusCode::PAYLOAD_TOO_LARGE,
            "too_large",
            format!("文件超过整文件读取上限（{} MB）", st.config.max_full_read_bytes / 1024 / 1024),
        )
        .with_extra(json!({
            "meta": {
                "path": p.to_string_lossy(),
                "size": size,
                "mtimeMs": mtime,
                "maxFullReadBytes": st.config.max_full_read_bytes,
            }
        })));
    }

    let bytes = fs::read(&p)?;
    if let Some(label) = q.encoding.as_deref().filter(|s| !s.is_empty() && *s != "auto") {
        let bom_opt = match q.bom.as_deref() {
            Some("true") | Some("1") => Some(true),
            Some("false") | Some("0") => Some(false),
            _ => None,
        };
        let dec = textcodec::decode_with(&bytes, label, bom_opt)?;
        return Ok(Json(json!({
            "path": p.to_string_lossy(),
            "name": name,
            "size": size,
            "mtimeMs": mtime,
            "encoding": dec.encoding,
            "encodingName": dec.encoding_name,
            "bom": dec.bom,
            "eol": dec.eol,
            "text": dec.text,
            "replacementCount": dec.replacement_count,
            "binary": false,
            "image": false,
            "mime": "text/plain",
            "readonly": meta.permissions().readonly(),
        }))
        .into_response());
    }

    // auto: detect image by magic for files with image extension handled above; then binary check
    if textcodec::looks_binary(&bytes) {
        return Ok(Json(json!({
            "path": p.to_string_lossy(),
            "name": name,
            "size": size,
            "mtimeMs": mtime,
            "binary": true,
            "image": false,
            "mime": "application/octet-stream",
            "text": null,
        }))
        .into_response());
    }
    let dec = textcodec::decode_auto(&bytes);
    Ok(Json(json!({
        "path": p.to_string_lossy(),
        "name": name,
        "size": size,
        "mtimeMs": mtime,
        "encoding": dec.encoding,
        "encodingName": dec.encoding_name,
        "bom": dec.bom,
        "eol": dec.eol,
        "text": dec.text,
        "replacementCount": dec.replacement_count,
        "binary": false,
        "image": false,
        "mime": "text/plain",
        "readonly": meta.permissions().readonly(),
    }))
    .into_response())
}

fn is_utf8_cont(b: u8) -> bool {
    (b & 0xC0) == 0x80
}

// GET /api/file/tail
#[derive(Deserialize)]
pub struct TailQuery {
    pub path: String,
    #[serde(default)]
    pub offset: u64,
    pub encoding: Option<String>,
    /// File size the client last saw; if disk size < this and offset > 0 => reset.
    #[serde(default)]
    pub since_size: Option<u64>,
}

pub async fn tail_file(State(st): State<AppState>, Query(q): Query<TailQuery>) -> Result<Json<serde_json::Value>, ApiError> {
    let p = paths::validate(&st.config, &q.path)?;
    let meta = fs::metadata(&p)?;
    if meta.is_dir() {
        return Err(ApiError::bad_request("目标是目录"));
    }
    let size = meta.len();
    let mtime = meta
        .modified()
        .ok()
        .and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok())
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0);
    let mut offset = q.offset;
    let mut reset = false;
    if let Some(since) = q.since_size {
        if size < since {
            offset = 0;
            reset = true;
        }
    }
    if size < offset {
        offset = 0;
        reset = true;
    }
    if offset == size {
        return Ok(Json(json!({
            "offset": offset, "size": size, "mtimeMs": mtime, "text": "", "reset": reset
        })));
    }
    let max = 1024 * 1024u64;
    let want = (size - offset).min(max);
    let mut f = fs::File::open(&p)?;
    f.seek(SeekFrom::Start(offset))?;
    let mut buf = vec![0u8; want as usize];
    let mut n = 0usize;
    while n < want as usize {
        let r = f.read(&mut buf[n..])?;
        if r == 0 {
            break;
        }
        n += r;
    }
    buf.truncate(n);
    // avoid splitting a UTF-8 multibyte char at the tail when we hit the 1MB cap
    if offset + n as u64 == size {
        // whole tail consumed
    } else if let Some(label) = q.encoding.as_deref().filter(|s| !s.is_empty() && *s != "auto") {
        let _ = label;
    } else {
        let mut k = 0;
        while k < 3 && !buf.is_empty() && is_utf8_cont(*buf.last().unwrap()) {
            buf.pop();
            k += 1;
        }
    }
    let enc = match q.encoding.as_deref().filter(|s| !s.is_empty() && *s != "auto") {
        Some(l) => textcodec::lookup(l).ok_or_else(|| ApiError::bad_request("不支持的编码"))?.enc,
        None => {
            // sniff BOM only; assume UTF-8 (log files) unless BOM indicates UTF-16
            if buf.starts_with(&[0xFF, 0xFE]) {
                encoding_rs::UTF_16LE
            } else if buf.starts_with(&[0xFE, 0xFF]) {
                encoding_rs::UTF_16BE
            } else {
                encoding_rs::UTF_8
            }
        }
    };
    let (text, _err) = enc.decode_without_bom_handling(&buf);
    Ok(Json(json!({
        "offset": offset + buf.len() as u64,
        "size": size,
        "mtimeMs": mtime,
        "text": text,
        "reset": reset,
    })))
}

// GET /api/file/raw
#[derive(Deserialize)]
pub struct RawQuery {
    pub path: String,
    #[serde(default)]
    pub download: Option<String>,
}

pub async fn raw_file(State(st): State<AppState>, Query(q): Query<RawQuery>, headers: axum::http::HeaderMap) -> Result<Response, ApiError> {
    let p = paths::validate(&st.config, &q.path)?;
    let meta = fs::metadata(&p)?;
    if meta.is_dir() {
        return Err(ApiError::bad_request("目标是目录"));
    }
    let name = p.file_name().map(|s| s.to_string_lossy().to_string()).unwrap_or_else(|| "file".into());
    let mime = mime_guess::from_path(&name).first_or_octet_stream();
    let download = matches!(q.download.as_deref(), Some("1") | Some("true"));
    let size = meta.len();
    let mut start = 0u64;
    let mut end = size.saturating_sub(1);
    let mut partial = false;
    if let Some(range) = headers.get(header::RANGE).and_then(|v| v.to_str().ok()) {
        if let Some(rest) = range.strip_prefix("bytes=") {
            let part = rest.split(',').next().unwrap_or("");
            let mut it = part.split('-');
            let a = it.next().unwrap_or("").trim();
            let b = it.next().unwrap_or("").trim();
            if let Ok(s) = a.parse::<u64>() {
                start = s.min(size.saturating_sub(1));
                if let Ok(e) = b.parse::<u64>() {
                    end = e.min(size.saturating_sub(1));
                }
                if start <= end {
                    partial = true;
                }
            } else if let Ok(suffix) = b.parse::<u64>() {
                start = size.saturating_sub(suffix);
                partial = true;
            }
        }
    }
    if size == 0 {
        let mut res = Response::new(Body::empty());
        res.headers_mut().insert(header::CONTENT_TYPE, HeaderValue::from_str(mime.as_ref()).unwrap_or(HeaderValue::from_static("application/octet-stream")));
        res.headers_mut().insert(header::CONTENT_LENGTH, HeaderValue::from_static("0"));
        return Ok(res);
    }
    let len = end - start + 1;
    let mut f = fs::File::open(&p)?;
    f.seek(SeekFrom::Start(start))?;
    let reader = tokio::fs::File::from_std(f).take(len);
    let stream = tokio_util::io::ReaderStream::with_capacity(reader, 64 * 1024);
    let body = Body::from_stream(stream);
    let mut res = Response::new(body);
    let h = res.headers_mut();
    h.insert(header::CONTENT_TYPE, HeaderValue::from_str(mime.as_ref()).unwrap_or(HeaderValue::from_static("application/octet-stream")));
    h.insert(header::ACCEPT_RANGES, HeaderValue::from_static("bytes"));
    h.insert(header::CONTENT_LENGTH, HeaderValue::from_str(&len.to_string()).unwrap_or(HeaderValue::from_static("0")));
    h.insert(header::CACHE_CONTROL, HeaderValue::from_static("no-cache"));
    let is_image = textcodec::ext_lower(&name);
    let inline_ok = matches!(is_image.as_str(), "png" | "jpg" | "jpeg" | "gif" | "webp" | "bmp" | "svg" | "ico" | "avif" | "pdf");
    if let Ok(cd) = HeaderValue::from_str(&content_disposition(&name, inline_ok && !download)) {
        h.insert(header::CONTENT_DISPOSITION, cd);
    }
    if partial {
        *res.status_mut() = StatusCode::PARTIAL_CONTENT;
        if let Ok(cr) = HeaderValue::from_str(&format!("bytes {start}-{end}/{size}")) {
            res.headers_mut().insert(header::CONTENT_RANGE, cr);
        }
    }
    Ok(res)
}

// PUT /api/file/write
pub async fn write_file(State(st): State<AppState>, Json(body): Json<WriteBody>) -> Result<Json<serde_json::Value>, ApiError> {
    let p = paths::validate(&st.config, &body.path)?;
    if paths::is_root_path(&st.config, &p) {
        return Err(ApiError::bad_request("不能写入根目录"));
    }
    let existing = fs::metadata(&p).ok();
    if let Some(m) = &existing {
        if m.is_dir() {
            return Err(ApiError::bad_request("目标是目录，不能写入"));
        }
    }
    let create_if_missing = body.create_if_missing.unwrap_or(false);
    if existing.is_none() && !create_if_missing {
        return Err(ApiError::not_found(format!("文件不存在：{}", p.display())));
    }
    let force = body.force.unwrap_or(false);
    let expected = body.expected_mtime_ms;
    if let (Some(exp), Some(m)) = (expected, &existing) {
        let cur = m
            .modified()
            .ok()
            .and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok())
            .map(|d| d.as_millis() as u64)
            .unwrap_or(0);
        if !force && cur != exp {
            return Err(ApiError::new(
                StatusCode::CONFLICT,
                "conflict",
                "文件已被外部修改",
            )
            .with_extra(json!({
                "current": { "mtimeMs": cur, "size": m.len() },
                "expectedMtimeMs": exp,
            })));
        }
    }
    // parent must exist
    let parent = p.parent().ok_or_else(|| ApiError::bad_request("路径无效"))?;
    if !parent.is_dir() {
        return Err(ApiError::not_found(format!("父目录不存在：{}", parent.display())));
    }

    let enc_label = body.encoding.clone().unwrap_or_else(|| "utf-8".into());
    let bom = body.bom.unwrap_or(false);
    let eol = body.eol.clone().unwrap_or_else(|| "lf".into());
    let bytes = textcodec::encode_with(&body.text, &enc_label, bom, &eol)?;

    // history snapshot of the old file
    let settings = state::get_settings_raw(&st.state_dir);
    let keep = body.history_keep.unwrap_or_else(|| state::history_keep(&settings));
    let max_bytes = body.history_max_bytes.unwrap_or_else(|| state::history_max_bytes(&settings));
    let mut version_id: Option<String> = None;
    let mut version_saved = false;
    if existing.is_some() {
        if let Ok(old) = fs::read(&p) {
            if let Some(id) = state::version_snapshot(&st.state_dir, &body.path, &old, keep, max_bytes) {
                version_id = Some(id);
                version_saved = true;
            }
        }
    }

    fsops::atomic_write(&p, &bytes, true)?;
    // remove draft for this path
    let _ = state::draft_delete_by_path(&st.state_dir, &body.path);
    let meta = fs::metadata(&p)?;
    let mtime = meta
        .modified()
        .ok()
        .and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok())
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0);
    Ok(Json(json!({
        "path": p.to_string_lossy(),
        "size": meta.len(),
        "mtimeMs": mtime,
        "versionId": version_id,
        "versionSaved": version_saved,
        "encoding": textcodec::canonical_id(&enc_label).unwrap_or("utf-8"),
        "eol": eol,
    })))
}

pub async fn _dummy_writer(_: &mut dyn Write) {}
