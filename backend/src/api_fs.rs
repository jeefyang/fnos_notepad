use crate::app_state::AppState;
use crate::error::ApiError;
use crate::fsops::{self, Entry, StatInfo};
use crate::paths;
use crate::state;
use axum::body::Body;
use axum::extract::{Query, State};
use axum::http::{header, HeaderValue, StatusCode};
use axum::response::{IntoResponse, Response};
use axum::Json;
use futures_util::StreamExt;
use serde::Deserialize;
use serde_json::{json, Value};
use std::fs;
use std::path::{Path, PathBuf};
use std::time::{Duration, Instant};

// GET /api/fs/roots
pub async fn roots(State(st): State<AppState>) -> Json<Value> {
    let (list, default_root) = fsops::list_roots(&st.config);
    let roots: Vec<Value> = list
        .into_iter()
        .map(|(name, path)| json!({"name": name, "path": path}))
        .collect();
    Json(json!({ "roots": roots, "defaultRoot": default_root, "home": std::env::var("HOME").unwrap_or_else(|_| "/".into()) }))
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ListQuery {
    #[serde(default)]
    pub path: Option<String>,
    #[serde(default, alias = "show_hidden")]
    pub show_hidden: Option<String>,
}

fn parse_bool(v: Option<&str>, default: bool) -> bool {
    match v {
        Some("1") | Some("true") | Some("yes") => true,
        Some("0") | Some("false") | Some("no") => false,
        _ => default,
    }
}

// GET /api/fs/list
pub async fn list(State(st): State<AppState>, Query(q): Query<ListQuery>) -> Result<Json<Value>, ApiError> {
    let raw = q.path.unwrap_or_else(|| "/".into());
    let p = paths::validate(&st.config, &raw)?;
    let meta = fs::metadata(&p)?;
    if !meta.is_dir() {
        return Err(ApiError::bad_request("目标不是目录"));
    }
    let show_hidden = parse_bool(q.show_hidden.as_deref(), false);
    let entries = fsops::list_dir(&st.config, &p, show_hidden)?;
    let mtime = meta
        .modified()
        .ok()
        .and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok())
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0);
    Ok(Json(json!({
        "path": p.to_string_lossy(),
        "mtimeMs": mtime,
        "entries": entries,
    })))
}

#[derive(Deserialize)]
pub struct PathQuery {
    pub path: String,
}

// GET /api/fs/stat
pub async fn stat(State(st): State<AppState>, Query(q): Query<PathQuery>) -> Result<Json<StatInfo>, ApiError> {
    let p = paths::validate(&st.config, &q.path)?;
    Ok(Json(fsops::stat_info(&p)))
}

#[derive(Deserialize)]
pub struct StatBatchBody {
    pub paths: Vec<String>,
}

// POST /api/fs/stat-batch
pub async fn stat_batch(State(st): State<AppState>, Json(body): Json<StatBatchBody>) -> Json<Value> {
    let mut out = Vec::with_capacity(body.paths.len());
    for raw in body.paths.iter().take(2000) {
        match paths::validate(&st.config, raw) {
            Ok(p) => out.push(fsops::stat_info(&p)),
            Err(_) => out.push(StatInfo {
                path: raw.clone(),
                exists: false,
                is_dir: false,
                size: 0,
                mtime_ms: 0,
                image: false,
                readonly: false,
            }),
        }
    }
    Json(json!({ "items": out }))
}

// GET /api/fs/find
#[derive(Deserialize)]
pub struct FindQuery {
    #[serde(default = "default_root")]
    pub path: String,
    #[serde(default)]
    pub q: String,
    #[serde(default)]
    pub limit: Option<usize>,
}

fn default_root() -> String {
    "/vol1".to_string()
}

#[derive(Clone)]
struct FindHit {
    name: String,
    path: String,
    is_dir: bool,
    image: bool,
    ext: String,
}

