use axum::body::Body;
use axum::extract::{DefaultBodyLimit, Path, Request, State};
use axum::http::{header, HeaderValue, StatusCode};
use axum::middleware::{self, Next};
use axum::response::{IntoResponse, Response};
use axum::routing::get;
use axum::Router;
use rust_embed::RustEmbed;
use std::time::Instant;

use crate::app_state::AppState;

#[derive(RustEmbed)]
#[folder = "../frontend/dist/"]
struct Assets;

pub fn has_frontend() -> bool {
    Assets::get("index.html").is_some()
}

fn inject_base(html: &str, base: &str) -> String {
    let base_prefix = if base.is_empty() { "/".to_string() } else { format!("{base}/") };
    let base_tag = format!("<base href=\"{base_prefix}\" />");
    let base_json = serde_json::to_string(base).unwrap_or_else(|_| "\"\"".into());
    let script = format!("<script>window.__BASE__={base_json};</script>");
    let html = match html.find("<base ") {
        Some(start) => match html[start..].find('>') {
            Some(rel_end) => {
                let end = start + rel_end + 1;
                format!("{}{}{}", &html[..start], base_tag, &html[end..])
            }
            None => html.to_string(),
        },
        None => match html.find("<head>") {
            Some(idx) => {
                let mut out = String::with_capacity(html.len() + base_tag.len() + 4);
                out.push_str(&html[..idx + 6]);
                out.push_str(&base_tag);
                out.push_str(&html[idx + 6..]);
                out
            }
            None => html.to_string(),
        },
    };
    if let Some(idx) = html.find("</head>") {
        let mut out = String::with_capacity(html.len() + script.len());
        out.push_str(&html[..idx]);
        out.push_str(&script);
        out.push_str(&html[idx..]);
        out
    } else {
        format!("{script}{html}")
    }
}

fn index_response(st: &AppState) -> Response {
    match Assets::get("index.html") {
        Some(file) => {
            let html = String::from_utf8_lossy(&file.data);
            let body = inject_base(&html, &st.base);
            let mut res = Response::new(Body::from(body));
            res.headers_mut().insert(
                header::CONTENT_TYPE,
                HeaderValue::from_static("text/html; charset=utf-8"),
            );
            res.headers_mut()
                .insert(header::CACHE_CONTROL, HeaderValue::from_static("no-cache"));
            res
        }
        None => (
            StatusCode::SERVICE_UNAVAILABLE,
            [(header::CONTENT_TYPE, "text/plain; charset=utf-8")],
            "frontend/dist 未构建：请先在 frontend/ 运行 npm run build",
        )
            .into_response(),
    }
}

pub async fn index(State(st): State<AppState>) -> Response {
    index_response(&st)
}

pub async fn asset(State(st): State<AppState>, Path(path): Path<String>) -> Response {
    let rel = path.trim_start_matches('/');
    if rel.is_empty() {
        return index_response(&st);
    }
    if rel.split('/').any(|seg| seg == ".." || seg == ".") || rel.contains('\\') {
        return StatusCode::BAD_REQUEST.into_response();
    }
    match Assets::get(rel) {
        Some(file) => {
            let mime = mime_guess::from_path(rel).first_or_octet_stream();
            let mut res = Response::new(Body::from(file.data.into_owned()));
            if let Ok(value) = HeaderValue::from_str(mime.as_ref()) {
                res.headers_mut().insert(header::CONTENT_TYPE, value);
            }
            let cache = if rel.starts_with("assets/") {
                "public, max-age=31536000, immutable"
            } else {
                "no-cache"
            };
            res.headers_mut()
                .insert(header::CACHE_CONTROL, HeaderValue::from_static(cache));
            res
        }
        None if rel.rsplit('/').next().unwrap_or(rel).contains('.') => {
            StatusCode::NOT_FOUND.into_response()
        }
        None => index_response(&st),
    }
}

fn routes(state: AppState) -> Router {
    Router::new()
        .nest("/api", crate::api::router().fallback(crate::api::fallback_api()))
        .route("/", get(index))
        .route("/{*path}", get(asset))
        // Allow large request bodies for file writes/drafts/uploads (64MB full read + overhead).
        .layer(DefaultBodyLimit::max(256 * 1024 * 1024))
        .with_state(state)
}

pub fn build_router(state: AppState) -> Router {
    let prefix = state.gateway_prefix.trim_end_matches('/').to_string();
    let mut router = routes(state.clone());
    if !prefix.is_empty() {
        router = router.nest(&prefix, routes(state.clone()));
    }
    router.layer(middleware::from_fn_with_state(state, log_request))
}

async fn log_request(State(st): State<AppState>, req: Request, next: Next) -> Response {
    let method = req.method().clone();
    let path = req.uri().path().to_string();
    let query = req.uri().query().map(|q| format!("?{q}")).unwrap_or_default();
    let start = Instant::now();
    let res = next.run(req).await;
    let ms = start.elapsed().as_secs_f64() * 1000.0;
    let status = res.status().as_u16();
    let is_api = path.starts_with("/api") || path.starts_with(&format!("{}/api", st.gateway_prefix));
    if is_api || status >= 400 || path == "/" || path == st.gateway_prefix || path.ends_with(".sock") {
        // Avoid logging huge query strings (file paths are long but okay; truncate at 300 chars)
        let q = if query.len() > 300 { format!("{}…", &query[..300]) } else { query };
        tracing::info!(target: "http", "{method} {path}{q} {status} {ms:.1}ms");
    }
    res
}
