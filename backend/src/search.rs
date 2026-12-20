use crate::app_state::AppState;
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
use globset::{Glob, GlobMatcher};
use regex::{Regex, RegexBuilder};
use serde::Deserialize;
use serde_json::{json, Value};
use std::fs;
use std::io::Write;
use std::path::{Path, PathBuf};
use std::sync::Arc;
use tokio::sync::mpsc;

#[derive(Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct SearchQuery {
    #[serde(default)]
    pub path: Option<String>,
    #[serde(default)]
    pub q: String,
    #[serde(default)]
    pub regex: Option<String>,
    #[serde(default)]
    pub case: Option<String>,
    #[serde(default)]
    pub whole_word: Option<String>,
    #[serde(default)]
    pub include: Option<String>,
    #[serde(default)]
    pub exclude: Option<String>,
    #[serde(default)]
    pub max: Option<usize>,
    #[serde(default)]
    pub use_ignore_files: Option<String>,
    #[serde(default)]
    pub max_file_bytes: Option<u64>,
}

fn truthy(v: Option<&str>, default: bool) -> bool {
    match v {
        Some("1") | Some("true") | Some("yes") | Some("on") => true,
        Some("0") | Some("false") | Some("no") | Some("off") => false,
        _ => default,
    }
}

pub struct CompiledQuery {
    pub regex: Regex,
    pub literal: bool,
    pub case_sensitive: bool,
}

pub fn compile_search(q: &str, is_regex: bool, case_sensitive: bool, whole_word: bool) -> Result<CompiledQuery, String> {
    if q.is_empty() {
        return Err("搜索内容不能为空".into());
    }
    if q.len() > 4000 {
        return Err("搜索内容过长".into());
    }
    let pattern = if is_regex {
        q.to_string()
    } else {
        regex::escape(q)
    };
    let mut builder = RegexBuilder::new(&pattern);
    builder.case_insensitive(!case_sensitive);
    builder.size_limit(20 * 1024 * 1024);
    builder.dfa_size_limit(20 * 1024 * 1024);
    let mut regex = builder.build().map_err(|e| format!("正则表达式无效：{e}"))?;
    if whole_word && !is_regex {
        let wp = format!(r"\b(?:{})\b", regex::escape(q));
        let mut b2 = RegexBuilder::new(&wp);
        b2.case_insensitive(!case_sensitive);
        b2.size_limit(20 * 1024 * 1024);
        regex = b2.build().map_err(|e| format!("正则表达式无效：{e}"))?;
    } else if whole_word && is_regex {
        let wp = format!(r"\b(?:{})\b", q);
        let mut b2 = RegexBuilder::new(&wp);
        b2.case_insensitive(!case_sensitive);
        b2.size_limit(20 * 1024 * 1024);
        regex = b2.build().map_err(|e| format!("正则表达式无效：{e}"))?;
    }
    Ok(CompiledQuery {
        regex,
        literal: !is_regex,
        case_sensitive,
    })
}

struct Matchers {
    include: Vec<GlobMatcher>,
    exclude: Vec<GlobMatcher>,
}

fn compile_globs(spec: &str) -> Vec<GlobMatcher> {
    spec.split(',')
        .map(|s| s.trim())
        .filter(|s| !s.is_empty())
        .filter_map(|s| {
            let s = s.strip_prefix('!').unwrap_or(s);
            let pat = if s.contains('/') { s.to_string() } else { format!("**/{s}") };
            Glob::new(&pat).ok().map(|g| g.compile_matcher())
        })
        .collect()
}

fn compile_matchers(include: &Option<String>, exclude: &Option<String>, settings: &Value) -> Matchers {
    let mut inc = compile_globs(include.as_deref().unwrap_or(""));
    let mut exc = compile_globs(exclude.as_deref().unwrap_or(""));
    // built-in defaults from settings.search.exclude (array of strings) — applied always unless user explicitly excludes
    if let Some(arr) = settings.pointer("/search/exclude").and_then(|v| v.as_array()) {
        for v in arr {
            if let Some(s) = v.as_str() {
                let s = s.trim();
                if s.is_empty() {
                    continue;
                }
                let pat = if s.contains('/') { s.to_string() } else { format!("**/{s}") };
                if let Ok(g) = Glob::new(&pat) {
                    exc.push(g.compile_matcher());
                }
            }
        }
    }
    // default built-in excludes
    for pat in ["**/node_modules/**", "**/.git/**", "**/@eaDir/**", "**/#recycle/**", "**/.Trash/**", "**/.Trash-*/**"] {
        if let Ok(g) = Glob::new(pat) {
            exc.push(g.compile_matcher());
        }
    }
    inc.retain(|_| true);
    Matchers { include: inc, exclude: exc }
}

