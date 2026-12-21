use crate::error::ApiError;
use std::fs::{self, File};
use std::io::{BufWriter, Read, Write};
use std::path::{Path, PathBuf};
use std::sync::OnceLock;

const MAX_FILES: usize = 20000;
const MAX_TOTAL_BYTES: u64 = 4 * 1024 * 1024 * 1024;

fn crc_table() -> &'static [u32; 256] {
    static TABLE: OnceLock<[u32; 256]> = OnceLock::new();
    TABLE.get_or_init(|| {
        let mut t = [0u32; 256];
        for i in 0..256u32 {
            let mut c = i;
            for _ in 0..8 {
                c = if c & 1 != 0 { 0xEDB88320 ^ (c >> 1) } else { c >> 1 };
            }
            t[i as usize] = c;
        }
        t
    })
}

struct Crc32 {
    v: u32,
}

impl Crc32 {
    fn new() -> Self {
        Self { v: 0xFFFFFFFF }
    }
    fn update(&mut self, data: &[u8]) {
        let t = crc_table();
        let mut c = self.v;
        for &b in data {
            c = t[((c ^ b as u32) & 0xFF) as usize] ^ (c >> 8);
        }
        self.v = c;
    }
    fn finish(&self) -> u32 {
        self.v ^ 0xFFFFFFFF
    }
}

fn civil_from_days(z: i64) -> (i64, u32, u32) {
    let z = z + 719468;
    let era = if z >= 0 { z } else { z - 146096 } / 146097;
    let doe = (z - era * 146097) as u64;
    let yoe = (doe - doe / 1460 + doe / 36524 - doe / 146096) / 365;
    let y = yoe as i64 + era * 400;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let d = (doy - (153 * mp + 2) / 5 + 1) as u32;
    let m = if mp < 10 { mp + 3 } else { mp - 9 } as u32;
    (if m <= 2 { y + 1 } else { y }, m, d)
}

fn dos_datetime(ms: u64) -> (u16, u16) {
    let secs = (ms / 1000) as i64;
    let days = secs.div_euclid(86400);
    let rem = secs.rem_euclid(86400);
    let (y, mo, d) = civil_from_days(days);
    let year = y.clamp(1980, 2107) as u16;
    let date = ((year - 1980) << 9) | ((mo as u16) << 5) | (d as u16);
    let time = (((rem / 3600) as u16) << 11) | ((((rem % 3600) / 60) as u16) << 5) | (((rem % 60) as u16) / 2);
    (date, time)
}

fn collect_files(root: &Path, dir: &Path, rel: &str, out: &mut Vec<(String, PathBuf, u64, u64)>, total: &mut u64) -> Result<(), ApiError> {
    let mut entries: Vec<_> = fs::read_dir(dir)?.filter_map(|e| e.ok()).collect();
    entries.sort_by_key(|e| e.file_name());
    for e in entries {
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
            collect_files(root, &path, &child_rel, out, total)?;
        } else if ft.is_file() {
            if out.len() >= MAX_FILES {
                return Err(ApiError::new(
                    axum::http::StatusCode::PAYLOAD_TOO_LARGE,
                    "too_large",
                    format!("目录文件数量超过上限（{MAX_FILES} 个），请分目录下载"),
                ));
            }
            let meta = fs::metadata(&path)?;
            let size = meta.len();
            if size > u32::MAX as u64 {
                return Err(ApiError::new(
                    axum::http::StatusCode::PAYLOAD_TOO_LARGE,
                    "too_large",
                    format!("文件过大，无法打包为 zip：{name}"),
                ));
            }
            *total = total.saturating_add(size);
            if *total > MAX_TOTAL_BYTES {
                return Err(ApiError::new(
                    axum::http::StatusCode::PAYLOAD_TOO_LARGE,
                    "too_large",
                    "目录总大小超过 4GB，无法打包为 zip",
                ));
            }
            let mtime = meta
                .modified()
                .ok()
                .and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok())
                .map(|d| d.as_millis() as u64)
                .unwrap_or(0);
            out.push((child_rel, path, size, mtime));
        }
    }
    let _ = root;
    Ok(())
}

fn w16<W: Write>(w: &mut W, v: u16) -> std::io::Result<()> {
    w.write_all(&v.to_le_bytes())
}
fn w32<W: Write>(w: &mut W, v: u32) -> std::io::Result<()> {
    w.write_all(&v.to_le_bytes())
}

