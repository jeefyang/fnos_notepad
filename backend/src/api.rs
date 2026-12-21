use crate::app_state::AppState;
use axum::extract::State;
use axum::http::StatusCode;
use axum::response::{IntoResponse, Response};
use axum::routing::{get, post, put};
use axum::{Json, Router};
use serde_json::{json, Value};

pub fn router() -> Router<AppState> {
    Router::new()
        .route("/health", get(health))
        .route("/sysinfo", get(sysinfo))
        .route("/diag", get(diag))
        // files
        .route("/file/read", get(crate::api_file::read_file))
        .route("/file/read-range", get(crate::giant::read_range))
        .route("/file/search-range", get(crate::giant::search_range))
        .route("/file/tail", get(crate::api_file::tail_file))
        .route("/file/raw", get(crate::api_file::raw_file))
        .route("/file/write", put(crate::api_file::write_file))
        // fs
        .route("/fs/roots", get(crate::api_fs::roots))
        .route("/fs/list", get(crate::api_fs::list))
        .route("/fs/stat", get(crate::api_fs::stat))
        .route("/fs/stat-batch", post(crate::api_fs::stat_batch))
        .route("/fs/find", get(crate::api_fs::find))
        .route("/fs/mkdir", post(crate::api_fs::mkdir))
        .route("/fs/create", post(crate::api_fs::create_file))
        .route("/fs/rename", post(crate::api_fs::rename))
        .route("/fs/delete", post(crate::api_fs::delete))
        .route("/fs/move", post(crate::api_fs::move_item))
        .route("/fs/copy", post(crate::api_fs::copy_item))
        .route("/fs/upload", post(crate::api_fs::upload))
        .route("/fs/download", get(crate::api_fs::download))
        .route("/fs/compare", get(crate::compare::compare_dirs))
        .route("/todos", get(crate::todos::scan))
        .route("/fs/watch", get(crate::api_fs::watch))
        // trash
        .route("/trash", get(crate::api_fs::trash_list))
        .route("/trash/restore", post(crate::api_fs::trash_restore))
        .route("/trash/delete", post(crate::api_fs::trash_delete))
        .route("/trash/empty", post(crate::api_fs::trash_empty))
        // versions
        .route("/versions", get(crate::api_fs::versions_list))
        .route("/versions/get", get(crate::api_fs::version_get))
        .route("/versions/restore", post(crate::api_fs::version_restore))
        .route("/versions/snapshot", post(crate::api_fs::version_create))
        // search
        .route("/search", get(crate::search::search))
        .route("/search/replace", post(crate::search::replace))
        // state
        .route("/settings", get(crate::api_state::get_settings).put(crate::api_state::put_settings))
        .route("/session", get(crate::api_state::get_session).put(crate::api_state::put_session))
        .route("/drafts", get(crate::api_state::drafts_list).post(crate::api_state::draft_put).delete(crate::api_state::drafts_clear))
        .route("/drafts/{id}", get(crate::api_state::draft_get).delete(crate::api_state::draft_delete))
        .route("/state/info", get(crate::api_state::state_info))
        .route("/iconpacks", get(crate::api_state::iconpacks_list))
        .route(
            "/iconpacks/{id}",
            get(crate::api_state::iconpack_get).post(crate::api_state::iconpack_put).delete(crate::api_state::iconpack_delete),
        )
}

pub fn fallback_api() -> impl Fn() -> std::future::Ready<Response> + Clone + Send + 'static {
    move || {
        std::future::ready(
            (
                StatusCode::NOT_FOUND,
                Json(json!({"error": {"code": "not_found", "message": "接口不存在"}})),
            )
                .into_response(),
        )
    }
}

#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase")]
struct Health {
    ok: bool,
    name: &'static str,
    version: &'static str,
    pid: u32,
    rss_bytes: u64,
    rss_mb: f64,
    uptime_ms: u64,
    base: String,
    gateway_prefix: String,
    listen: String,
}