fn fuzzy_score(needle: &str, name: &str) -> Option<i32> {
    if needle.is_empty() {
        return Some(0);
    }
    let n = name.to_lowercase();
    let q = needle.to_lowercase();
    // direct substring = high score, earlier = better
    if let Some(pos) = n.find(&q) {
        let mut score = 1000 - pos as i32 * 2 - (n.len() as i32 - q.len() as i32);
        if pos == 0 {
            score += 200;
        }
        return Some(score);
    }
    // subsequence match
    let mut qi = q.chars().peekable();
    let mut first_match = None;
    let mut consecutive = 0i32;
    let mut best_consecutive = 0i32;
    for (i, c) in n.chars().enumerate() {
        if let Some(&qch) = qi.peek() {
            if c == qch {
                if first_match.is_none() {
                    first_match = Some(i);
                }
                consecutive += 1;
                if consecutive > best_consecutive {
                    best_consecutive = consecutive;
                }
                qi.next();
            } else {
                consecutive = 0;
            }
        } else {
            break;
        }
    }
    if qi.peek().is_some() {
        return None;
    }
    let first = first_match.unwrap_or(0) as i32;
    Some(100 - first * 2 + best_consecutive * 10 - n.len() as i32 / 2)
}

fn is_skipped_dir(name: &str) -> bool {
    matches!(
        name,
        "@eaDir" | "#recycle" | ".Trash" | ".Trash-1000" | "node_modules" | ".git" | "__pycache__" | ".cache" | "$RECYCLE.BIN" | "System Volume Information"
    )
}

pub async fn find(State(st): State<AppState>, Query(q): Query<FindQuery>) -> Result<Json<Value>, ApiError> {
    let root_raw = if q.path.is_empty() { default_root() } else { q.path.clone() };
    let root = paths::validate(&st.config, &root_raw)?;
    let needle = q.q.trim().to_string();
    let limit = q.limit.unwrap_or(50).clamp(1, 500);
    let started = Instant::now();
    let budget = Duration::from_secs(3);
    let cfg = st.config.clone();

    let root_for_task = root.clone();
    let result = tokio::task::spawn_blocking(move || -> (Vec<(i32, FindHit)>, bool) {
        let root = root_for_task;
        let mut hits: Vec<(i32, FindHit)> = Vec::new();
        let mut truncated = false;
        let mut visited = 0usize;
        let walker = ignore::WalkBuilder::new(&root)
            .hidden(false)
            .git_ignore(false)
            .git_global(false)
            .git_exclude(false)
            .ignore(false)
            .parents(false)
            .follow_links(false)
            .filter_entry(|e| {
                let name = e.file_name().to_string_lossy();
                if e.depth() > 0 && e.file_type().map(|t| t.is_dir()).unwrap_or(false) && is_skipped_dir(&name) {
                    return false;
                }
                true
            })
            .build();
        for dent in walker.flatten() {
            if started.elapsed() > budget {
                truncated = true;
                break;
            }
            visited += 1;
            if visited % 2000 == 0 && started.elapsed() > budget {
                truncated = true;
                break;
            }
            let depth = dent.depth();
            if depth == 0 {
                continue;
            }
            if depth > 14 {
                continue;
            }
            let name = match dent.file_name().to_str() {
                Some(n) => n.to_string(),
                None => continue,
            };
            let p = dent.path();
            // skip hidden dirs to keep quick-open sane
            if name.starts_with('.') {
                continue;
            }
            let ft = match dent.file_type() {
                Some(t) => t,
                None => continue,
            };
            if ft.is_dir() {
                continue;
            }
            if let Some(score) = fuzzy_score(&needle, &name) {
                let _ = &cfg;
                let path_s = p.to_string_lossy().to_string();
                let ext = name.rfind('.').map(|i| name[i + 1..].to_ascii_lowercase()).unwrap_or_default();
                hits.push((
                    score,
                    FindHit {
                        image: fsops::is_image_name(&name),
                        name,
                        path: path_s,
                        is_dir: false,
                        ext,
                    },
                ));
            }
        }
        hits.sort_by(|a, b| b.0.cmp(&a.0).then_with(|| a.1.path.len().cmp(&b.1.path.len())));
        hits.truncate(limit);
        (hits, truncated)
    })
    .await
    .map_err(|e| ApiError::internal(format!("find task failed: {e}")))?;

    let (hits, truncated) = result;
    let items: Vec<Value> = hits
        .into_iter()
        .map(|(_, h)| {
            json!({
                "name": h.name,
                "path": h.path,
                "isDir": h.is_dir,
                "image": h.image,
                "ext": h.ext,
            })
        })
        .collect();
    Ok(Json(json!({ "root": root.to_string_lossy(), "items": items, "truncated": truncated })))
}