fn is_skipped_dir(name: &str) -> bool {
    matches!(
        name,
        "@eaDir" | "#recycle" | ".Trash" | ".Trash-1000" | "node_modules" | ".git" | "__pycache__" | ".cache" | "$RECYCLE.BIN"
    )
}

fn path_matches(matchers: &Matchers, root: &Path, p: &Path) -> bool {
    let rel = p.strip_prefix(root).unwrap_or(p);
    let rel_s = rel.to_string_lossy().replace('\\', "/");
    if !matchers.include.is_empty() && !matchers.include.iter().any(|m| m.is_match(&rel_s) || m.is_match(p)) {
        return false;
    }
    if matchers.exclude.iter().any(|m| m.is_match(&rel_s) || m.is_match(p)) {
        return false;
    }
    true
}

pub fn expand_replacement(rep: &str) -> String {
    let mut out = String::with_capacity(rep.len());
    let chars: Vec<char> = rep.chars().collect();
    let mut i = 0;
    while i < chars.len() {
        if chars[i] == '\\' && i + 1 < chars.len() {
            match chars[i + 1] {
                'n' => {
                    out.push('\n');
                    i += 2;
                    continue;
                }
                't' => {
                    out.push('\t');
                    i += 2;
                    continue;
                }
                'r' => {
                    out.push('\r');
                    i += 2;
                    continue;
                }
                '\\' => {
                    out.push('\\');
                    i += 2;
                    continue;
                }
                _ => {}
            }
        }
        out.push(chars[i]);
        i += 1;
    }
    out
}

