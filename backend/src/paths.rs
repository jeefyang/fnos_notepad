use crate::config::ServerConfig;
use crate::error::ApiError;
use std::path::{Component, Path, PathBuf};

/// Collapse duplicate slashes and trailing slash (keep root "/").
pub fn normalize_abs(raw: &str) -> String {
    let mut out = String::with_capacity(raw.len());
    let mut last_slash = false;
    for ch in raw.chars() {
        if ch == '/' {
            if !last_slash {
                out.push('/');
            }
            last_slash = true;
        } else {
            out.push(ch);
            last_slash = false;
        }
    }
    if out.len() > 1 && out.ends_with('/') {
        out.pop();
    }
    if out.is_empty() {
        out.push('/');
    }
    out
}

fn has_allowed_prefix(cfg: &ServerConfig, p: &Path) -> bool {
    for root in &cfg.allow_roots {
        let root = root.trim_end_matches('/');
        if root.is_empty() {
            return true; // "/"
        }
        if p.starts_with(Path::new(root)) {
            return true;
        }
    }
    false
}

fn canonical_allowed(cfg: &ServerConfig, canon: &Path) -> bool {
    for root in &cfg.allow_roots {
        let root = root.trim_end_matches('/');
        if root.is_empty() {
            return true;
        }
        let root_path = Path::new(root);
        let root_canon = std::fs::canonicalize(root_path).unwrap_or_else(|_| root_path.to_path_buf());
        if canon.starts_with(&root_canon) {
            return true;
        }
    }
    false
}

/// Validate a user-supplied absolute path against the config and return a normalized PathBuf.
pub fn validate(cfg: &ServerConfig, raw: &str) -> Result<PathBuf, ApiError> {
    if raw.is_empty() {
        return Err(ApiError::bad_request("路径不能为空"));
    }
    if !raw.starts_with('/') {
        return Err(ApiError::bad_request("路径必须是绝对路径"));
    }
    if raw.chars().any(|c| c == '\0' || (c as u32) < 0x20) {
        return Err(ApiError::bad_request("路径包含非法字符"));
    }
    if raw.split('/').any(|seg| seg == "..") {
        return Err(ApiError::bad_request("路径不允许包含 .."));
    }
    let clean = normalize_abs(raw);
    let p = PathBuf::from(&clean);
    if !has_allowed_prefix(cfg, &p) {
        return Err(ApiError::forbidden("路径不在允许访问的根目录内"));
    }

    if p.exists() {
        if let Ok(canon) = std::fs::canonicalize(&p) {
            if !canonical_allowed(cfg, &canon) {
                return Err(ApiError::forbidden("路径的真实目标不在允许访问的根目录内"));
            }
        }
        return Ok(p);
    }

    // Non-existing: canonicalize nearest existing ancestor and re-check.
    let mut ancestor: &Path = &p;
    while !ancestor.exists() {
        match ancestor.parent() {
            Some(parent) if parent != ancestor => ancestor = parent,
            _ => break,
        }
    }
    if let Ok(canon) = std::fs::canonicalize(ancestor) {
        if !canonical_allowed(cfg, &canon) {
            return Err(ApiError::forbidden("父目录的真实路径不在允许访问的根目录内"));
        }
    }
    Ok(p)
}

pub fn validate_name(name: &str) -> Result<(), ApiError> {
    if name.is_empty() {
        return Err(ApiError::bad_request("名称不能为空"));
    }
    if name == "." || name == ".." {
        return Err(ApiError::bad_request("名称无效"));
    }
    if name.len() > 255 {
        return Err(ApiError::bad_request("名称过长"));
    }
    if name.chars().any(|c| matches!(c, '/' | '\\' | '\0' | ':' | '*' | '?' | '"' | '<' | '>' | '|') || (c as u32) < 0x20) {
        return Err(ApiError::bad_request("名称包含非法字符（/ \\ : * ? \" < > | 或控制字符）"));
    }
    Ok(())
}

pub fn parent_of(p: &Path) -> PathBuf {
    p.parent().map(|x| x.to_path_buf()).unwrap_or_else(|| PathBuf::from("/"))
}

pub fn file_name_of(p: &Path) -> String {
    p.file_name().map(|s| s.to_string_lossy().to_string()).unwrap_or_default()
}

/// Ensure a path is not one of the filesystem roots (can't delete/rename/move roots).
pub fn is_root_path(cfg: &ServerConfig, p: &Path) -> bool {
    if p == Path::new("/") {
        return true;
    }
    for root in &cfg.allow_roots {
        let r = root.trim_end_matches('/');
        if !r.is_empty() && p == Path::new(r) {
            return true;
        }
    }
    false
}

/// Check whether `child` is inside (or equal to) `parent` lexically after canonicalization.
pub fn is_same_or_inside(parent: &Path, child: &Path) -> bool {
    let pc = std::fs::canonicalize(parent).unwrap_or_else(|_| parent.to_path_buf());
    let cc = std::fs::canonicalize(child).unwrap_or_else(|_| child.to_path_buf());
    cc == pc || cc.starts_with(&pc)
}

pub fn path_to_string(p: &Path) -> String {
    p.to_string_lossy().to_string()
}

/// Clean a path's components without touching the filesystem (used for display).
pub fn components_count(p: &Path) -> usize {
    p.components().filter(|c| matches!(c, Component::Normal(_))).count()
}