/// Build a STORE-method zip file for `root` into a temp file and return its path.
/// The archive contains a top-level folder named after the directory.
pub fn build_zip(root: &Path, folder_name: &str) -> Result<PathBuf, ApiError> {
    let mut files: Vec<(String, PathBuf, u64, u64)> = Vec::new();
    let mut total = 0u64;
    collect_files(root, root, "", &mut files, &mut total)?;

    let safe_top = if folder_name.trim().is_empty() { "folder" } else { folder_name.trim() };
    let tmp = std::env::temp_dir().join(format!(
        "fnpad-zip-{}-{}.zip",
        std::process::id(),
        crate::fsops::unique_suffix()
    ));
    let _ = fs::remove_file(&tmp);
    let result = (|| -> Result<(), ApiError> {
        let f = File::create(&tmp)?;
        let mut out = BufWriter::with_capacity(128 * 1024, f);
        let mut central: Vec<(String, u32, u32, u32, u16, u16, u32)> = Vec::with_capacity(files.len());
        let mut offset: u64 = 0;

        for (rel, path, size, mtime) in &files {
            let name = format!("{safe_top}/{rel}");
            let name_bytes = name.as_bytes();
            if name_bytes.len() > u16::MAX as usize {
                continue;
            }
            let (date, time) = dos_datetime(*mtime);
            let flags: u16 = 0x0800 | 0x0008; // UTF-8 name + data descriptor
            let local_offset = offset as u32;
            w32(&mut out, 0x04034b50)?;
            w16(&mut out, 20)?;
            w16(&mut out, flags)?;
            w16(&mut out, 0)?; // store
            w16(&mut out, time)?;
            w16(&mut out, date)?;
            w32(&mut out, 0)?;
            w32(&mut out, 0)?;
            w32(&mut out, 0)?;
            w16(&mut out, name_bytes.len() as u16)?;
            w16(&mut out, 0)?;
            out.write_all(name_bytes)?;
            offset += 30 + name_bytes.len() as u64;

            let mut crc = Crc32::new();
            let mut src = File::open(path)?;
            let mut buf = vec![0u8; 64 * 1024];
            let mut written: u64 = 0;
            loop {
                let n = src.read(&mut buf)?;
                if n == 0 {
                    break;
                }
                crc.update(&buf[..n]);
                out.write_all(&buf[..n])?;
                written += n as u64;
            }
            let crc_val = crc.finish();
            let written = if written > 0 || *size == 0 { written } else { *size };
            w32(&mut out, 0x08074b50)?;
            w32(&mut out, crc_val)?;
            w32(&mut out, written as u32)?;
            w32(&mut out, written as u32)?;
            offset += written + 16;
            if offset > u32::MAX as u64 {
                return Err(ApiError::new(
                    axum::http::StatusCode::PAYLOAD_TOO_LARGE,
                    "too_large",
                    "打包结果超过 4GB，无法生成 zip",
                ));
            }
            central.push((name, crc_val, written as u32, written as u32, time, date, local_offset));
        }

        let cd_offset = offset as u32;
        let mut cd_size: u64 = 0;
        for (name, crc, csize, usize_, time, date, local_offset) in &central {
            let name_bytes = name.as_bytes();
            w32(&mut out, 0x02014b50)?;
            w16(&mut out, 20)?;
            w16(&mut out, 20)?;
            w16(&mut out, 0x0808)?;
            w16(&mut out, 0)?;
            w16(&mut out, *time)?;
            w16(&mut out, *date)?;
            w32(&mut out, *crc)?;
            w32(&mut out, *csize)?;
            w32(&mut out, *usize_)?;
            w16(&mut out, name_bytes.len() as u16)?;
            w16(&mut out, 0)?;
            w16(&mut out, 0)?;
            w16(&mut out, 0)?;
            w16(&mut out, 0)?;
            w32(&mut out, 0)?;
            w32(&mut out, *local_offset)?;
            out.write_all(name_bytes)?;
            cd_size += 46 + name_bytes.len() as u64;
        }
        w32(&mut out, 0x06054b50)?;
        w16(&mut out, 0)?;
        w16(&mut out, 0)?;
        w16(&mut out, central.len() as u16)?;
        w16(&mut out, central.len() as u16)?;
        w32(&mut out, cd_size as u32)?;
        w32(&mut out, cd_offset)?;
        w16(&mut out, 0)?;
        out.flush()?;
        Ok(())
    })();
    if let Err(e) = result {
        let _ = fs::remove_file(&tmp);
        return Err(e);
    }
    Ok(tmp)
}