// GET /api/search  -> NDJSON stream
pub async fn search(State(st): State<AppState>, Query(q): Query<SearchQuery>) -> Result<Response, ApiError> {
    let root_raw = q.path.clone().unwrap_or_else(|| "/vol1".into());
    let root = paths::validate(&st.config, &root_raw)?;
    if !root.is_dir() {
        return Err(ApiError::not_found("搜索目录不存在"));
    }
    let is_regex = truthy(q.regex.as_deref(), false);
    let case_sensitive = truthy(q.case.as_deref(), false);
    let whole_word = truthy(q.whole_word.as_deref(), false);
    let compiled = compile_search(&q.q, is_regex, case_sensitive, whole_word).map_err(ApiError::bad_request)?;
    let max = q.max.unwrap_or(2000).clamp(1, 20000);
    let use_ignore = truthy(q.use_ignore_files.as_deref(), true);
    let settings = state::get_settings_raw(&st.state_dir);
    let matchers = Arc::new(compile_matchers(&q.include, &q.exclude, &settings));
    let max_file_bytes = q.max_file_bytes.unwrap_or(st.config.search_max_file_bytes).min(st.config.search_max_file_bytes);

    let regex = compiled.regex;
    let (tx, rx) = mpsc::channel::<String>(64);

    let root2 = root.clone();
    let matchers2 = matchers.clone();
    let include2 = q.include.clone().unwrap_or_default();
    let has_include = !include2.trim().is_empty();

    tokio::task::spawn_blocking(move || {
        let mut total_matches = 0usize;
        let mut files_scanned = 0usize;
        let mut files_with_matches = 0usize;
        let mut truncated = false;

        let send = |v: Value| -> bool { tx.blocking_send(format!("{v}\n")).is_ok() };

        if !send(json!({"type":"begin","root": root.to_string_lossy()})) {
            return;
        }

        let walker = ignore::WalkBuilder::new(&root2)
            .hidden(false)
            .git_ignore(use_ignore)
            .git_global(false)
            .git_exclude(use_ignore)
            .ignore(use_ignore)
            .parents(use_ignore)
            .follow_links(false)
            .max_depth(Some(24))
            .filter_entry(move |e| {
                if e.depth() == 0 {
                    return true;
                }
                let name = e.file_name().to_string_lossy();
                if e.file_type().map(|t| t.is_dir()).unwrap_or(false) {
                    if is_skipped_dir(&name) {
                        return false;
                    }
                    // hidden dirs are skipped
                    if name.starts_with('.') && !use_ignore {
                        return false;
                    }
                }
                true
            })
            .build();

        for dent in walker.flatten() {
            if truncated {
                break;
            }
            if dent.depth() == 0 {
                continue;
            }
            let ft = match dent.file_type() {
                Some(t) => t,
                None => continue,
            };
            if !ft.is_file() {
                continue;
            }
            let p = dent.path().to_path_buf();
            if !path_matches(&matchers2, &root2, &p) {
                continue;
            }
            // skip image / binary extensions quickly
            let name = p.file_name().map(|s| s.to_string_lossy().to_string()).unwrap_or_default();
            let ext = textcodec::ext_lower(&name);
            if matches!(
                ext.as_str(),
                "png" | "jpg" | "jpeg" | "gif" | "webp" | "bmp" | "ico" | "avif" | "mp3" | "mp4" | "mkv" | "avi" | "mov" | "zip" | "gz" | "tar" | "xz" | "bz2" | "7z" | "rar" | "pdf" | "doc" | "docx" | "xls" | "xlsx" | "ppt" | "pptx" | "exe" | "dll" | "so" | "a" | "o" | "class" | "jar" | "wasm" | "woff" | "woff2" | "ttf" | "otf" | "eot" | "db" | "sqlite" | "bin" | "img" | "iso"
            ) {
                continue;
            }
            let meta = match fs::metadata(&p) {
                Ok(m) => m,
                Err(_) => continue,
            };
            files_scanned += 1;
            if meta.len() > max_file_bytes {
                continue;
            }
            let bytes = match fs::read(&p) {
                Ok(b) => b,
                Err(_) => continue,
            };
            // skip if contains NUL in first 8KB (binary)
            let head = &bytes[..bytes.len().min(8192)];
            if head.contains(&0) && !(bytes.starts_with(&[0xFF, 0xFE]) || bytes.starts_with(&[0xFE, 0xFF])) {
                continue;
            }
            let text = if bytes.starts_with(&[0xEF, 0xBB, 0xBF]) {
                String::from_utf8_lossy(&bytes[3..]).into_owned()
            } else {
                match std::str::from_utf8(&bytes) {
                    Ok(s) => s.to_string(),
                    Err(_) => {
                        let d = textcodec::decode_auto(&bytes);
                        d.text
                    }
                }
            };
            // quick pre-check
            if !regex.is_match(&text) {
                continue;
            }
            // compute line starts
            let mut line_starts: Vec<usize> = vec![0];
            for (i, b) in text.bytes().enumerate() {
                if b == b'\n' {
                    line_starts.push(i + 1);
                }
            }
            let line_of = |byte_off: usize| -> (usize, usize) {
                // binary search: last line start <= off
                let idx = match line_starts.binary_search(&byte_off) {
                    Ok(i) => i,
                    Err(i) => i.saturating_sub(1),
                };
                let line_start = line_starts[idx];
                let col = text[line_start..byte_off.min(text.len())].chars().count();
                (idx, col)
            };
            let mut hits: Vec<Value> = Vec::new();
            let mut file_count = 0usize;
            for m in regex.find_iter(&text) {
                if total_matches >= max {
                    truncated = true;
                    break;
                }
                let mstart = m.start();
                let mend = m.end();
                let (sl, sc) = line_of(mstart);
                let (el, ec) = line_of(mend);
                let ls = line_starts[sl];
                let le = text[ls..].find('\n').map(|i| ls + i).unwrap_or(text.len());
                let line_text: String = text[ls..le].chars().take(400).collect();
                // line preview relative columns (chars)
                let col_start = sc;
                let col_end = if el == sl { ec } else { text[ls..le].chars().count() };
                let mut hit = json!({
                    "line": sl + 1,
                    "column": col_start,
                    "endColumn": col_end,
                    "lineText": line_text,
                    "matchText": m.as_str().chars().take(200).collect::<String>(),
                });
                if el != sl {
                    hit["endLine"] = json!(el + 1);
                    let el_start = line_starts[el];
                    let el_end = text[el_start..].find('\n').map(|i| el_start + i).unwrap_or(text.len());
                    hit["endLineText"] = json!(text[el_start..el_end].chars().take(200).collect::<String>());
                }
                hits.push(hit);
                file_count += 1;
                total_matches += 1;
            }
            if !hits.is_empty() {
                files_with_matches += 1;
                let ev = json!({
                    "type": "file",
                    "path": p.to_string_lossy(),
                    "name": name,
                    "hits": hits,
                    "count": file_count,
                });
                if !send(ev) {
                    return; // client went away
                }
            }
            if truncated {
                break;
            }
        }
        let _ = send(json!({
            "type": "done",
            "root": root2.to_string_lossy(),
            "totalMatches": total_matches,
            "filesScanned": files_scanned,
            "filesWithMatches": files_with_matches,
            "truncated": truncated,
        }));
    });

    let stream = tokio_stream::wrappers::ReceiverStream::new(rx);
    let body = Body::from_stream(tokio_stream::StreamExt::map(stream, |s| Ok::<_, std::io::Error>(axum::body::Bytes::from(s))));
    let mut res = Response::new(body);
    res.headers_mut().insert(header::CONTENT_TYPE, HeaderValue::from_static("application/x-ndjson; charset=utf-8"));
    res.headers_mut().insert(header::CACHE_CONTROL, HeaderValue::from_static("no-cache"));
    Ok(res)
}