// ---------- mutations ----------

#[derive(Deserialize)]
pub struct MkdirBody {
    pub path: String,
    #[serde(default)]
    pub name: Option<String>,
}

// POST /api/fs/mkdir  => create directory `name` inside `path` (or fully at `path` if no name and path not exists)
pub async fn mkdir(State(st): State<AppState>, Json(body): Json<MkdirBody>) -> Result<Json<Value>, ApiError> {
    let target: PathBuf = match body.name.as_deref() {
        Some(name) => {
            let (_, dest) = fsops::validate_child_path(&st.config, &body.path, name)?;
            dest
        }
        None => paths::validate(&st.config, &body.path)?,
    };
    if target.exists() {
        return Err(ApiError::new(StatusCode::CONFLICT, "exists", "同名文件或目录已存在"));
    }
    fs::create_dir(&target)?;
    Ok(Json(json!({ "path": target.to_string_lossy(), "kind": "dir" })))
}

#[derive(Deserialize)]
pub struct CreateFileBody {
    pub path: String,
    pub name: String,
    #[serde(default)]
    pub content: Option<String>,
}

// POST /api/fs/create  => create empty text file `name` inside `path`
pub async fn create_file(State(st): State<AppState>, Json(body): Json<CreateFileBody>) -> Result<Json<Value>, ApiError> {
    let (_, dest) = fsops::validate_child_path(&st.config, &body.path, &body.name)?;
    if dest.exists() {
        return Err(ApiError::new(StatusCode::CONFLICT, "exists", "同名文件或目录已存在"));
    }
    let bytes = body.content.unwrap_or_default();
    fsops::atomic_write(&dest, bytes.as_bytes(), false)?;
    Ok(Json(json!({ "path": dest.to_string_lossy(), "kind": "file" })))
}

#[derive(Deserialize)]
pub struct RenameBody {
    pub path: String,
    pub new_name: String,
}

// POST /api/fs/rename
pub async fn rename(State(st): State<AppState>, Json(body): Json<RenameBody>) -> Result<Json<Value>, ApiError> {
    let src = paths::validate(&st.config, &body.path)?;
    if paths::is_root_path(&st.config, &src) {
        return Err(ApiError::bad_request("不能重命名根目录"));
    }
    paths::validate_name(&body.new_name)?;
    if !src.exists() {
        return Err(ApiError::not_found("源文件不存在"));
    }
    let parent = src.parent().ok_or_else(|| ApiError::bad_request("路径无效"))?.to_path_buf();
    let old_name = paths::file_name_of(&src);
    if old_name == body.new_name {
        return Ok(Json(json!({ "path": src.to_string_lossy(), "unchanged": true })));
    }
    let dest = parent.join(&body.new_name);
    if dest.exists() {
        return Err(ApiError::new(StatusCode::CONFLICT, "exists", "目标名称已存在"));
    }
    let src_s = src.to_string_lossy().to_string();
    let dest_s = dest.to_string_lossy().to_string();
    fs::rename(&src, &dest)?;
    // update history/trash references for renamed path (versions dir keyed by hash)
    let old_hash = state::hash_id(&src_s);
    let new_hash = state::hash_id(&dest_s);
    let vroot = state::versions_root(&st.state_dir);
    if vroot.join(&old_hash).exists() && !vroot.join(&new_hash).exists() {
        let _ = fs::rename(vroot.join(&old_hash), vroot.join(&new_hash));
    }
    let _ = state::draft_delete_by_path(&st.state_dir, &src_s);
    Ok(Json(json!({ "path": dest_s, "oldPath": src_s, "kind": if dest.is_dir() { "dir" } else { "file" } })))
}

