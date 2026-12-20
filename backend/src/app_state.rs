use crate::config::ServerConfig;
use serde::{Deserialize, Serialize};
use std::sync::Arc;
use std::time::Instant;

#[derive(Clone)]
pub struct AppState {
    pub version: &'static str,
    pub base: String,
    pub gateway_prefix: String,
    pub listen: String,
    pub started: Instant,
    pub log_file: String,
    pub state_dir: std::path::PathBuf,
    pub config: Arc<ServerConfig>,
}

#[derive(Deserialize, Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct WriteBody {
    pub path: String,
    pub text: String,
    #[serde(default)]
    pub encoding: Option<String>,
    #[serde(default)]
    pub bom: Option<bool>,
    #[serde(default)]
    pub eol: Option<String>,
    #[serde(default)]
    pub expected_mtime_ms: Option<u64>,
    #[serde(default)]
    pub create_if_missing: Option<bool>,
    #[serde(default)]
    pub force: Option<bool>,
    #[serde(default)]
    pub history_keep: Option<usize>,
    #[serde(default)]
    pub history_max_bytes: Option<u64>,
}