// ---------- replace ----------

#[derive(Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct ReplaceBody {
    #[serde(default)]
    pub path: Option<String>,
    pub q: String,
    pub replacement: String,
    #[serde(default)]
    pub regex: Option<bool>,
    #[serde(default)]
    pub case: Option<bool>,
    #[serde(default)]
    pub whole_word: Option<bool>,
    #[serde(default)]
    pub preserve_case: Option<bool>,
    #[serde(default)]
    pub include: Option<String>,
    #[serde(default)]
    pub exclude: Option<String>,
    #[serde(default)]
    pub use_ignore_files: Option<bool>,
    #[serde(default)]
    pub skip_paths: Option<Vec<String>>,
    #[serde(default)]
    pub max: Option<usize>,
    #[serde(default)]
    pub dry_run: Option<bool>,
}

#[derive(Deserialize)]
#[serde(untagged)]
enum ReplacePayload {
    One(ReplaceBody),
    Many { files: Vec<ReplaceBody> },
}

pub fn apply_preserve_case(matched: &str, replacement: &str) -> String {
    if matched.is_empty() || replacement.is_empty() {
        return replacement.to_string();
    }
    let letters: Vec<char> = matched.chars().filter(|c| c.is_alphabetic()).collect();
    let all_upper = !letters.is_empty() && letters.iter().all(|c| c.is_uppercase());
    let all_lower = !letters.is_empty() && letters.iter().all(|c| c.is_lowercase());
    let first_upper = matched.chars().find(|c| c.is_alphabetic()).map(|c| c.is_uppercase()).unwrap_or(false);
    if all_upper {
        return replacement.to_uppercase();
    }
    if all_lower {
        return replacement.to_lowercase();
    }
    if first_upper {
        let mut out = String::new();
        let mut done = false;
        for ch in replacement.chars() {
            if !done && ch.is_alphabetic() {
                out.extend(ch.to_uppercase());
                done = true;
            } else {
                out.push(ch);
            }
        }
        return out;
    }
    replacement.to_string()
}

pub fn replace_in_text(
    text: &str,
    regex: &Regex,
    rep_template: &str,
    is_regex: bool,
    preserve_case: bool,
) -> (String, usize) {
    let expanded = expand_replacement(rep_template);
    let mut out = String::with_capacity(text.len());
    let mut last = 0usize;
    let mut count = 0usize;
    for caps in regex.captures_iter(text) {
        let m = caps.get(0).unwrap();
        if m.start() == m.end() {
            // zero-width: skip (do not loop infinitely)
            continue;
        }
        out.push_str(&text[last..m.start()]);
        let repl = if is_regex {
            let mut dst = String::new();
            caps.expand(&expanded, &mut dst);
            if preserve_case {
                apply_preserve_case(m.as_str(), &dst)
            } else {
                dst
            }
        } else if preserve_case {
            apply_preserve_case(m.as_str(), &expanded)
        } else {
            expanded.clone()
        };
        out.push_str(&repl);
        last = m.end();
        count += 1;
    }
    out.push_str(&text[last..]);
    (out, count)
}

struct FileReplaceOutcome {
    changed: bool,
    replacements: usize,
    reason: Option<String>,
    mtime_ms: u64,
    size: u64,
    version_id: Option<String>,
}