fn rss_bytes() -> u64 {
    #[cfg(target_os = "linux")]
    {
        if let Ok(s) = std::fs::read_to_string("/proc/self/statm") {
            if let Some(pages) = s.split_whitespace().nth(1).and_then(|v| v.parse::<u64>().ok()) {
                return pages * 4096;
            }
        }
        0
    }
    #[cfg(not(target_os = "linux"))]
    {
        0
    }
}

pub async fn health(State(st): State<AppState>) -> Json<Health> {
    let rss = rss_bytes();
    Json(Health {
        ok: true,
        name: "肥牛文本",
        version: st.version,
        pid: std::process::id(),
        rss_bytes: rss,
        rss_mb: (rss as f64 / 1048576.0 * 100.0).round() / 100.0,
        uptime_ms: st.started.elapsed().as_millis() as u64,
        base: st.base.clone(),
        gateway_prefix: st.gateway_prefix.clone(),
        listen: st.listen.clone(),
    })
}

#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase")]
struct Thresholds {
    large_bytes: u64,
    huge_bytes: u64,
}

pub async fn sysinfo(State(st): State<AppState>) -> Json<Value> {
    let cfg = &st.config;
    let accessible = split_paths(std::env::var("TRIM_DATA_ACCESSIBLE_PATHS").ok());
    let shared = split_paths(std::env::var("TRIM_DATA_SHARE_PATHS").ok());
    let run_user = std::env::var("TRIM_RUN_USERNAME")
        .or_else(|_| std::env::var("USER"))
        .unwrap_or_else(|_| "unknown".into());
    let (list, default_root) = crate::fsops::list_roots(cfg);
    let roots: Vec<Value> = list.iter().map(|(n, p)| json!({"name": n, "path": p})).collect();
    let (access_mode, access_roots) = if accessible.is_empty() {
        ("root", vec!["/".to_string()])
    } else {
        ("authorized", accessible.clone())
    };
    Json(json!({
        "name": "肥牛文本",
        "app": "fnpad",
        "version": st.version,
        "platform": std::env::consts::OS,
        "arch": std::env::consts::ARCH,
        "pid": std::process::id(),
        "base": st.base,
        "gatewayPrefix": st.gateway_prefix,
        "listen": st.listen,
        "accessMode": access_mode,
        "roots": access_roots,
        "volumes": roots,
        "defaultRoot": default_root,
        "accessiblePaths": accessible,
        "dataSharePaths": shared,
        "allowRoots": cfg.allow_roots,
        "maxFullReadBytes": cfg.max_full_read_bytes,
        "uploadMaxBytes": cfg.upload_max_bytes,
        "searchMaxFileBytes": cfg.search_max_file_bytes,
        "defaultThresholds": Thresholds { large_bytes: 2 * 1024 * 1024, huge_bytes: 16 * 1024 * 1024 },
        "logFile": st.log_file,
        "runUser": run_user,
        "stateDir": st.state_dir.to_string_lossy(),
    }))
}

pub async fn diag(State(st): State<AppState>) -> Json<Value> {
    let env = |k: &str| std::env::var(k).ok().filter(|v| !v.is_empty());
    Json(json!({
        "version": st.version,
        "base": st.base,
        "gatewayPrefix": st.gateway_prefix,
        "listen": st.listen,
        "logFile": st.log_file,
        "stateDir": st.state_dir.to_string_lossy(),
        "embedsFrontend": crate::web::has_frontend(),
        "trimAppname": env("TRIM_APPNAME"),
        "trimAppver": env("TRIM_APPVER"),
        "trimAppdest": env("TRIM_APPDEST"),
        "trimPkgvar": env("TRIM_PKGVAR"),
        "trimSysVersion": env("TRIM_SYS_VERSION"),
    }))
}

fn split_paths(value: Option<String>) -> Vec<String> {
    value
        .unwrap_or_default()
        .split(':')
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(str::to_string)
        .collect()
}

#[allow(dead_code)]
fn _keep(_: Thresholds) {}