#[derive(Deserialize)]
pub struct DeleteBody {
    pub path: String,
    #[serde(default)]
    pub permanent: Option<bool>,
}

// POST /api/fs/delete  (soft delete into trash by default)
pub async fn delete(State(st): State<AppState>, Json(body): Json<DeleteBody>) -> Result<Json<Value>, ApiError> {
    let p = paths::validate(&st.config, &body.path)?;
    if paths::is_root_path(&st.config, &p) {
        return Err(ApiError::bad_request("不能删除根目录"));
    }
    if !p.exists() {
        return Err(ApiError::not_found("文件或目录不存在"));
    }
    let settings = state::get_settings_raw(&st.state_dir);
    let trash_enabled = settings.get("trashEnabled").and_then(|v| v.as_bool()).unwrap_or(true);
    if body.permanent.unwrap_or(false) || !trash_enabled {
        fsops::remove_any(&p)?;
        let _ = state::draft_delete_by_path(&st.state_dir, &body.path);
        return Ok(Json(json!({ "path": body.path, "permanent": true })));
    }
    let item = state::trash_move_in(&st.state_dir, &p)?;
    let _ = state::draft_delete_by_path(&st.state_dir, &body.path);
    Ok(Json(json!({ "path": body.path, "permanent": false, "trash": item })))
}

#[derive(Deserialize)]
pub struct MoveCopyBody {
    pub src: String,
    pub dest_dir: String,
    #[serde(default)]
    pub dest_name: Option<String>,
    #[serde(default)]
    pub overwrite: Option<bool>,
    #[serde(default)]
    pub auto_rename: Option<bool>,
    #[serde(default)]
    pub copy: Option<bool>,
}

fn do_move_copy(st: &AppState, body: &MoveCopyBody, copy: bool) -> Result<Value, ApiError> {
    let src = paths::validate(&st.config, &body.src)?;
    if paths::is_root_path(&st.config, &src) {
        return Err(ApiError::bad_request("不能移动或复制根目录"));
    }
    if !src.exists() {
        return Err(ApiError::not_found("源文件不存在"));
    }
    let dest_dir = paths::validate(&st.config, &body.dest_dir)?;
    if !dest_dir.is_dir() {
        return Err(ApiError::not_found("目标目录不存在"));
    }
    let name = match body.dest_name.clone() {
        Some(n) => {
            paths::validate_name(&n)?;
            n
        }
        None => paths::file_name_of(&src),
    };
    let mut dest = dest_dir.join(&name);
    if !copy && src == dest {
        return Ok(json!({ "path": dest.to_string_lossy(), "unchanged": true }));
    }
    if !copy && paths::is_same_or_inside(&src, &dest_dir) {
        return Err(ApiError::bad_request("不能把目录移动或复制到自身或其子目录中"));
    }
    if dest.exists() {
        if body.overwrite.unwrap_or(false) {
            fsops::remove_any(&dest)?;
        } else if body.auto_rename.unwrap_or(true) {
            let unique = fsops::unique_name_in(&dest_dir, &name);
            dest = dest_dir.join(unique);
        } else {
            return Err(ApiError::new(StatusCode::CONFLICT, "exists", "目标已存在同名文件或目录"));
        }
    }
    let src_s = src.to_string_lossy().to_string();
    let dest_s = dest.to_string_lossy().to_string();
    if copy {
        fsops::copy_any(&src, &dest).map_err(|e| ApiError::internal(format!("复制失败：{e}")))?;
    } else {
        fsops::move_any(&src, &dest).map_err(|e| ApiError::internal(format!("移动失败：{e}")))?;
        // move versions dir
        let old_hash = state::hash_id(&src_s);
        let new_hash = state::hash_id(&dest_s);
        let vroot = state::versions_root(&st.state_dir);
        if vroot.join(&old_hash).exists() && !vroot.join(&new_hash).exists() {
            let _ = fs::rename(vroot.join(&old_hash), vroot.join(&new_hash));
        }
        let _ = state::draft_delete_by_path(&st.state_dir, &src_s);
    }
    Ok(json!({
        "src": src_s,
        "path": dest_s,
        "copied": copy,
        "kind": if dest.is_dir() { "dir" } else { "file" },
    }))
}