fn replace_one_file(st: &AppState, body: &ReplaceBody, regex: &Regex, is_regex: bool, preserve_case: bool, dry_run: bool) -> Result<FileReplaceOutcome, String> {
    let raw = body.path.clone().unwrap_or_default();
    let p = paths::validate(&st.config, &raw).map_err(|e| e.message)?;
    let meta = fs::metadata(&p).map_err(|e| format!("无法读取文件信息：{e}"))?;
    if meta.is_dir() {
        return Err("目标是目录".into());
    }
    let bytes = fs::read(&p).map_err(|e| format!("读取失败：{e}"))?;
    let dec = textcodec::decode_auto(&bytes);
    if dec.replacement_count > 0 && dec.encoding == "utf-8" {
        // binary-ish
    }
    let (new_text, count) = replace_in_text(&dec.text, regex, &body.replacement, is_regex, preserve_case);
    let mtime = meta
        .modified()
        .ok()
        .and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok())
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0);
    if count == 0 {
        return Ok(FileReplaceOutcome { changed: false, replacements: 0, reason: None, mtime_ms: mtime, size: meta.len(), version_id: None });
    }
    if dry_run {
        return Ok(FileReplaceOutcome { changed: true, replacements: count, reason: None, mtime_ms: mtime, size: meta.len(), version_id: None });
    }
    let enc_bytes = textcodec::encode_with(&new_text, dec.encoding, dec.bom, dec.eol).map_err(|e| e.message)?;
    let settings = state::get_settings_raw(&st.state_dir);
    let keep = state::history_keep(&settings);
    let maxb = state::history_max_bytes(&settings);
    let version_id = state::version_snapshot(&st.state_dir, &raw, &bytes, keep, maxb);
    fsops::atomic_write(&p, &enc_bytes, true).map_err(|e| e.message)?;
    let _ = state::draft_delete_by_path(&st.state_dir, &raw);
    let new_meta = fs::metadata(&p).map_err(|e| format!("写入后无法读取：{e}"))?;
    let new_mtime = new_meta
        .modified()
        .ok()
        .and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok())
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0);
    Ok(FileReplaceOutcome { changed: true, replacements: count, reason: None, mtime_ms: new_mtime, size: new_meta.len(), version_id })
}

fn collect_files_for_replace(st: &AppState, body: &ReplaceBody) -> Result<Vec<String>, ApiError> {
    let root_raw = body.path.clone().unwrap_or_else(|| "/vol1".into());
    let root = paths::validate(&st.config, &root_raw)?;
    if !root.is_dir() {
        return Err(ApiError::not_found("搜索目录不存在"));
    }
    let settings = state::get_settings_raw(&st.state_dir);
    let matchers = compile_matchers(&body.include, &body.exclude, &settings);
    let use_ignore = body.use_ignore_files.unwrap_or(true);
    let max = body.max.unwrap_or(2000).clamp(1, 20000);
    let skip: std::collections::HashSet<String> = body.skip_paths.clone().unwrap_or_default().into_iter().collect();
    let mut files: Vec<String> = Vec::new();
    let walker = ignore::WalkBuilder::new(&root)
        .hidden(false)
        .git_ignore(use_ignore)
        .git_global(false)
        .git_exclude(use_ignore)
        .ignore(use_ignore)
        .parents(use_ignore)
        .follow_links(false)
        .max_depth(Some(24))
        .filter_entry(|e| {
            if e.depth() == 0 {
                return true;
            }
            let name = e.file_name().to_string_lossy();
            if e.file_type().map(|t| t.is_dir()).unwrap_or(false) {
                if is_skipped_dir(&name) {
                    return false;
                }
            }
            true
        })
        .build();
    for dent in walker.flatten() {
        if files.len() >= max {
            break;
        }
        let ft = match dent.file_type() {
            Some(t) => t,
            None => continue,
        };
        if !ft.is_file() || dent.depth() == 0 {
            continue;
        }
        let p = dent.path();
        if !path_matches(&matchers, &root, p) {
            continue;
        }
        let ps = p.to_string_lossy().to_string();
        if skip.contains(&ps) {
            continue;
        }
        files.push(ps);
    }
    Ok(files)
}

