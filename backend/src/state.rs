use crate::error::ApiError;
use crate::fsops::{now_ms, unique_suffix};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::fs;
use std::path::{Path, PathBuf};

pub const SETTINGS_MAX: usize = 1024 * 1024;
pub const SESSION_MAX: usize = 256 * 1024;
pub const DRAFT_MAX: usize = 32 * 1024 * 1024;

pub fn state_dir() -> PathBuf {
    if let Ok(v) = std::env::var("FNPAD_STATE_DIR") {
        if !v.is_empty() {
            return PathBuf::from(v);
        }
    }
    if let Ok(v) = std::env::var("TRIM_PKGVAR") {
        if !v.is_empty() {
            return PathBuf::from(v).join("state");
        }
    }
    std::env::current_dir().unwrap_or_else(|_| PathBuf::from(".")).join(".fnpad-state")
}

pub fn hash_id(s: &str) -> String {
    format!("{:016x}", xxhash_rust::xxh3::xxh3_64(s.as_bytes()))
}

pub fn ensure_dir(p: &Path) -> Result<(), ApiError> {
    fs::create_dir_all(p).map_err(ApiError::from)
}

pub fn read_json_file(p: &Path) -> Option<Value> {
    let text = fs::read_to_string(p).ok()?;
    serde_json::from_str(&text).ok()
}

/// Atomic write of bytes to a file inside state dir.
pub fn write_file_atomic(target: &Path, bytes: &[u8]) -> Result<(), ApiError> {
    if let Some(parent) = target.parent() {
        ensure_dir(parent)?;
    }
    let tmp = target.with_file_name(format!(
        ".tmp.{}.{}",
        target.file_name().map(|s| s.to_string_lossy().to_string()).unwrap_or_default(),
        unique_suffix()
    ));
    let _ = fs::remove_file(&tmp);
    let res = (|| -> std::io::Result<()> {
        let mut f = fs::File::create(&tmp)?;
        use std::io::Write;
        f.write_all(bytes)?;
        f.sync_all()?;
        drop(f);
        fs::rename(&tmp, target)?;
        Ok(())
    })();
    if res.is_err() {
        let _ = fs::remove_file(&tmp);
    }
    res.map_err(ApiError::from)
}

// ---------- settings / session ----------

pub fn get_settings_raw(state: &Path) -> Value {
    read_json_file(&state.join("settings.json")).unwrap_or_else(|| Value::Object(Default::default()))
}

pub fn put_settings_raw(state: &Path, body: &[u8]) -> Result<usize, ApiError> {
    if body.len() > SETTINGS_MAX {
        return Err(ApiError::new(axum::http::StatusCode::PAYLOAD_TOO_LARGE, "too_large", "设置文件超过 1MB 上限"));
    }
    let v: Value = serde_json::from_slice(body).map_err(|e| ApiError::bad_request(format!("设置不是合法 JSON：{e}")))?;
    if !v.is_object() {
        return Err(ApiError::bad_request("设置必须是 JSON 对象"));
    }
    let out = serde_json::to_vec(&v).map_err(|e| ApiError::internal(e.to_string()))?;
    write_file_atomic(&state.join("settings.json"), &out)?;
    Ok(out.len())
}

pub fn get_session_raw(state: &Path) -> Value {
    read_json_file(&state.join("session.json")).unwrap_or_else(|| Value::Object(Default::default()))
}

pub fn put_session_raw(state: &Path, body: &[u8]) -> Result<usize, ApiError> {
    if body.len() > SESSION_MAX {
        return Err(ApiError::new(axum::http::StatusCode::PAYLOAD_TOO_LARGE, "too_large", "会话文件超过 256KB 上限"));
    }
    let v: Value = serde_json::from_slice(body).map_err(|e| ApiError::bad_request(format!("会话不是合法 JSON：{e}")))?;
    if !v.is_object() {
        return Err(ApiError::bad_request("会话必须是 JSON 对象"));
    }
    let out = serde_json::to_vec(&v).map_err(|e| ApiError::internal(e.to_string()))?;
    write_file_atomic(&state.join("session.json"), &out)?;
    Ok(out.len())
}

pub fn settings_u64(settings: &Value, key: &str, default: u64) -> u64 {
    settings.get(key).and_then(|v| v.as_u64()).unwrap_or(default)
}