// POST /api/fs/move
pub async fn move_item(State(st): State<AppState>, Json(body): Json<MoveCopyBody>) -> Result<Json<Value>, ApiError> {
    let st2 = st.clone();
    tokio::task::spawn_blocking(move || do_move_copy(&st2, &body, false))
        .await
        .map_err(|e| ApiError::internal(e.to_string()))?
        .map(Json)
}

// POST /api/fs/copy
pub async fn copy_item(State(st): State<AppState>, Json(body): Json<MoveCopyBody>) -> Result<Json<Value>, ApiError> {
    let st2 = st.clone();
    tokio::task::spawn_blocking(move || do_move_copy(&st2, &body, true))
        .await
        .map_err(|e| ApiError::internal(e.to_string()))?
        .map(Json)
}

#[derive(Deserialize)]
pub struct UploadQuery {
    pub path: String,
    #[serde(default)]
    pub name: Option<String>,
    #[serde(default)]
    pub overwrite: Option<String>,
    #[serde(default)]
    pub auto_rename: Option<String>,
}

// POST /api/fs/upload?path=<dir>&name=<filename>&overwrite=0|1&auto_rename=1
pub async fn upload(State(st): State<AppState>, Query(q): Query<UploadQuery>, body: Body) -> Result<Json<Value>, ApiError> {
    let dir = paths::validate(&st.config, &q.path)?;
    if !dir.is_dir() {
        return Err(ApiError::not_found("上传目标目录不存在"));
    }
    let name = q.name.clone().filter(|n| !n.is_empty()).ok_or_else(|| ApiError::bad_request("缺少文件名 name"))?;
    paths::validate_name(&name)?;
    let overwrite = parse_bool(q.overwrite.as_deref(), false);
    let auto_rename = parse_bool(q.auto_rename.as_deref(), true);
    let mut dest = dir.join(&name);
    if dest.exists() && !overwrite {
        if auto_rename {
            let unique = fsops::unique_name_in(&dir, &name);
            dest = dir.join(unique);
        } else {
            return Err(ApiError::new(StatusCode::CONFLICT, "exists", "同名文件已存在"));
        }
    }
    let tmp = dir.join(format!(".fnpad.upload.{}.{}", std::process::id(), fsops::unique_suffix()));
    let limit = st.config.upload_max_bytes;
    let mut file = match fs::File::create(&tmp) {
        Ok(f) => f,
        Err(e) => return Err(ApiError::from(e)),
    };
    let mut written = 0u64;
    let mut stream = body.into_data_stream();
    while let Some(chunk) = stream.next().await {
        let chunk = match chunk {
            Ok(c) => c,
            Err(e) => {
                drop(file);
                let _ = fs::remove_file(&tmp);
                return Err(ApiError::bad_request(format!("上传流中断：{e}")));
            }
        };
        written += chunk.len() as u64;
        if written > limit {
            drop(file);
            let _ = fs::remove_file(&tmp);
            return Err(ApiError::new(StatusCode::PAYLOAD_TOO_LARGE, "too_large", format!("上传文件超过上限（{} MB）", limit / 1024 / 1024)));
        }
        use std::io::Write;
        if let Err(e) = file.write_all(&chunk) {
            drop(file);
            let _ = fs::remove_file(&tmp);
            return Err(ApiError::from(e));
        }
    }
    use std::io::Write;
    let _ = file.flush();
    let _ = file.sync_all();
    drop(file);
    if written == 0 {
        // still create empty file
    }
    if let Err(e) = fs::rename(&tmp, &dest) {
        let _ = fs::remove_file(&tmp);
        return Err(ApiError::internal(format!("保存上传文件失败：{e}")));
    }
    let meta = fs::metadata(&dest)?;
    let mtime = meta
        .modified()
        .ok()
        .and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok())
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0);
    Ok(Json(json!({
        "path": dest.to_string_lossy(),
        "name": dest.file_name().map(|s| s.to_string_lossy().to_string()),
        "size": meta.len(),
        "mtimeMs": mtime,
    })))
}

