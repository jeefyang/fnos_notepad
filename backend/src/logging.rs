use std::fs::{self, File, OpenOptions};
use std::io::{self, Write};
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};

const MAX_BYTES: u64 = 5 * 1024 * 1024;
const KEEP: usize = 5;

struct Inner {
    file: File,
    size: u64,
}

#[derive(Clone)]
pub struct RotatingWriter {
    inner: Arc<Mutex<Inner>>,
    path: PathBuf,
    echo_stderr: bool,
}

impl RotatingWriter {
    pub fn new(path: PathBuf, echo_stderr: bool) -> io::Result<Self> {
        if let Some(parent) = path.parent() {
            fs::create_dir_all(parent)?;
        }
        let file = OpenOptions::new().create(true).append(true).open(&path)?;
        let size = file.metadata()?.len();
        Ok(Self {
            inner: Arc::new(Mutex::new(Inner { file, size })),
            path,
            echo_stderr,
        })
    }

    fn rotate(&self) -> io::Result<()> {
        let oldest = rotated_path(&self.path, KEEP);
        if oldest.exists() {
            fs::remove_file(&oldest)?;
        }
        for i in (1..KEEP).rev() {
            let from = rotated_path(&self.path, i);
            if from.exists() {
                fs::rename(&from, rotated_path(&self.path, i + 1))?;
            }
        }
        fs::rename(&self.path, rotated_path(&self.path, 1))?;
        Ok(())
    }
}

fn rotated_path(path: &Path, index: usize) -> PathBuf {
    let mut name = path.file_name().unwrap_or_default().to_os_string();
    name.push(format!(".{index}"));
    path.with_file_name(name)
}

impl Write for RotatingWriter {
    fn write(&mut self, buf: &[u8]) -> io::Result<usize> {
        if self.echo_stderr {
            let _ = io::stderr().write_all(buf);
        }
        let mut inner = self.inner.lock().unwrap_or_else(|e| e.into_inner());
        if inner.size > 0 && inner.size + buf.len() as u64 > MAX_BYTES {
            if let Err(e) = self.rotate() {
                let _ = writeln!(io::stderr(), "fnpad: log rotation failed: {e}");
            }
            match OpenOptions::new().create(true).append(true).open(&self.path) {
                Ok(file) => {
                    inner.file = file;
                    inner.size = 0;
                }
                Err(_) => {}
            }
        }
        let n = inner.file.write(buf)?;
        inner.size += n as u64;
        Ok(n)
    }

    fn flush(&mut self) -> io::Result<()> {
        let mut inner = self.inner.lock().unwrap_or_else(|e| e.into_inner());
        inner.file.flush()
    }
}