pub fn history_keep(settings: &Value) -> usize {
    settings_u64(settings, "historyKeep", 5).min(20) as usize
}

pub fn history_max_bytes(settings: &Value) -> u64 {
    settings_u64(settings, "historyMaxBytes", 8 * 1024 * 1024)
}

// ---------- drafts ----------

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DraftMeta {
    pub id: String,
    pub path: String,
    pub saved_at: u64,
    pub base_mtime_ms: u64,
    pub size: usize,
}

pub fn drafts_dir(state: &Path) -> PathBuf {
    state.join("drafts")
}

pub fn draft_list(state: &Path) -> Vec<DraftMeta> {
    let dir = drafts_dir(state);
    let mut out = Vec::new();
    if let Ok(rd) = fs::read_dir(&dir) {
        for e in rd.flatten() {
            if let Some(v) = read_json_file(&e.path()) {
                let id = e.file_name().to_string_lossy().trim_end_matches(".json").to_string();
                let path = v.get("path").and_then(|x| x.as_str()).unwrap_or("").to_string();
                if path.is_empty() {
                    continue;
                }
                out.push(DraftMeta {
                    id,
                    path,
                    saved_at: v.get("savedAt").and_then(|x| x.as_u64()).unwrap_or(0),
                    base_mtime_ms: v.get("baseMtimeMs").and_then(|x| x.as_u64()).unwrap_or(0),
                    size: v.get("text").and_then(|x| x.as_str()).map(|s| s.len()).unwrap_or(0),
                });
            }
        }
    }
    out.sort_by(|a, b| b.saved_at.cmp(&a.saved_at));
    out
}

pub fn draft_put(state: &Path, body: &[u8]) -> Result<String, ApiError> {
    if body.len() > DRAFT_MAX {
        return Err(ApiError::new(axum::http::StatusCode::PAYLOAD_TOO_LARGE, "too_large", "草稿过大"));
    }
    let v: Value = serde_json::from_slice(body).map_err(|e| ApiError::bad_request(format!("草稿不是合法 JSON：{e}")))?;
    let path = v.get("path").and_then(|x| x.as_str()).ok_or_else(|| ApiError::bad_request("草稿缺少 path"))?;
    let id = hash_id(path);
    write_file_atomic(&drafts_dir(state).join(format!("{id}.json")), body)?;
    Ok(id)
}

pub fn draft_get(state: &Path, id: &str) -> Result<Value, ApiError> {
    if id.is_empty() || !id.chars().all(|c| c.is_ascii_hexdigit()) {
        return Err(ApiError::bad_request("草稿 id 无效"));
    }
    read_json_file(&drafts_dir(state).join(format!("{id}.json"))).ok_or_else(|| ApiError::not_found("草稿不存在"))
}

pub fn draft_delete(state: &Path, id: &str) -> Result<(), ApiError> {
    if id.is_empty() || !id.chars().all(|c| c.is_ascii_hexdigit()) {
        return Err(ApiError::bad_request("草稿 id 无效"));
    }
    let p = drafts_dir(state).join(format!("{id}.json"));
    match fs::remove_file(&p) {
        Ok(()) => Ok(()),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(()),
        Err(e) => Err(ApiError::from(e)),
    }
}

pub fn draft_delete_by_path(state: &Path, path: &str) -> Result<(), ApiError> {
    draft_delete(state, &hash_id(path))
}

// ---------- history versions ----------

pub fn versions_root(state: &Path) -> PathBuf {
    state.join("versions")
}

pub fn version_dir(state: &Path, path: &str) -> PathBuf {
    versions_root(state).join(hash_id(path))
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct VersionMeta {
    pub id: String,
    pub size: u64,
    pub mtime_ms: u64,
    pub created_at: u64,
}

pub fn version_list(state: &Path, path: &str) -> Vec<VersionMeta> {
    let dir = version_dir(state, path);
    let mut out = Vec::new();
    if let Ok(rd) = fs::read_dir(&dir) {
        for e in rd.flatten() {
            let name = e.file_name().to_string_lossy().to_string();
            if let Some(id) = name.strip_suffix(".bak") {
                if let Ok(ms) = id.parse::<u64>() {
                    if let Ok(meta) = e.metadata() {
                        out.push(VersionMeta {
                            id: id.to_string(),
                            size: meta.len(),
                            mtime_ms: meta.modified().ok().and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok()).map(|d| d.as_millis() as u64).unwrap_or(ms),
                            created_at: ms,
                        });
                    }
                }
            }
        }
    }
    out.sort_by(|a, b| b.created_at.cmp(&a.created_at));
    out
}