// GET /api/fs/download?path=  (files stream raw; directories are packed into a zip)
pub async fn download(State(st): State<AppState>, Query(q): Query<PathQuery>) -> Result<Response, ApiError> {
    let p = paths::validate(&st.config, &q.path)?;
    let meta = fs::metadata(&p)?;
    if meta.is_dir() {
        let name = p.file_name().map(|s| s.to_string_lossy().to_string()).filter(|s| !s.is_empty()).unwrap_or_else(|| "folder".into());
        let p2 = p.clone();
        let name2 = name.clone();
        let zip_path = tokio::task::spawn_blocking(move || crate::archive::build_zip(&p2, &name2))
            .await
            .map_err(|e| ApiError::internal(format!("打包任务失败：{e}")))??;
        let file = tokio::fs::File::open(&zip_path).await?;
        let len = file.metadata().await?.len();
        let stream = tokio_util::io::ReaderStream::with_capacity(file, 64 * 1024);
        let _ = tokio::fs::remove_file(&zip_path).await;
        let mut res = Response::new(Body::from_stream(stream));
        let h = res.headers_mut();
        h.insert(header::CONTENT_TYPE, HeaderValue::from_static("application/zip"));
        h.insert(header::CONTENT_LENGTH, HeaderValue::from_str(&len.to_string()).unwrap_or(HeaderValue::from_static("0")));
        h.insert(header::CACHE_CONTROL, HeaderValue::from_static("no-cache"));
        if let Ok(cd) = HeaderValue::from_str(&crate::api_file::content_disposition(&format!("{name}.zip"), false)) {
            h.insert(header::CONTENT_DISPOSITION, cd);
        }
        return Ok(res);
    }
    crate::api_file::raw_file(
        State(st),
        Query(crate::api_file::RawQuery { path: q.path, download: Some("1".into()) }),
        axum::http::HeaderMap::new(),
    )
    .await
}

// ---------- trash ----------

pub async fn trash_list(State(st): State<AppState>) -> Json<Value> {
    let items = state::trash_list(&st.state_dir);
    Json(json!({ "items": items }))
}

#[derive(Deserialize)]
pub struct TrashIdBody {
    pub id: String,
    #[serde(default)]
    pub overwrite: Option<bool>,
    #[serde(default)]
    pub auto_rename: Option<bool>,
}

pub async fn trash_restore(State(st): State<AppState>, Json(body): Json<TrashIdBody>) -> Result<Json<Value>, ApiError> {
    let target = state::trash_restore(&st.state_dir, &body.id, body.overwrite.unwrap_or(false), body.auto_rename.unwrap_or(false))?;
    Ok(Json(json!({ "path": target.to_string_lossy() })))
}

pub async fn trash_delete(State(st): State<AppState>, Json(body): Json<TrashIdBody>) -> Result<Json<Value>, ApiError> {
    state::trash_delete_item(&st.state_dir, &body.id)?;
    Ok(Json(json!({ "ok": true })))
}

pub async fn trash_empty(State(st): State<AppState>) -> Result<Json<Value>, ApiError> {
    let n = state::trash_empty(&st.state_dir)?;
    Ok(Json(json!({ "ok": true, "removed": n })))
}

// ---------- versions ----------

#[derive(Deserialize)]
pub struct VersionsQuery {
    pub path: String,
}

pub async fn versions_list(State(st): State<AppState>, Query(q): Query<VersionsQuery>) -> Result<Json<Value>, ApiError> {
    let _ = paths::validate(&st.config, &q.path)?;
    Ok(Json(json!({ "versions": state::version_list(&st.state_dir, &q.path) })))
}

#[derive(Deserialize)]
pub struct VersionQuery {
    pub path: String,
    pub id: String,
}

