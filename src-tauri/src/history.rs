use crate::models::CleanupHistoryEntry;
use crate::safety::onyx_app_data_dir;
use std::fs;
use std::path::PathBuf;
use std::sync::{Mutex, OnceLock};
use std::time::{SystemTime, UNIX_EPOCH};

static HISTORY_CACHE: OnceLock<Mutex<Vec<CleanupHistoryEntry>>> = OnceLock::new();

fn history_file_path() -> PathBuf {
    if let Some(dir) = onyx_app_data_dir() {
        let _ = fs::create_dir_all(&dir);
        return dir.join("cleanup_history.json");
    }
    std::env::temp_dir().join("onyx_cleanup_history.json")
}

fn load_history_from_disk() -> Vec<CleanupHistoryEntry> {
    let path = history_file_path();
    let Ok(raw) = fs::read_to_string(path) else {
        return Vec::new();
    };
    serde_json::from_str(&raw).unwrap_or_default()
}

fn history_lock() -> &'static Mutex<Vec<CleanupHistoryEntry>> {
    HISTORY_CACHE.get_or_init(|| Mutex::new(load_history_from_disk()))
}

pub fn load_history() -> Vec<CleanupHistoryEntry> {
    history_lock()
        .lock()
        .map(|g| g.clone())
        .unwrap_or_default()
}

pub fn record_cleanup_event(
    category: &str,
    freed_bytes: u64,
    deleted_count: usize,
    sample_paths: Vec<String>,
) {
    if deleted_count == 0 && freed_bytes == 0 {
        return;
    }
    let Ok(mut entries) = history_lock().lock() else {
        return;
    };
    let now_unix = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0);

    let next_id_idx = entries.len();
    entries.insert(
        0,
        CleanupHistoryEntry {
            id: format!("hist-{}-{}", now_unix, next_id_idx),
            timestamp_unix: now_unix,
            category: category.to_string(),
            freed_bytes,
            deleted_count,
            sample_paths: sample_paths.into_iter().take(4).collect(),
        },
    );

    if entries.len() > 100 {
        entries.truncate(100);
    }

    if let Ok(serialized) = serde_json::to_string_pretty(&*entries) {
        let _ = fs::write(history_file_path(), serialized);
    }
}

pub fn clear_history() -> Result<(), String> {
    if let Ok(mut entries) = history_lock().lock() {
        entries.clear();
    }
    let path = history_file_path();
    if path.exists() {
        fs::remove_file(path).map_err(|e| e.to_string())?;
    }
    Ok(())
}