pub fn version_path(state: &Path, path: &str, id: &str) -> Result<PathBuf, ApiError> {
    if id.is_empty() || !id.chars().all(|c| c.is_ascii_digit()) {
        return Err(ApiError::bad_request("版本 id 无效"));
    }
    Ok(version_dir(state, path).join(format!("{id}.bak")))
}

/// Save a snapshot of the given bytes for `path` and prune to `keep` newest. Returns version id.
pub fn version_snapshot(state: &Path, path: &str, bytes: &[u8], keep: usize, max_bytes: u64) -> Option<String> {
    if keep == 0 || bytes.len() as u64 > max_bytes {
        return None;
    }
    let dir = version_dir(state, path);
    if fs::create_dir_all(&dir).is_err() {
        return None;
    }
    let mut ts = now_ms();
    while dir.join(format!("{ts}.bak")).exists() {
        ts += 1;
    }
    let id = ts.to_string();
    if write_file_atomic(&dir.join(format!("{id}.bak")), bytes).is_err() {
        return None;
    }
    let mut list = version_list(state, path);
    if list.len() > keep {
        for v in list.drain(keep..) {
            let _ = fs::remove_file(dir.join(format!("{}.bak", v.id)));
        }
    }
    // drop empty dirs handled elsewhere
    Some(id)
}

/// Ensure total size of all versions does not exceed quota bytes (default 200MB), removing oldest first.
pub fn versions_prune_quota(state: &Path, quota: u64) {
    let root = versions_root(state);
    let mut files: Vec<(u64, u64, PathBuf)> = Vec::new(); // (created, size, path)
    let mut total = 0u64;
    if let Ok(rd) = fs::read_dir(&root) {
        for d in rd.flatten() {
            if let Ok(inner) = fs::read_dir(d.path()) {
                for f in inner.flatten() {
                    let name = f.file_name().to_string_lossy().to_string();
                    if let Some(id) = name.strip_suffix(".bak") {
                        if let (Ok(ms), Ok(meta)) = (id.parse::<u64>(), f.metadata()) {
                            total += meta.len();
                            files.push((ms, meta.len(), f.path()));
                        }
                    }
                }
            }
        }
    }
    if total <= quota {
        return;
    }
    files.sort_by_key(|x| x.0);
    for (_, size, p) in files {
        if total <= quota {
            break;
        }
        if fs::remove_file(&p).is_ok() {
            total = total.saturating_sub(size);
        }
    }
}

// ---------- trash ----------

#[derive(Serialize, Deserialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct TrashItem {
    pub id: String,
    pub name: String,
    pub original_path: String,
    pub deleted_at: u64,
    pub is_dir: bool,
    pub size: u64,
}

pub fn trash_dir(state: &Path) -> PathBuf {
    state.join("trash")
}

pub fn trash_manifest_path(state: &Path) -> PathBuf {
    trash_dir(state).join("manifest.json")
}

pub fn trash_list(state: &Path) -> Vec<TrashItem> {
    let mut items: Vec<TrashItem> = read_json_file(&trash_manifest_path(state))
        .and_then(|v| serde_json::from_value::<Vec<TrashItem>>(v).ok())
        .unwrap_or_default();
    items.retain(|it| trash_dir(state).join(&it.id).exists());
    items.sort_by(|a, b| b.deleted_at.cmp(&a.deleted_at));
    items
}

pub fn trash_save_manifest(state: &Path, items: &[TrashItem]) {
    if let Ok(out) = serde_json::to_vec(items) {
        let _ = write_file_atomic(&trash_manifest_path(state), &out);
    }
}

