use crate::app_state::AppState;
use crate::error::ApiError;
use crate::paths;
use crate::textcodec;
use axum::extract::{Query, State};
use axum::Json;
use regex::RegexBuilder;
use serde::Deserialize;
use serde_json::{json, Value};
use std::fs;
use std::path::Path;
use std::time::Instant;

#[derive(Deserialize)]
pub struct TodoQuery {
    pub path: String,
    #[serde(default)]
    pub keywords: Option<String>,
    #[serde(default)]
    pub max: Option<usize>,
}

const DEFAULT_KEYWORDS: &str = "TODO,FIXME,HACK,XXX,BUG";
const MAX_FILE_BYTES: u64 = 8 * 1024 * 1024;
const MAX_SCAN_FILES: usize = 8000;
const SKIP_DIRS: &[&str] = &["node_modules", ".git", "@eaDir", "#recycle", ".Trash", ".Trash-1000", "__pycache__", ".cache"];
const SKIP_EXTS: &[&str] = &[
    "png", "jpg", "jpeg", "gif", "webp", "bmp", "ico", "avif", "tif", "tiff", "pdf", "zip", "gz", "tar", "xz", "bz2", "7z",
    "rar", "mp3", "mp4", "mkv", "avi", "mov", "exe", "dll", "so", "a", "o", "class", "jar", "wasm", "woff", "woff2", "ttf",
    "otf", "eot", "db", "sqlite", "bin", "img", "iso",
];

fn build_regex(keywords: &str) -> Result<regex::Regex, String> {
    let mut parts: Vec<String> = Vec::new();
    for kw in keywords.split(',').map(str::trim).filter(|s| !s.is_empty()).take(24) {
        let esc = regex::escape(kw);
        let ascii_word = kw.chars().all(|c| c.is_ascii_alphanumeric() || c == '_');
        if ascii_word {
            parts.push(format!(r"\b{esc}\b"));
        } else {
            parts.push(esc);
        }
    }
    if parts.is_empty() {
        return Err("关键词不能为空".into());
    }
    let pat = parts.join("|");
    RegexBuilder::new(&pat)
        .case_insensitive(true)
        .size_limit(4 * 1024 * 1024)
        .build()
        .map_err(|e| format!("关键词无效：{e}"))
}

fn scan_text(path: &Path, name: &str, text: &str, re: &regex::Regex, out: &mut Vec<Value>, max: usize, truncated: &mut bool) {
    for (i, line) in text.lines().enumerate() {
        if out.len() >= max {
            *truncated = true;
            break;
        }
        if let Some(m) = re.find(line) {
            let col = line[..m.start()].chars().count() + 1;
            let snippet: String = line.trim().chars().take(300).collect();
            out.push(json!({
                "path": path.to_string_lossy(),
                "name": name,
                "line": i + 1,
                "column": col,
                "kind": m.as_str().to_uppercase(),
                "text": snippet,
            }));
        }
    }
}

pub async fn scan(State(st): State<AppState>, Query(q): Query<TodoQuery>) -> Result<Json<Value>, ApiError> {
    let root = paths::validate(&st.config, &q.path)?;
    let root_label = root.to_string_lossy().to_string();
    let keywords = q.keywords.unwrap_or_else(|| DEFAULT_KEYWORDS.to_string());
    let re = build_regex(&keywords).map_err(ApiError::bad_request)?;
    let max = q.max.unwrap_or(2000).clamp(1, 10000);
    let meta = fs::metadata(&root)?;
    let started = Instant::now();

    let result = tokio::task::spawn_blocking(move || {
        let mut items: Vec<Value> = Vec::new();
        let mut truncated = false;
        let mut scanned_files = 0usize;

        if meta.is_file() {
            if meta.len() <= MAX_FILE_BYTES * 4 {
                if let Ok(bytes) = fs::read(&root) {
                    if !textcodec::looks_binary(&bytes) {
                        let dec = textcodec::decode_auto(&bytes);
                        let name = root.file_name().map(|s| s.to_string_lossy().to_string()).unwrap_or_default();
                        scan_text(&root, &name, &dec.text, &re, &mut items, max, &mut truncated);
                        scanned_files = 1;
                    }
                }
            } else {
                truncated = true;
            }
            return (items, truncated, scanned_files);
        }

        let walker = ignore::WalkBuilder::new(&root)
            .hidden(false)
            .git_ignore(false)
            .git_global(false)
            .git_exclude(false)
            .ignore(false)
            .parents(false)
            .filter_entry(move |e| {
                if e.depth() == 0 {
                    return true;
                }
                let name = e.file_name().to_string_lossy();
                if e.file_type().map(|t| t.is_dir()).unwrap_or(false) && SKIP_DIRS.contains(&name.as_ref()) {
                    return false;
                }
                true
            })
            .build();
        for entry in walker.flatten() {
            if items.len() >= max {
                truncated = true;
                break;
            }
            if scanned_files >= MAX_SCAN_FILES {
                truncated = true;
                break;
            }
            let ft = match entry.file_type() {
                Some(t) => t,
                None => continue,
            };
            if !ft.is_file() {
                continue;
            }
            let p = entry.path();
            let name = entry.file_name().to_string_lossy().to_string();
            let ext = textcodec::ext_lower(&name);
            if SKIP_EXTS.contains(&ext.as_str()) {
                continue;
            }
            let sz = entry.metadata().map(|m| m.len()).unwrap_or(0);
            if sz > MAX_FILE_BYTES {
                continue;
            }
            let bytes = match fs::read(p) {
                Ok(b) => b,
                Err(_) => continue,
            };
            if textcodec::looks_binary(&bytes) {
                continue;
            }
            scanned_files += 1;
            let dec = textcodec::decode_auto(&bytes);
            scan_text(p, &name, &dec.text, &re, &mut items, max, &mut truncated);
        }
        (items, truncated, scanned_files)
    })
    .await
    .map_err(|e| ApiError::internal(format!("扫描任务失败：{e}")))?;

    let (items, truncated, scanned_files) = result;
    Ok(Json(json!({
        "root": root_label,
        "items": items,
        "total": items.len(),
        "truncated": truncated,
        "scannedFiles": scanned_files,
        "elapsedMs": started.elapsed().as_millis() as u64,
    })))
}
