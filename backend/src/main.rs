mod api;
mod api_file;
mod api_fs;
mod api_state;
mod app_state;
mod archive;
mod compare;
mod config;
mod error;
mod fsops;
mod giant;
mod logging;
mod paths;
mod search;
mod state;
mod textcodec;
mod todos;
mod web;

use app_state::AppState;
use std::path::PathBuf;
use std::sync::Arc;
use std::time::{Duration, Instant};

use tokio::net::{TcpListener, UnixListener};

fn clean_prefix(raw: &str) -> String {
    let trimmed = raw.trim().trim_end_matches('/');
    if trimmed.is_empty() || trimmed == "/" {
        return String::new();
    }
    if trimmed.starts_with('/') {
        trimmed.to_string()
    } else {
        format!("/{trimmed}")
    }
}

fn main() {
    let pkgvar = std::env::var("TRIM_PKGVAR").ok().filter(|v| !v.is_empty());
    let pkgetc = std::env::var("TRIM_PKGETC").ok().filter(|v| !v.is_empty());
    let appdest = std::env::var("TRIM_APPDEST").ok().filter(|v| !v.is_empty());

    let log_path = std::env::var("FNPAD_LOG_FILE")
        .ok()
        .filter(|v| !v.is_empty())
        .map(PathBuf::from)
        .or_else(|| pkgvar.as_ref().map(|d| PathBuf::from(d).join("app.log")));

    let writer = match log_path.clone() {
        Some(path) => match logging::RotatingWriter::new(path.clone(), false) {
            Ok(w) => w,
            Err(e) => {
                eprintln!("fnpad: cannot open log file {}: {e}", path.display());
                logging::RotatingWriter::new(std::env::temp_dir().join("fnpad-backend.log"), true)
                    .expect("fallback log file")
            }
        },
        None => logging::RotatingWriter::new(std::env::temp_dir().join("fnpad-backend.log"), true)
            .expect("fallback log file"),
    };
    let make_writer = writer.clone();
    tracing_subscriber::fmt()
        .with_env_filter(
            tracing_subscriber::EnvFilter::try_from_env("FNPAD_LOG")
                .unwrap_or_else(|_| tracing_subscriber::EnvFilter::new("info")),
        )
        .with_ansi(false)
        .with_target(true)
        .with_writer(move || make_writer.clone())
        .init();

    let gateway_prefix = clean_prefix(
        &std::env::var("GATEWAY_PREFIX")
            .ok()
            .filter(|v| !v.is_empty())
            .unwrap_or_else(|| "/app/fnpad".to_string()),
    );
    let tcp_addr = std::env::var("FNPAD_ADDR").ok().filter(|v| !v.is_empty());
    let socket_path = std::env::var("SOCKET_PATH")
        .ok()
        .filter(|v| !v.is_empty())
        .or_else(|| appdest.as_ref().map(|d| format!("{d}/app.sock")));

    let base = if tcp_addr.is_some() || gateway_prefix.is_empty() {
        String::new()
    } else {
        gateway_prefix.clone()
    };

    let state_dir = state::state_dir();
    let _ = std::fs::create_dir_all(&state_dir);
    let cfg = config::ServerConfig::load(pkgvar.as_ref().map(PathBuf::from).as_deref(), pkgetc.as_ref().map(PathBuf::from).as_deref(), &state_dir);
    tracing::info!(target: "config", "stateDir={} maxFullReadBytes={} allowRoots={:?}", state_dir.display(), cfg.max_full_read_bytes, cfg.allow_roots);

    // startup cleanup (trash expiry, versions quota)
    let sd = state_dir.clone();
    std::thread::spawn(move || {
        state::cleanup_once(&sd);
    });

    let rt = tokio::runtime::Builder::new_current_thread()
        .enable_all()
        .build()
        .expect("tokio runtime");

    rt.block_on(async move {
        let mut cleanup_socket: Option<PathBuf> = None;
        let listen = if let Some(addr) = tcp_addr.clone() {
            match TcpListener::bind(&addr).await {
                Ok(listener) => {
                    tracing::info!(target: "server", "肥牛文本 backend {} listening on tcp://{addr}", env!("CARGO_PKG_VERSION"));
                    let state = AppState {
                        version: env!("CARGO_PKG_VERSION"),
                        base: base.clone(),
                        gateway_prefix: gateway_prefix.clone(),
                        listen: format!("tcp://{addr}"),
                        started: Instant::now(),
                        log_file: log_path.as_ref().map(|p| p.display().to_string()).unwrap_or_default(),
                        state_dir: state_dir.clone(),
                        config: Arc::new(cfg.clone()),
                    };
                    let sd2 = state_dir.clone();
                    let app = web::build_router(state);
                    tokio::spawn(async move {
                        if let Err(e) = axum::serve(listener, app).await {
                            tracing::error!(target: "server", "tcp serve error: {e}");
                        }
                    });
                    // daily cleanup task
                    tokio::spawn(async move {
                        let mut tick = tokio::time::interval(Duration::from_secs(24 * 3600));
                        tick.tick().await;
                        loop {
                            tick.tick().await;
                            let sd3 = sd2.clone();
                            let _ = tokio::task::spawn_blocking(move || state::cleanup_once(&sd3)).await;
                        }
                    });
                    Some(format!("tcp://{addr}"))
                }
                Err(e) => {
                    tracing::error!(target: "server", "bind tcp {addr} failed: {e}");
                    None
                }
            }
        } else {
            let path = socket_path
                .clone()
                .unwrap_or_else(|| "/tmp/fnpad-app.sock".to_string());
            let path = PathBuf::from(&path);
            if let Some(parent) = path.parent() {
                let _ = std::fs::create_dir_all(parent);
            }
            if path.exists() {
                let _ = std::fs::remove_file(&path);
            }
            match UnixListener::bind(&path) {
                Ok(listener) => {
                    #[cfg(unix)]
                    {
                        use std::os::unix::fs::PermissionsExt;
                        let _ = std::fs::set_permissions(&path, std::fs::Permissions::from_mode(0o666));
                    }
                    cleanup_socket = Some(path.clone());
                    tracing::info!(target: "server", "肥牛文本 backend {} listening on unix://{} (gatewayPrefix={})", env!("CARGO_PKG_VERSION"), path.display(), if gateway_prefix.is_empty() { "/" } else { &gateway_prefix });
                    let state = AppState {
                        version: env!("CARGO_PKG_VERSION"),
                        base: base.clone(),
                        gateway_prefix: gateway_prefix.clone(),
                        listen: format!("unix://{}", path.display()),
                        started: Instant::now(),
                        log_file: log_path.as_ref().map(|p| p.display().to_string()).unwrap_or_default(),
                        state_dir: state_dir.clone(),
                        config: Arc::new(cfg.clone()),
                    };
                    let sd2 = state_dir.clone();
                    let app = web::build_router(state);
                    tokio::spawn(async move {
                        if let Err(e) = axum::serve(listener, app).await {
                            tracing::error!(target: "server", "unix serve error: {e}");
                        }
                    });
                    tokio::spawn(async move {
                        let mut tick = tokio::time::interval(Duration::from_secs(24 * 3600));
                        tick.tick().await;
                        loop {
                            tick.tick().await;
                            let sd3 = sd2.clone();
                            let _ = tokio::task::spawn_blocking(move || state::cleanup_once(&sd3)).await;
                        }
                    });
                    Some(format!("unix://{}", path.display()))
                }
                Err(e) => {
                    tracing::error!(target: "server", "bind unix {} failed: {e}", path.display());
                    None
                }
            }
        };

        if listen.is_none() {
            std::process::exit(1);
        }

        shutdown_signal().await;
        tracing::info!(target: "server", "shutdown signal received");
        if let Some(path) = cleanup_socket {
            let _ = std::fs::remove_file(&path);
        }
    });
}

async fn shutdown_signal() {
    #[cfg(unix)]
    {
        use tokio::signal::unix::{signal, SignalKind};
        let mut term = signal(SignalKind::terminate()).expect("SIGTERM handler");
        let mut int = signal(SignalKind::interrupt()).expect("SIGINT handler");
        tokio::select! {
            _ = term.recv() => {}
            _ = int.recv() => {}
        }
    }
    #[cfg(not(unix))]
    {
        let _ = tokio::signal::ctrl_c().await;
    }
}