pub async fn version_get(State(st): State<AppState>, Query(q): Query<VersionQuery>) -> Result<Json<Value>, ApiError> {
    let _ = paths::validate(&st.config, &q.path)?;
    let vp = state::version_path(&st.state_dir, &q.path, &q.id)?;
    let bytes = fs::read(&vp).map_err(|_| ApiError::not_found("历史版本不存在"))?;
    let name = Path::new(&q.path).file_name().map(|s| s.to_string_lossy().to_string()).unwrap_or_default();
    let dec = crate::textcodec::decode_auto(&bytes);
    Ok(Json(json!({
        "id": q.id,
        "path": q.path,
        "name": name,
        "size": bytes.len(),
        "encoding": dec.encoding,
        "eol": dec.eol,
        "text": dec.text,
        "binary": false,
    })))
}

#[derive(Deserialize)]
pub struct VersionRestoreBody {
    pub path: String,
    pub id: String,
}

// POST /api/versions/restore
pub async fn version_restore(State(st): State<AppState>, Json(body): Json<VersionRestoreBody>) -> Result<Json<Value>, ApiError> {
    let p = paths::validate(&st.config, &body.path)?;
    let vp = state::version_path(&st.state_dir, &body.path, &body.id)?;
    let old_bytes = fs::read(&vp).map_err(|_| ApiError::not_found("历史版本不存在"))?;
    // snapshot current content first
    let settings = state::get_settings_raw(&st.state_dir);
    let keep = state::history_keep(&settings);
    let maxb = state::history_max_bytes(&settings);
    if let Ok(cur) = fs::read(&p) {
        let _ = state::version_snapshot(&st.state_dir, &body.path, &cur, keep.max(1), maxb);
    }
    fsops::atomic_write(&p, &old_bytes, true)?;
    let _ = state::draft_delete_by_path(&st.state_dir, &body.path);
    let meta = fs::metadata(&p)?;
    let mtime = meta
        .modified()
        .ok()
        .and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok())
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0);
    Ok(Json(json!({ "path": p.to_string_lossy(), "size": meta.len(), "mtimeMs": mtime })))
}

#[derive(Deserialize)]
pub struct VersionCreateBody {
    pub path: String,
    pub text: String,
}

// POST /api/versions/snapshot  (explicit snapshot, e.g. before restoring editor content)
pub async fn version_create(State(st): State<AppState>, Json(body): Json<VersionCreateBody>) -> Result<Json<Value>, ApiError> {
    let p = paths::validate(&st.config, &body.path)?;
    let settings = state::get_settings_raw(&st.state_dir);
    let keep = state::history_keep(&settings);
    let maxb = state::history_max_bytes(&settings);
    let bytes = body.text.into_bytes();
    let id = state::version_snapshot(&st.state_dir, &body.path, &bytes, keep.max(1), maxb);
    let _ = p;
    Ok(Json(json!({ "id": id })))
}

// ---------- watch ----------
#[derive(Deserialize)]
pub struct WatchQuery {
    pub path: String,
    #[serde(default)]
    pub since: Option<u64>,
}

// GET /api/fs/watch?path=&since=  -> directory mtime + entry count summary
pub async fn watch(State(st): State<AppState>, Query(q): Query<WatchQuery>) -> Result<Json<Value>, ApiError> {
    let p = paths::validate(&st.config, &q.path)?;
    let meta = fs::metadata(&p)?;
    if !meta.is_dir() {
        return Err(ApiError::bad_request("目标不是目录"));
    }
    let mtime = meta
        .modified()
        .ok()
        .and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok())
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0);
    let count = fs::read_dir(&p).map(|rd| rd.count()).unwrap_or(0);
    let changed = q.since.map(|s| mtime != s).unwrap_or(true);
    Ok(Json(json!({ "path": p.to_string_lossy(), "mtimeMs": mtime, "count": count, "changed": changed })))
}

#[allow(dead_code)]
pub fn _unused_entry(_: Entry) -> Response {
    StatusCode::OK.into_response()
}

pub fn _header_helper(name: &str, v: &str) -> (header::HeaderName, HeaderValue) {
    (header::HeaderName::from_static("x-fnpad"), HeaderValue::from_str(v).unwrap_or(HeaderValue::from_static("")))
}
