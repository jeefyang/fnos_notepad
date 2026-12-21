use crate::app_state::AppState;
use crate::error::ApiError;
use crate::paths;
use axum::extract::{Query, State};
use axum::Json;
use serde::Deserialize;
use serde_json::{json, Value};
use std::collections::{BTreeSet, HashMap};
use std::fs::{self, File};
use std::io::Read;
use std::path::Path;

#[derive(Deserialize)]
pub struct CompareQuery {
    pub left: String,
    pub right: String,
    #[serde(default)]
    pub max: Option<usize>,
}

#[derive(Clone)]
struct Meta {
    is_dir: bool,
    size: u64,
    mtime: u64,
}

const SKIP_DIRS: &[&str] = &["node_modules", ".git", "@eaDir", "#recycle", ".Trash", ".Trash-1000", "__pycache__"];
const HASH_LIMIT: u64 = 64 * 1024 * 1024;

fn walk_dir(root: &Path, dir: &Path, rel: &str, out: &mut HashMap<String, Meta>, counter: &mut usize, limit: usize) -> bool {
    let mut entries: Vec<_> = match fs::read_dir(dir) {
        Ok(rd) => rd.filter_map(|e| e.ok()).collect(),
        Err(_) => return true,
    };
    entries.sort_by_key(|e| e.file_name());
    for e in entries {
        if *counter >= limit {
            return false;
        }
        let ft = match e.file_type() {
            Ok(t) => t,
            Err(_) => continue,
        };
        if ft.is_symlink() {
            continue;
        }
        let name = e.file_name().to_string_lossy().to_string();
        let child_rel = if rel.is_empty() { name.clone() } else { format!("{rel}/{name}") };
        let path = e.path();
        if ft.is_dir() {
            if SKIP_DIRS.contains(&name.as_str()) {
                continue;
            }
            *counter += 1;
            let meta = match fs::metadata(&path) {
                Ok(m) => m,
                Err(_) => continue,
            };
            let mtime = meta
                .modified()
                .ok()
                .and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok())
                .map(|d| d.as_millis() as u64)
                .unwrap_or(0);
            out.insert(child_rel.clone(), Meta { is_dir: true, size: 0, mtime });
            if !walk_dir(root, &path, &child_rel, out, counter, limit) {
                return false;
            }
        } else if ft.is_file() {
            *counter += 1;
            let meta = match fs::metadata(&path) {
                Ok(m) => m,
                Err(_) => continue,
            };
            let mtime = meta
                .modified()
                .ok()
                .and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok())
                .map(|d| d.as_millis() as u64)
                .unwrap_or(0);
            out.insert(child_rel, Meta { is_dir: false, size: meta.len(), mtime });
        }
    }
    let _ = root;
    true
}

fn file_hash(path: &Path) -> Option<u64> {
    let mut f = File::open(path).ok()?;
    let mut h = xxhash_rust::xxh3::Xxh3::new();
    let mut buf = vec![0u8; 64 * 1024];
    loop {
        let n = f.read(&mut buf).ok()?;
        if n == 0 {
            break;
        }
        h.update(&buf[..n]);
    }
    Some(h.digest())
}

fn files_differ(left: &Path, right: &Path, lm: &Meta, rm: &Meta) -> bool {
    if lm.size != rm.size {
        return true;
    }
    if lm.size == 0 {
        return false;
    }
    if lm.size <= HASH_LIMIT {
        match (file_hash(left), file_hash(right)) {
            (Some(a), Some(b)) => return a != b,
            _ => {}
        }
    }
    lm.mtime != rm.mtime
}

pub async fn compare_dirs(State(st): State<AppState>, Query(q): Query<CompareQuery>) -> Result<Json<Value>, ApiError> {
    let left = paths::validate(&st.config, &q.left)?;
    let right = paths::validate(&st.config, &q.right)?;
    let lm = fs::metadata(&left)?;
    let rm = fs::metadata(&right)?;
    if !lm.is_dir() {
        return Err(ApiError::bad_request("左侧不是文件夹"));
    }
    if !rm.is_dir() {
        return Err(ApiError::bad_request("右侧不是文件夹"));
    }
    let limit = q.max.unwrap_or(8000).clamp(10, 50000);
    let left_s = left.to_string_lossy().to_string();
    let right_s = right.to_string_lossy().to_string();

    let out = tokio::task::spawn_blocking(move || -> Value {
        let mut lmap: HashMap<String, Meta> = HashMap::new();
        let mut rmap: HashMap<String, Meta> = HashMap::new();
        let mut lc = 0usize;
        let mut rc = 0usize;
        let l_ok = walk_dir(&left, &left, "", &mut lmap, &mut lc, limit);
        let r_ok = walk_dir(&right, &right, "", &mut rmap, &mut rc, limit);
        let truncated = !l_ok || !r_ok;
        let mut keys: BTreeSet<String> = BTreeSet::new();
        for k in lmap.keys() {
            keys.insert(k.clone());
        }
        for k in rmap.keys() {
            keys.insert(k.clone());
        }
        let mut entries: Vec<Value> = Vec::new();
        let (mut same, mut added, mut removed, mut different) = (0usize, 0usize, 0usize, 0usize);
        for key in keys {
            let l = lmap.get(&key);
            let r = rmap.get(&key);
            let lpath = format!("{}/{}", left_s.trim_end_matches('/'), key);
            let rpath = format!("{}/{}", right_s.trim_end_matches('/'), key);
            let mk = |status: &str, l: Option<&Meta>, r: Option<&Meta>| -> Value {
                json!({
                    "rel": key,
                    "status": status,
                    "leftPath": l.map(|_| lpath.clone()),
                    "rightPath": r.map(|_| rpath.clone()),
                    "leftSize": l.map(|m| m.size),
                    "rightSize": r.map(|m| m.size),
                    "leftMtimeMs": l.map(|m| m.mtime),
                    "rightMtimeMs": r.map(|m| m.mtime),
                    "leftIsDir": l.map(|m| m.is_dir),
                    "rightIsDir": r.map(|m| m.is_dir),
                })
            };
            match (l, r) {
                (Some(lm), Some(rm)) => {
                    if lm.is_dir && rm.is_dir {
                        continue;
                    }
                    if lm.is_dir != rm.is_dir {
                        entries.push(mk("type", Some(lm), Some(rm)));
                        different += 1;
                    } else if files_differ(Path::new(&lpath), Path::new(&rpath), lm, rm) {
                        entries.push(mk("different", Some(lm), Some(rm)));
                        different += 1;
                    } else {
                        same += 1;
                    }
                }
                (Some(lm), None) => {
                    if lm.is_dir {
                        continue;
                    }
                    entries.push(mk("removed", Some(lm), None));
                    removed += 1;
                }
                (None, Some(rm)) => {
                    if rm.is_dir {
                        continue;
                    }
                    entries.push(mk("added", None, Some(rm)));
                    added += 1;
                }
                _ => {}
            }
        }
        json!({
            "left": left_s,
            "right": right_s,
            "entries": entries,
            "counts": { "same": same, "added": added, "removed": removed, "different": different },
            "truncated": truncated,
        })
    })
    .await
    .map_err(|e| ApiError::internal(format!("对比任务失败：{e}")))?;
    Ok(Json(out))
}
