use crate::config::ServerConfig;
use crate::error::ApiError;
use crate::paths;
use crate::textcodec;
use serde::Serialize;
use std::fs;
use std::io::Write;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU64, Ordering};
use std::time::{SystemTime, UNIX_EPOCH};

static COUNTER: AtomicU64 = AtomicU64::new(1);

pub fn now_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

pub fn unique_suffix() -> String {
    let n = COUNTER.fetch_add(1, Ordering::Relaxed);
    format!("{}-{}-{}", std::process::id(), now_ms(), n)
}

#[derive(Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct Entry {
    pub name: String,
    pub path: String,
    pub kind: &'static str,
    pub size: u64,
    pub mtime_ms: u64,
    pub readable: bool,
    pub image: bool,
}

#[derive(Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct StatInfo {
    pub path: String,
    pub exists: bool,
    pub is_dir: bool,
    pub size: u64,
    pub mtime_ms: u64,
    pub image: bool,
    pub readonly: bool,
}

fn mtime_ms(meta: &fs::Metadata) -> u64 {
    meta.modified()
        .ok()
        .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

pub fn is_image_name(name: &str) -> bool {
    matches!(
        textcodec::ext_lower(name).as_str(),
        "png" | "jpg" | "jpeg" | "gif" | "webp" | "bmp" | "svg" | "ico" | "avif"
    )
}

pub fn stat_info(p: &Path) -> StatInfo {
    let s = p.to_string_lossy().to_string();
    match fs::metadata(p) {
        Ok(meta) => {
            let is_dir = meta.is_dir();
            let name = p.file_name().map(|n| n.to_string_lossy().to_string()).unwrap_or_default();
            StatInfo {
                path: s,
                exists: true,
                is_dir,
                size: if is_dir { 0 } else { meta.len() },
                mtime_ms: mtime_ms(&meta),
                image: !is_dir && is_image_name(&name),
                readonly: meta.permissions().readonly(),
            }
        }
        Err(_) => StatInfo {
            path: s,
            exists: false,
            is_dir: false,
            size: 0,
            mtime_ms: 0,
            image: false,
            readonly: false,
        },
    }
}

fn natural_cmp(a: &str, b: &str) -> std::cmp::Ordering {
    let mut ai = a.chars().peekable();
    let mut bi = b.chars().peekable();
    loop {
        match (ai.peek().copied(), bi.peek().copied()) {
            (None, None) => return std::cmp::Ordering::Equal,
            (None, Some(_)) => return std::cmp::Ordering::Less,
            (Some(_), None) => return std::cmp::Ordering::Greater,
            (Some(ca), Some(cb)) => {
                if ca.is_ascii_digit() && cb.is_ascii_digit() {
                    let mut na = String::new();
                    while let Some(&c) = ai.peek() {
                        if c.is_ascii_digit() {
                            na.push(c);
                            ai.next();
                        } else {
                            break;
                        }
                    }
                    let mut nb = String::new();
                    while let Some(&c) = bi.peek() {
                        if c.is_ascii_digit() {
                            nb.push(c);
                            bi.next();
                        } else {
                            break;
                        }
                    }
                    let ta = na.trim_start_matches('0');
                    let tb = nb.trim_start_matches('0');
                    let ord = ta.len().cmp(&tb.len()).then_with(|| ta.cmp(tb)).then_with(|| na.len().cmp(&nb.len()));
                    if ord != std::cmp::Ordering::Equal {
                        return ord;
                    }
                } else {
                    let la = ca.to_lowercase().next().unwrap_or(ca);
                    let lb = cb.to_lowercase().next().unwrap_or(cb);
                    let ord = la.cmp(&lb).then_with(|| ca.cmp(&cb));
                    if ord != std::cmp::Ordering::Equal {
                        return ord;
                    }
                    ai.next();
                    bi.next();
                }
            }
        }
    }
}

pub fn list_dir(cfg: &ServerConfig, dir: &Path, show_hidden: bool) -> Result<Vec<Entry>, ApiError> {
    let rd = fs::read_dir(dir).map_err(|e| {
        if e.kind() == std::io::ErrorKind::PermissionDenied {
            ApiError::forbidden(format!("没有权限读取目录：{}", dir.display()))
        } else {
            ApiError::from(e)
        }
    })?;
    let mut items: Vec<Entry> = Vec::new();
    for ent in rd.flatten() {
        let name = ent.file_name().to_string_lossy().to_string();
        if !show_hidden && name.starts_with('.') {
            continue;
        }
        let p = dir.join(&name);
        let link_meta = fs::symlink_metadata(&p);
        let is_symlink = link_meta.as_ref().map(|m| m.file_type().is_symlink()).unwrap_or(false);
        // follow symlink for type; broken symlink => skip as unreadable file entry
        let meta = match fs::metadata(&p) {
            Ok(m) => m,
            Err(_) => {
                if is_symlink {
                    let _ = cfg;
                    continue;
                }
                continue;
            }
        };
        let is_dir = meta.is_dir();
        let kind = if is_dir {
            "dir"
        } else if is_image_name(&name) {
            "image"
        } else {
            "file"
        };
        items.push(Entry {
            name,
            path: p.to_string_lossy().to_string(),
            kind,
            size: if is_dir { 0 } else { meta.len() },
            mtime_ms: mtime_ms(&meta),
            readable: true,
            image: !is_dir && kind == "image",
        });
    }
    items.sort_by(|a, b| {
        let ad = a.kind == "dir";
        let bd = b.kind == "dir";
        bd.cmp(&ad).then_with(|| natural_cmp(&a.name, &b.name))
    });
    Ok(items)
}

pub fn list_roots(cfg: &ServerConfig) -> (Vec<(String, String)>, String) {
    let mut roots: Vec<(String, String)> = Vec::new();
    if let Ok(rd) = fs::read_dir("/") {
        let mut vols: Vec<String> = rd
            .flatten()
            .filter_map(|e| {
                let name = e.file_name().to_string_lossy().to_string();
                if name.starts_with("vol") && e.path().is_dir() {
                    Some(name)
                } else {
                    None
                }
            })
            .collect();
        vols.sort_by(|a, b| natural_cmp(a, b));
        for v in vols {
            roots.push((v.clone(), format!("/{v}")));
        }
    }
    for extra in &cfg.extra_roots {
        let e = extra.trim().trim_end_matches('/').to_string();
        if e.is_empty() || roots.iter().any(|(_, p)| *p == e) {
            continue;
        }
        let name = Path::new(&e).file_name().map(|s| s.to_string_lossy().to_string()).unwrap_or_else(|| e.clone());
        roots.push((name, e));
    }
    if roots.is_empty() {
        roots.push(("root".to_string(), "/".to_string()));
    }
    let default = if Path::new("/vol1").is_dir() {
        "/vol1".to_string()
    } else {
        roots[0].1.clone()
    };
    (roots, default)
}

// ---------- atomic write ----------

pub fn atomic_write(target: &Path, bytes: &[u8], keep_mode: bool) -> Result<(), ApiError> {
    let parent = target.parent().ok_or_else(|| ApiError::bad_request("路径无效"))?;
    let old_mode = if keep_mode {
        fs::metadata(target).ok().map(|m| m.permissions())
    } else {
        None
    };
    let fname = target.file_name().map(|s| s.to_string_lossy().to_string()).unwrap_or_else(|| "file".into());
    let tmp = parent.join(format!(".fnpad.tmp.{}.{}", std::process::id(), unique_suffix()));
    let _ = fname;
    let result = (|| -> std::io::Result<()> {
        let mut f = fs::OpenOptions::new().write(true).create_new(true).open(&tmp)?;
        f.write_all(bytes)?;
        f.sync_all()?;
        drop(f);
        if let Some(perm) = old_mode.clone() {
            let _ = fs::set_permissions(&tmp, perm);
        }
        fs::rename(&tmp, target)?;
        Ok(())
    })();
    if result.is_err() {
        let _ = fs::remove_file(&tmp);
    }
    result.map_err(ApiError::from)
}

pub fn copy_dir_recursive(src: &Path, dst: &Path) -> std::io::Result<u64> {
    let mut total = 0u64;
    fs::create_dir_all(dst)?;
    for ent in fs::read_dir(src)? {
        let ent = ent?;
        let sp = ent.path();
        let dp = dst.join(ent.file_name());
        let ft = ent.file_type()?;
        if ft.is_dir() {
            total += copy_dir_recursive(&sp, &dp)?;
        } else if ft.is_symlink() {
            #[cfg(unix)]
            {
                let target = fs::read_link(&sp)?;
                let _ = std::os::unix::fs::symlink(target, &dp);
            }
            #[cfg(not(unix))]
            {
                fs::copy(&sp, &dp)?;
            }
        } else {
            total += fs::copy(&sp, &dp)?;
        }
    }
    Ok(total)
}

pub fn dir_size(p: &Path) -> u64 {
    let meta = match fs::symlink_metadata(p) {
        Ok(m) => m,
        Err(_) => return 0,
    };
    if meta.is_dir() {
        let mut total = 0;
        if let Ok(rd) = fs::read_dir(p) {
            for ent in rd.flatten() {
                total += dir_size(&ent.path());
            }
        }
        total
    } else {
        meta.len()
    }
}

pub fn remove_any(p: &Path) -> std::io::Result<()> {
    let meta = fs::symlink_metadata(p)?;
    if meta.is_dir() {
        fs::remove_dir_all(p)
    } else {
        fs::remove_file(p)
    }
}

pub fn move_any(src: &Path, dst: &Path) -> std::io::Result<()> {
    match fs::rename(src, dst) {
        Ok(()) => Ok(()),
        Err(e) => {
            // cross-device fallback
            let meta = fs::symlink_metadata(src)?;
            if meta.is_dir() {
                copy_dir_recursive(src, dst)?;
                fs::remove_dir_all(src)?;
            } else {
                fs::copy(src, dst)?;
                fs::remove_file(src)?;
            }
            let _ = e;
            Ok(())
        }
    }
}

pub fn copy_any(src: &Path, dst: &Path) -> std::io::Result<u64> {
    let meta = fs::symlink_metadata(src)?;
    if meta.is_dir() {
        copy_dir_recursive(src, dst)
    } else {
        fs::copy(src, dst)
    }
}

/// Generate a non-existing name inside dir: "name (1).ext", "name (2).ext"...
pub fn unique_name_in(dir: &Path, name: &str) -> String {
    if !dir.join(name).exists() {
        return name.to_string();
    }
    let (stem, ext) = match name.rfind('.') {
        Some(i) if i > 0 => (&name[..i], &name[i..]),
        _ => (name, ""),
    };
    for i in 1..10000 {
        let cand = format!("{stem} ({i}){ext}");
        if !dir.join(&cand).exists() {
            return cand;
        }
    }
    format!("{stem} ({}){ext}", unique_suffix())
}

pub fn unique_path(dir: &Path, name: &str) -> PathBuf {
    dir.join(unique_name_in(dir, name))
}

pub fn validate_child_path(cfg: &ServerConfig, raw_parent: &str, name: &str) -> Result<(PathBuf, PathBuf), ApiError> {
    paths::validate_name(name)?;
    let parent = paths::validate(cfg, raw_parent)?;
    if !parent.is_dir() {
        return Err(ApiError::not_found(format!("目录不存在：{}", parent.display())));
    }
    let dest = parent.join(name);
    Ok((parent, dest))
}
