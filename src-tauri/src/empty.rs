use crate::models::{EmptyFolderItem, EmptyScanReport};
use crate::progress::{add_scanned_batch, is_scan_cancelled, set_scan_phase, ScanSessionGuard};
use crate::safety::{is_reparse_or_symlink, normalize_path_buf, normalize_path_string, resolve_clean_path, user_home_dir};
use crate::whitelist::is_path_protected;
use std::collections::{HashMap, HashSet};
use std::fs;
use std::path::{Path, PathBuf};
use std::time::{Instant, SystemTime};

fn days_since(mtime: Option<SystemTime>) -> u64 {
    mtime
        .and_then(|t| SystemTime::now().duration_since(t).ok())
        .map(|d| d.as_secs() / 86_400)
        .unwrap_or(0)
}

/// Scans for empty directories and zero-byte file clusters.
/// Uses iterative DFS with depth limiting and junction/symlink guards.
pub fn scan_empty_folders(root_path: Option<String>) -> EmptyScanReport {
    let _guard = ScanSessionGuard::start("empty_scan");
    let started = Instant::now();

    let scan_root = root_path
        .filter(|s| !s.trim().is_empty())
        .map(|s| resolve_clean_path(Path::new(&s)))
        .filter(|p| p.exists())
        .or_else(user_home_dir)
        .unwrap_or_else(|| PathBuf::from("/"));

    set_scan_phase("empty_scan", &scan_root.to_string_lossy());
    let scan_root_str = normalize_path_string(&scan_root);

    let mut empty_folders: Vec<EmptyFolderItem> = Vec::new();
    let mut zero_byte_files: Vec<EmptyFolderItem> = Vec::new();
    let mut visited_dirs: HashSet<PathBuf> = HashSet::new();
    let mut stack: Vec<(PathBuf, usize)> = vec![(scan_root.clone(), 0)];
    const MAX_DEPTH: usize = 8;
    const MAX_ENTRIES: usize = 15_000;

    let mut total_scanned = 0usize;

    while let Some((current, depth)) = stack.pop() {
        if is_scan_cancelled() {
            break;
        }
        if total_scanned > MAX_ENTRIES {
            break;
        }
        if depth > MAX_DEPTH {
            continue;
        }
        let norm = normalize_path_buf(&current);
        if !visited_dirs.insert(norm.clone()) {
            continue;
        }
        let dir_name = current
            .file_name()
            .map(|n| n.to_string_lossy().to_string())
            .unwrap_or_default();
        // Skip system-protected virtual directories
        if matches!(
            dir_name.as_str(),
            "proc" | "sys" | "dev" | "run" | ".git" | "node_modules" | "target" | ".venv" | "$Recycle.Bin" | "System Volume Information"
        ) {
            continue;
        }
        // Skip reparse points
        if let Ok(meta) = fs::symlink_metadata(&current) {
            if is_reparse_or_symlink(&meta) {
                continue;
            }
        }

        let read = match fs::read_dir(&current) {
            Ok(r) => r,
            Err(_) => continue,
        };
        let entries: Vec<_> = read.flatten().collect();
        total_scanned += 1;
        add_scanned_batch(entries.len() as u64, 0, Some(&normalize_path_string(&current)));

        if entries.is_empty() {
            // Pure empty folder
            let protected = is_path_protected(&current);
            let clean = normalize_path_string(&current);
            let parent = current
                .parent()
                .map(normalize_path_string)
                .unwrap_or_default();
            let mtime = fs::symlink_metadata(&current)
                .ok()
                .and_then(|m| m.modified().ok());
            empty_folders.push(EmptyFolderItem {
                id: format!("empty-{}", clean.replace(['/', '\\', ':'], "-")),
                path: clean,
                parent_dir: parent,
                depth: depth as u32,
                modified_days_ago: days_since(mtime),
                is_protected: protected,
                kind: "empty_dir".to_string(),
                size_bytes: 0,
            });
            continue;
        }

        let mut has_real_content = false;
        let mut zero_in_this_dir = Vec::new();

        for entry in &entries {
            let p = normalize_path_buf(&entry.path());
            let ft = match entry.file_type() {
                Ok(t) => t,
                Err(_) => continue,
            };
            if ft.is_dir() {
                // Will be explored recursively
                stack.push((p, depth + 1));
                has_real_content = true;
            } else if ft.is_file() {
                has_real_content = true;
                if let Ok(meta) = entry.metadata() {
                    if meta.len() == 0 {
                        let protected = is_path_protected(&p);
                        let clean = normalize_path_string(&p);
                        let parent = normalize_path_string(&current);
                        zero_in_this_dir.push(EmptyFolderItem {
                            id: format!("zero-{}", clean.replace(['/', '\\', ':'], "-")),
                            path: clean,
                            parent_dir: parent,
                            depth: depth as u32,
                            modified_days_ago: days_since(meta.modified().ok()),
                            is_protected: protected,
                            kind: "zero_byte".to_string(),
                            size_bytes: 0,
                        });
                    }
                }
            } else if ft.is_symlink() {
                // Symlinks themselves not candidates, but count as content
                has_real_content = true;
            }
        }

        if !has_real_content && !zero_in_this_dir.is_empty() {
            // Directory containing only zero-byte files — treat as empty-ish
            empty_folders.extend(zero_in_this_dir);
        } else {
            zero_byte_files.extend(zero_in_this_dir);
        }

        // Also detect "only empty subdirs" — post-processing after DFS would be complex,
        // so we do a quick secondary pass: if all children are directories that were
        // found empty, we mark parent as "hollow". For performance, only check shallow.
        if depth < 3 && !empty_folders.is_empty() && entries.len() <= 5 {
            // heuristic: if dir contains only dirs and all those dirs are known empty candidates,
            // we could mark it; but we avoid expensive recursion here for now.
        }
    }

    // Deduplicate by path
    let mut seen_paths = HashSet::new();
    empty_folders.retain(|i| seen_paths.insert(i.path.clone()));
    let mut seen_zero = HashSet::new();
    zero_byte_files.retain(|i| seen_zero.insert(i.path.clone()));

    // Sort by depth descending (deepest leaves first — safer to delete bottom-up)
    empty_folders.sort_by(|a, b| b.depth.cmp(&a.depth).then_with(|| a.path.cmp(&b.path)));
    zero_byte_files.sort_by(|a, b| a.modified_days_ago.cmp(&b.modified_days_ago).then_with(|| a.path.cmp(&b.path)));

    // Also group zero-byte files by parent for better UX
    let mut grouped: HashMap<String, Vec<EmptyFolderItem>> = HashMap::new();
    for z in &zero_byte_files {
        grouped.entry(z.parent_dir.clone()).or_default().push(z.clone());
    }

    // Cap results to avoid overwhelming UI
    if empty_folders.len() > 200 {
        empty_folders.truncate(200);
    }
    if zero_byte_files.len() > 200 {
        zero_byte_files.truncate(200);
    }

    let total_empty = empty_folders.len() + zero_byte_files.len();

    EmptyScanReport {
        empty_folders,
        zero_byte_files,
        total_empty,
        scanned_root: scan_root_str,
        duration_ms: started.elapsed().as_millis(),
    }
}

/// Quick helper for health probe: count empty dirs without full report
pub fn count_empty_quick(root: &Path, max_depth: usize, limit: usize) -> usize {
    let mut count = 0usize;
    let mut stack: Vec<(PathBuf, usize)> = vec![(root.to_path_buf(), 0)];
    let mut visited = HashSet::new();
    let mut iterations = 0usize;
    while let Some((cur, depth)) = stack.pop() {
        if iterations > limit { break; }
        iterations += 1;
        if depth > max_depth { continue; }
        if !visited.insert(normalize_path_buf(&cur)) { continue; }
        if let Ok(meta) = fs::symlink_metadata(&cur) {
            if is_reparse_or_symlink(&meta) { continue; }
        }
        let Ok(rd) = fs::read_dir(&cur) else { continue; };
        let ents: Vec<_> = rd.flatten().collect();
        if ents.is_empty() {
            count += 1;
            if count >= limit { break; }
        } else {
            for e in ents {
                if let Ok(ft) = e.file_type() {
                    if ft.is_dir() {
                        stack.push((normalize_path_buf(&e.path()), depth+1));
                    }
                }
            }
        }
    }
    count
}
