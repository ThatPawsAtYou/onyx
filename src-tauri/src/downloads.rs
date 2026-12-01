use crate::models::{DownloadsItem, DownloadsReport};
use crate::progress::{add_scanned_batch, is_scan_cancelled, set_scan_phase, ScanSessionGuard};
use crate::safety::{normalize_path_string, resolve_clean_path, user_home_dir};
use crate::whitelist::is_path_protected;
use std::fs;
use std::path::{Path, PathBuf};
use std::time::{Instant, SystemTime};

fn days_since(mtime: Option<SystemTime>) -> u64 {
    mtime
        .and_then(|t| SystemTime::now().duration_since(t).ok())
        .map(|d| d.as_secs() / 86_400)
        .unwrap_or(0)
}

fn categorize_download(ext: &str, name_lower: &str) -> (&'static str, &'static str) {
    if ["exe", "msi", "dmg", "pkg", "deb", "rpm", "appimage"].contains(&ext) {
        return ("installer", "Installer");
    }
    if ["zip", "tar", "gz", "tgz", "xz", "zst", "7z", "rar", "bz2"].contains(&ext) {
        return ("archive", "Archive");
    }
    if ["mp4", "mkv", "mov", "avi", "webm", "mp3", "wav", "flac", "m4a"].contains(&ext) {
        return ("media", "Media");
    }
    if ["iso", "img", "vhd", "vhdx", "qcow2", "vmdk"].contains(&ext) {
        return ("disk_image", "Disk Image");
    }
    if ["pdf", "epub", "mobi"].contains(&ext) {
        return ("document", "Document");
    }
    if name_lower.contains("setup") || name_lower.contains("installer") {
        return ("installer", "Installer");
    }
    ("other", "Other")
}

pub fn scan_downloads(age_threshold_days: Option<u64>) -> DownloadsReport {
    let _guard = ScanSessionGuard::start("downloads_scan");
    let started = Instant::now();
    let threshold = age_threshold_days.unwrap_or(30);

    let scan_root: PathBuf = user_home_dir()
        .map(|h| h.join("Downloads"))
        .filter(|p| p.exists())
        .or_else(|| {
            std::env::var("USERPROFILE")
                .map(|up| PathBuf::from(up).join("Downloads"))
                .ok()
                .filter(|p| p.exists())
        })
        .unwrap_or_else(|| PathBuf::from("/tmp"));

    set_scan_phase("downloads_scan", &scan_root.to_string_lossy());
    let scan_root_str = normalize_path_string(&scan_root);

    let mut items: Vec<DownloadsItem> = Vec::new();
    let mut total_bytes: u64 = 0;
    let mut stale_bytes: u64 = 0;
    let mut stale_count: usize = 0;

    let Ok(rd) = fs::read_dir(&scan_root) else {
        return DownloadsReport {
            items: vec![],
            total_count: 0,
            stale_count: 0,
            total_bytes: 0,
            stale_bytes: 0,
            scanned_root: scan_root_str,
            threshold_days: threshold,
            duration_ms: started.elapsed().as_millis(),
        };
    };

    let mut entries: Vec<_> = rd.flatten().collect();
    // Sort by modified time descending for stable output
    entries.sort_by_key(|e| {
        e.metadata()
            .ok()
            .and_then(|m| m.modified().ok())
            .unwrap_or(SystemTime::UNIX_EPOCH)
    });

    for entry in entries {
        if is_scan_cancelled() { break; }
        if items.len() >= 150 { break; }
        let p = resolve_clean_path(&entry.path());
        let meta = match fs::symlink_metadata(&p) {
            Ok(m) => m,
            Err(_) => continue,
        };
        if meta.is_dir() {
            // Skip directories for now (could recurse 1 level)
            continue;
        }
        if !meta.is_file() { continue; }
        let size = meta.len();
        if size == 0 { continue; }
        let modified = meta.modified().ok();
        let age_days = days_since(modified);
        let is_stale = age_days >= threshold;
        let name = p.file_name().map(|n| n.to_string_lossy().to_string()).unwrap_or_default();
        let ext = p.extension().map(|e| e.to_string_lossy().to_ascii_lowercase()).unwrap_or_else(|| "".to_string());
        let name_lower = name.to_ascii_lowercase();
        let (cat, cat_label) = categorize_download(&ext, &name_lower);
        let protected = is_path_protected(&p);
        let clean = normalize_path_string(&p);

        total_bytes = total_bytes.saturating_add(size);
        if is_stale {
            stale_bytes = stale_bytes.saturating_add(size);
            stale_count += 1;
        }

        // Only include stale or large files (>50MB) to keep list actionable
        if is_stale || size > 50 * 1024 * 1024 {
            items.push(DownloadsItem {
                id: format!("dl-{}", clean.replace(['/', '\\', ':'], "-")),
                name,
                path: clean,
                extension: if ext.is_empty() { "NO EXT".to_string() } else { format!(".{}", ext) },
                category: cat.to_string(),
                category_label: cat_label.to_string(),
                size_bytes: size,
                modified_days_ago: age_days,
                is_stale,
                is_protected: protected,
            });
        }
        add_scanned_batch(1, size, None);
    }

    items.sort_by(|a, b| b.size_bytes.cmp(&a.size_bytes));

    DownloadsReport {
        total_count: items.len(),
        stale_count,
        total_bytes,
        stale_bytes,
        items,
        scanned_root: scan_root_str,
        threshold_days: threshold,
        duration_ms: started.elapsed().as_millis(),
    }
}
