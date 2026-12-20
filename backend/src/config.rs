use serde::{Deserialize, Serialize};
use std::path::{Path, PathBuf};

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct ServerConfig {
    pub allow_roots: Vec<String>,
    pub max_full_read_bytes: u64,
    pub upload_max_bytes: u64,
    pub search_max_file_bytes: u64,
    pub extra_roots: Vec<String>,
}

impl Default for ServerConfig {
    fn default() -> Self {
        Self {
            allow_roots: vec!["/".to_string()],
            max_full_read_bytes: 64 * 1024 * 1024,
            upload_max_bytes: 200 * 1024 * 1024,
            search_max_file_bytes: 8 * 1024 * 1024,
            extra_roots: Vec::new(),
        }
    }
}

impl ServerConfig {
    pub fn load(pkgvar: Option<&Path>, pkgetc: Option<&Path>, state_dir: &Path) -> Self {
        let mut candidates: Vec<PathBuf> = Vec::new();
        if let Some(p) = pkgvar {
            candidates.push(p.join("config").join("server.json"));
            candidates.push(p.join("server.json"));
        }
        if let Some(p) = pkgetc {
            candidates.push(p.join("server.json"));
        }
        if let Some(p) = state_dir.parent() {
            candidates.push(p.join("config").join("server.json"));
        }
        for c in candidates {
            if let Ok(text) = std::fs::read_to_string(&c) {
                match serde_json::from_str::<ServerConfig>(&text) {
                    Ok(cfg) => {
                        tracing::info!(target: "config", "loaded server config from {}", c.display());
                        return cfg.sanitized();
                    }
                    Err(e) => {
                        tracing::warn!(target: "config", "ignoring invalid server.json {}: {e}", c.display());
                    }
                }
            }
        }
        ServerConfig::default().sanitized()
    }

    fn sanitized(mut self) -> Self {
        if self.allow_roots.is_empty() {
            self.allow_roots = vec!["/".to_string()];
        }
        if self.max_full_read_bytes < 1024 * 1024 {
            self.max_full_read_bytes = 64 * 1024 * 1024;
        }
        if self.upload_max_bytes < 1024 * 1024 {
            self.upload_max_bytes = 200 * 1024 * 1024;
        }
        if self.search_max_file_bytes < 64 * 1024 {
            self.search_max_file_bytes = 8 * 1024 * 1024;
        }
        self
    }
}
