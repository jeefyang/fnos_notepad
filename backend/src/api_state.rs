use crate::app_state::AppState;
use crate::error::ApiError;
use crate::state;
use axum::body::Bytes;
use axum::extract::{Path as AxPath, State};
use axum::http::StatusCode;
use axum::response::{IntoResponse, Response};
use axum::Json;
use serde_json::{json, Value};
use std::fs;

// ---------- settings ----------
pub async fn get_settings(State(st): State<AppState>) -> Json<Value> {
    Json(state::get_settings_raw(&st.state_dir))
}

pub async fn put_settings(State(st): State<AppState>, body: Bytes) -> Result<Json<Value>, ApiError> {
    let size = state::put_settings_raw(&st.state_dir, &body)?;
    Ok(Json(json!({ "ok": true, "size": size })))
}

// ---------- session ----------
pub async fn get_session(State(st): State<AppState>) -> Json<Value> {
    Json(state::get_session_raw(&st.state_dir))
}

pub async fn put_session(State(st): State<AppState>, body: Bytes) -> Result<Json<Value>, ApiError> {
    let size = state::put_session_raw(&st.state_dir, &body)?;
    Ok(Json(json!({ "ok": true, "size": size })))
}

// ---------- drafts ----------
pub async fn drafts_list(State(st): State<AppState>) -> Json<Value> {
    Json(json!({ "drafts": state::draft_list(&st.state_dir) }))
}

pub async fn draft_put(State(st): State<AppState>, body: Bytes) -> Result<Json<Value>, ApiError> {
    let id = state::draft_put(&st.state_dir, &body)?;
    Ok(Json(json!({ "id": id, "ok": true })))
}

pub async fn draft_get(State(st): State<AppState>, AxPath(id): AxPath<String>) -> Result<Json<Value>, ApiError> {
    Ok(Json(state::draft_get(&st.state_dir, &id)?))
}

pub async fn draft_delete(State(st): State<AppState>, AxPath(id): AxPath<String>) -> Result<Json<Value>, ApiError> {
    state::draft_delete(&st.state_dir, &id)?;
    Ok(Json(json!({ "ok": true })))
}

// ---------- server config / diag info from state ----------
pub async fn state_info(State(st): State<AppState>) -> Json<Value> {
    let sd = &st.state_dir;
    let count_files = |p: &std::path::Path| -> usize {
        fs::read_dir(p).map(|rd| rd.flatten().filter(|e| e.path().is_file()).count()).unwrap_or(0)
    };
    let mut versions_count = 0usize;
    let mut versions_bytes = 0u64;
    if let Ok(rd) = fs::read_dir(state::versions_root(sd)) {
        for d in rd.flatten() {
            if let Ok(inner) = fs::read_dir(d.path()) {
                for f in inner.flatten() {
                    if let Ok(m) = f.metadata() {
                        versions_count += 1;
                        versions_bytes += m.len();
                    }
                }
            }
        }
    }
    Json(json!({
        "stateDir": sd.to_string_lossy(),
        "drafts": count_files(&state::drafts_dir(sd)),
        "trash": state::trash_list(sd).len(),
        "versionsCount": versions_count,
        "versionsBytes": versions_bytes,
    }))
}

// clear drafts / state data helper
pub async fn drafts_clear(State(st): State<AppState>) -> Result<Json<Value>, ApiError> {
    let dir = state::drafts_dir(&st.state_dir);
    let mut removed = 0usize;
    if let Ok(rd) = fs::read_dir(&dir) {
        for e in rd.flatten() {
            if fs::remove_file(e.path()).is_ok() {
                removed += 1;
            }
        }
    }
    Ok(Json(json!({ "ok": true, "removed": removed })))
}

#[allow(dead_code)]
pub fn _unused(_: StatusCode) -> Response {
    StatusCode::OK.into_response()
}