// POST /api/search/replace
pub async fn replace(State(st): State<AppState>, Json(payload): Json<Value>) -> Result<Response, ApiError> {
    // Accept either a single body {path,q,replacement,...} or {files:[...], skipPaths:[...]}
    if let Some(files) = payload.get("files").and_then(|v| v.as_array()) {
        let mut bodies: Vec<ReplaceBody> = Vec::new();
        for f in files {
            bodies.push(serde_json::from_value::<ReplaceBody>(f.clone()).map_err(|e| ApiError::bad_request(format!("请求体无效：{e}")))?);
        }
        if bodies.is_empty() {
            return Err(ApiError::bad_request("files 不能为空"));
        }
        let mut skip: Vec<String> = Vec::new();
        if let Some(arr) = payload.get("skipPaths").and_then(|v| v.as_array()) {
            for s in arr {
                if let Some(ss) = s.as_str() {
                    skip.push(ss.to_string());
                }
            }
        }
        return run_replace_many(&st, &bodies, &skip).await;
    }
    let b: ReplaceBody = serde_json::from_value(payload).map_err(|e| ApiError::bad_request(format!("请求体无效：{e}")))?;
    let skip = b.skip_paths.clone().unwrap_or_default();
    if let Some(path) = b.path.clone().filter(|s| !s.is_empty()) {
        let p = paths::validate(&st.config, &path)?;
        if p.is_file() {
            return run_replace_many(&st, &[b], &skip).await;
        }
    }
    let files = collect_files_for_replace(&st, &b)?;
    let template = b.clone_without_path();
    let bodies: Vec<ReplaceBody> = files
        .into_iter()
        .map(|f| ReplaceBody { path: Some(f), ..template.clone() })
        .collect();
    run_replace_many(&st, &bodies, &skip).await
}

impl ReplaceBody {
    fn clone_without_path(&self) -> ReplaceBody {
        ReplaceBody {
            path: None,
            q: self.q.clone(),
            replacement: self.replacement.clone(),
            regex: self.regex,
            case: self.case,
            whole_word: self.whole_word,
            preserve_case: self.preserve_case,
            include: self.include.clone(),
            exclude: self.exclude.clone(),
            use_ignore_files: self.use_ignore_files,
            skip_paths: self.skip_paths.clone(),
            max: self.max,
            dry_run: self.dry_run,
        }
    }
    fn with_skip(&self, skip: Vec<String>) -> ReplaceBody {
        ReplaceBody {
            path: self.path.clone(),
            q: self.q.clone(),
            replacement: self.replacement.clone(),
            regex: self.regex,
            case: self.case,
            whole_word: self.whole_word,
            preserve_case: self.preserve_case,
            include: self.include.clone(),
            exclude: self.exclude.clone(),
            use_ignore_files: self.use_ignore_files,
            skip_paths: if skip.is_empty() { self.skip_paths.clone() } else { Some(skip) },
            max: self.max,
            dry_run: self.dry_run,
        }
    }
}

async fn run_replace_many(st: &AppState, bodies: &[ReplaceBody], _skip: &[String]) -> Result<Response, ApiError> {
    let st2 = st.clone();
    let bodies2 = bodies.to_vec();
    let result = tokio::task::spawn_blocking(move || -> Result<Value, ApiError> {
        if bodies2.is_empty() {
            return Ok(json!({"filesChanged":0,"replacements":0,"skipped":[],"failed":[],"results":[]}));
        }
        let first = &bodies2[0];
        let is_regex = first.regex.unwrap_or(false);
        let case_sensitive = first.case.unwrap_or(false);
        let whole_word = first.whole_word.unwrap_or(false);
        let preserve_case = first.preserve_case.unwrap_or(false);
        let dry_run = first.dry_run.unwrap_or(false);
        let compiled = compile_search(&first.q, is_regex, case_sensitive, whole_word).map_err(ApiError::bad_request)?;
        let mut files_changed = 0usize;
        let mut replacements = 0usize;
        let mut skipped: Vec<Value> = Vec::new();
        let mut failed: Vec<Value> = Vec::new();
        let mut results: Vec<Value> = Vec::new();
        for b in &bodies2 {
            match replace_one_file(&st2, b, &compiled.regex, is_regex, preserve_case, dry_run) {
                Ok(o) => {
                    if o.changed {
                        files_changed += 1;
                        replacements += o.replacements;
                    }
                    results.push(json!({
                        "path": b.path,
                        "changed": o.changed,
                        "replacements": o.replacements,
                        "mtimeMs": o.mtime_ms,
                        "size": o.size,
                        "versionId": o.version_id,
                    }));
                    if let Some(reason) = o.reason {
                        skipped.push(json!({"path": b.path, "reason": reason}));
                    }
                }
                Err(reason) => {
                    failed.push(json!({"path": b.path, "reason": reason}));
                }
            }
        }
        Ok(json!({
            "filesChanged": files_changed,
            "replacements": replacements,
            "skipped": skipped,
            "failed": failed,
            "results": results,
            "dryRun": dry_run,
        }))
    })
    .await
    .map_err(|e| ApiError::internal(format!("replace task failed: {e}")))??;
    Ok((StatusCode::OK, Json(result)).into_response())
}

#[allow(dead_code)]
pub fn _unused(_: PathBuf) {}