pub fn trash_move_in(state: &Path, src: &Path) -> Result<TrashItem, ApiError> {
    ensure_dir(&trash_dir(state))?;
    let name = src.file_name().map(|s| s.to_string_lossy().to_string()).ok_or_else(|| ApiError::bad_request("无法删除根目录"))?;
    let meta = fs::symlink_metadata(src)?;
    let is_dir = meta.is_dir();
    let size = if is_dir { crate::fsops::dir_size(src) } else { meta.len() };
    let id = format!("{}-{}", now_ms(), &crate::fsops::unique_suffix()[..8.min(crate::fsops::unique_suffix().len())]);
    let item_dir = trash_dir(state).join(&id);
    ensure_dir(&item_dir)?;
    let dest = item_dir.join(&name);
    if let Err(e) = crate::fsops::move_any(src, &dest) {
        let _ = fs::remove_dir_all(&item_dir);
        return Err(ApiError::internal(format!("移入回收站失败：{e}")));
    }
    let item = TrashItem {
        id,
        name,
        original_path: src.to_string_lossy().to_string(),
        deleted_at: now_ms(),
        is_dir,
        size,
    };
    let mut items = trash_list(state);
    items.push(item.clone());
    trash_save_manifest(state, &items);
    Ok(item)
}

pub fn trash_restore(state: &Path, id: &str, overwrite: bool, auto_rename: bool) -> Result<PathBuf, ApiError> {
    let items = trash_list(state);
    let item = items.iter().find(|i| i.id == id).cloned().ok_or_else(|| ApiError::not_found("回收站项不存在"))?;
    let item_dir = trash_dir(state).join(&item.id);
    let stored = item_dir.join(&item.name);
    if !stored.exists() {
        return Err(ApiError::not_found("回收站文件已丢失"));
    }
    let src_path = PathBuf::from(&item.original_path);
    let parent = src_path.parent().map(|p| p.to_path_buf()).unwrap_or_else(|| PathBuf::from("/"));
    ensure_dir(&parent)?;
    let mut target = src_path.clone();
    if target.exists() {
        if overwrite {
            crate::fsops::remove_any(&target).map_err(|e| ApiError::internal(format!("覆盖失败：{e}")))?;
        } else if auto_rename {
            let name = src_path.file_name().map(|s| s.to_string_lossy().to_string()).unwrap_or_default();
            target = crate::fsops::unique_path(&parent, &name);
        } else {
            return Err(ApiError::new(axum::http::StatusCode::CONFLICT, "exists", "原路径已存在文件"));
        }
    }
    crate::fsops::move_any(&stored, &target).map_err(|e| ApiError::internal(format!("还原失败：{e}")))?;
    let _ = fs::remove_dir_all(&item_dir);
    let rest: Vec<TrashItem> = items.into_iter().filter(|i| i.id != id).collect();
    trash_save_manifest(state, &rest);
    Ok(target)
}

pub fn trash_delete_item(state: &Path, id: &str) -> Result<(), ApiError> {
    let items = trash_list(state);
    let item_dir = trash_dir(state).join(id);
    if item_dir.exists() {
        fs::remove_dir_all(&item_dir).map_err(|e| ApiError::internal(format!("删除失败：{e}")))?;
    }
    let rest: Vec<TrashItem> = items.into_iter().filter(|i| i.id != id).collect();
    trash_save_manifest(state, &rest);
    Ok(())
}

pub fn trash_empty(state: &Path) -> Result<usize, ApiError> {
    let items = trash_list(state);
    let n = items.len();
    let dir = trash_dir(state);
    if dir.exists() {
        // remove item dirs but keep trash root
        if let Ok(rd) = fs::read_dir(&dir) {
            for e in rd.flatten() {
                if e.file_name() == "manifest.json" {
                    continue;
                }
                let _ = crate::fsops::remove_any(&e.path());
            }
        }
    }
    trash_save_manifest(state, &[]);
    Ok(n)
}

/// Startup / daily cleanup: expire trash items older than retentionDays and prune versions quota.
pub fn cleanup_once(state: &Path) {
    let settings = get_settings_raw(state);
    let days = settings_u64(&settings, "trashRetentionDays", 30).clamp(1, 3650);
    let cutoff = now_ms().saturating_sub(days * 24 * 3600 * 1000);
    let mut items = trash_list(state);
    let before = items.len();
    let keep: Vec<TrashItem> = items.drain(..).filter(|it| it.deleted_at >= cutoff).collect();
    if keep.len() != before {
        // remove expired dirs
        for it in &items {
            let _ = fs::remove_dir_all(trash_dir(state).join(&it.id));
        }
        trash_save_manifest(state, &keep);
        tracing::info!(target: "cleanup", "expired {} trash items", before - keep.len());
    }
    versions_prune_quota(state, 200 * 1024 * 1024);
}
