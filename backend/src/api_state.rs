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

// ---------- imported file icon packs ----------

fn iconpacks_dir(state: &std::path::Path) -> std::path::PathBuf {
    state.join("iconpacks")
}

fn sanitize_pack_id(raw: &str) -> Result<String, ApiError> {
    let id = raw.trim();
    if id.is_empty() || id.len() > 64 || !id.chars().all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_') {
        return Err(ApiError::bad_request("图标包 ID 无效"));
    }
    Ok(id.to_string())
}

pub async fn iconpacks_list(State(st): State<AppState>) -> Json<Value> {
    let dir = iconpacks_dir(&st.state_dir);
    let mut packs: Vec<Value> = Vec::new();
    if let Ok(rd) = fs::read_dir(&dir) {
        for e in rd.flatten() {
            let path = e.path();
            if path.extension().and_then(|s| s.to_str()) != Some("json") {
                continue;
            }
            let size = fs::metadata(&path).map(|m| m.len()).unwrap_or(0);
            if let Some(v) = state::read_json_file(&path) {
                let id = v.get("id").and_then(|x| x.as_str()).unwrap_or("").to_string();
                if id.is_empty() {
                    continue;
                }
                let name = v.get("name").and_then(|x| x.as_str()).unwrap_or("导入的图标主题").to_string();
                let created = v.get("createdAt").and_then(|x| x.as_u64()).unwrap_or(0);
                let mut ikeys = std::collections::HashSet::new();
                let mut previews: Vec<Value> = Vec::new();
                if let Some(pack) = v.get("pack") {
                    if let Some(icons) = pack.get("icons").and_then(|x| x.as_object()) {
                        for (k, def) in icons {
                            ikeys.insert(k.clone());
                            if previews.len() < 4 && def.is_array() {
                                previews.push(def.clone());
                            }
                        }
                    }
                    if let Some(icons) = pack.pointer("/light/icons").and_then(|x| x.as_object()) {
                        for k in icons.keys() { ikeys.insert(k.clone()); }
                    }
                }
                let count = ikeys.len();
                packs.push(json!({ "id": id, "name": name, "icons": count, "createdAt": created, "size": size, "previews": previews }));
            }
        }
    }
    packs.sort_by(|a, b| {
        let at = a.get("name").and_then(|x| x.as_str()).unwrap_or("");
        let bt = b.get("name").and_then(|x| x.as_str()).unwrap_or("");
        at.cmp(bt)
    });
    Json(json!({ "packs": packs }))
}

pub async fn iconpack_get(State(st): State<AppState>, AxPath(id): AxPath<String>) -> Result<Json<Value>, ApiError> {
    let id = sanitize_pack_id(&id)?;
    let path = iconpacks_dir(&st.state_dir).join(format!("{id}.json"));
    state::read_json_file(&path)
        .map(Json)
        .ok_or_else(|| ApiError::not_found("图标主题包不存在"))
}

pub async fn iconpack_put(State(st): State<AppState>, AxPath(id): AxPath<String>, body: Bytes) -> Result<Json<Value>, ApiError> {
    let id = sanitize_pack_id(&id)?;
    if body.len() > 24 * 1024 * 1024 {
        return Err(ApiError::new(StatusCode::PAYLOAD_TOO_LARGE, "too_large", "图标主题包过大（上限 24MB）"));
    }
    let mut v: Value = serde_json::from_slice(&body).map_err(|e| ApiError::bad_request(format!("图标包不是合法 JSON：{e}")))?;
    if !v.is_object() || v.get("pack").and_then(|x| x.as_object()).is_none() {
        return Err(ApiError::bad_request("图标包缺少 pack 数据"));
    }
    let obj = v.as_object_mut().unwrap();
    obj.insert("id".into(), Value::String(id.clone()));
    if obj.get("name").and_then(|x| x.as_str()).map(|s| s.trim().is_empty()).unwrap_or(true) {
        obj.insert("name".into(), Value::String("导入的图标主题".into()));
    }
    obj.entry("createdAt").or_insert_with(|| json!(crate::fsops::now_ms()));
    let out = serde_json::to_vec(&v).map_err(|e| ApiError::internal(e.to_string()))?;
    let path = iconpacks_dir(&st.state_dir).join(format!("{id}.json"));
    state::write_file_atomic(&path, &out)?;
    Ok(Json(json!({ "ok": true, "id": id, "size": out.len() })))
}

pub async fn iconpack_delete(State(st): State<AppState>, AxPath(id): AxPath<String>) -> Result<Json<Value>, ApiError> {
    let id = sanitize_pack_id(&id)?;
    let path = iconpacks_dir(&st.state_dir).join(format!("{id}.json"));
    if path.exists() {
        fs::remove_file(&path)?;
    }
    Ok(Json(json!({ "ok": true })))
}

#[allow(dead_code)]
pub fn _unused(_: StatusCode) -> Response {
    StatusCode::OK.into_response()
}
