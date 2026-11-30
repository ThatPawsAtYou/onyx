use crate::models::{HygieneItem, HygieneReport, StartupItem, StartupReport};
use crate::progress::{add_scanned_batch, is_scan_cancelled, set_scan_phase, ScanSessionGuard};
use crate::safety::{
    is_reparse_or_symlink, normalize_path_buf, normalize_path_string, onyx_app_data_dir,
    resolve_clean_path, user_home_dir,
};
use crate::scanner::days_since_modified;
use crate::whitelist::is_path_protected;
use jwalk::WalkDirGeneric;
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};
use std::time::Instant;

/// Extracts the primary executable path from a raw command line string (quoted or unquoted).
pub fn extract_executable_path(command: &str) -> Option<String> {
    let trimmed = command.trim();
    if trimmed.is_empty() {
        return None;
    }

    let raw_bin = if let Some(rest) = trimmed.strip_prefix('"') {
        rest.split('"').next().unwrap_or(rest)
    } else if let Some(idx) = trimmed.to_ascii_lowercase().find(".exe") {
        &trimmed[..idx + 4]
    } else {
        trimmed.split_whitespace().next().unwrap_or(trimmed)
    };

    let candidate = PathBuf::from(raw_bin);
    if candidate.exists() {
        return Some(normalize_path_string(&candidate));
    }
    #[cfg(not(windows))]
    if !raw_bin.starts_with('/') {
        for dir in ["/usr/bin", "/usr/local/bin", "/snap/bin"] {
            let p = Path::new(dir).join(raw_bin);
            if p.exists() {
                return Some(normalize_path_string(&p));
            }
        }
    }
    None
}

fn estimate_boot_impact(name: &str, command: &str, exe_path: Option<&str>) -> String {
    let lower = format!("{} {}", name.to_lowercase(), command.to_lowercase());
    if lower.contains("steam")
        || lower.contains("epicgames")
        || lower.contains("discord")
        || lower.contains("teams")
        || lower.contains("docker")
        || lower.contains("adobe")
        || lower.contains("creative cloud")
        || lower.contains("onedrive")
        || lower.contains("electron")
        || lower.contains("chrome")
        || lower.contains("msedge")
    {
        return "high".to_string();
    }

    if let Some(ep) = exe_path {
        if let Ok(meta) = fs::metadata(ep) {
            if meta.len() > 25 * 1024 * 1024 {
                return "high".to_string();
            }
            if meta.len() > 5 * 1024 * 1024 {
                return "medium".to_string();
            }
        }
    }

    if lower.contains("update")
        || lower.contains("helper")
        || lower.contains("tray")
        || lower.contains("agent")
        || lower.contains("sync")
    {
        return "medium".to_string();
    }

    "low".to_string()
}

#[cfg(windows)]
fn disabled_startup_backup_dir() -> PathBuf {
    let base = onyx_app_data_dir().unwrap_or_else(std::env::temp_dir);
    let d = base.join("DisabledStartup");
    let _ = fs::create_dir_all(&d);
    d
}

#[cfg(windows)]
mod win_startup {
    use super::*;
    use std::os::windows::ffi::OsStrExt;
    use std::ptr::{null, null_mut};
    use windows_sys::Win32::System::Registry::{
        RegCloseKey, RegCreateKeyExW, RegEnumValueW, RegOpenKeyExW, RegQueryValueExW,
        RegSetValueExW, HKEY, HKEY_CURRENT_USER, HKEY_LOCAL_MACHINE, KEY_READ, KEY_WOW64_64KEY,
        KEY_WRITE, REG_OPTION_NON_VOLATILE, REG_SZ,
    };

    const REG_EXPAND_SZ_TYPE: u32 = 2;
    const REG_BINARY_TYPE: u32 = 3;
    const RUN_SUBKEY: &str = r"Software\Microsoft\Windows\CurrentVersion\Run";
    const APPROVED_RUN_SUBKEY: &str =
        r"Software\Microsoft\Windows\CurrentVersion\Explorer\StartupApproved\Run";

    fn to_wide(s: &str) -> Vec<u16> {
        std::ffi::OsStr::new(s)
            .encode_wide()
            .chain(std::iter::once(0))
            .collect()
    }

    unsafe fn is_approved_enabled(hive: HKEY, value_name: &str) -> bool {
        let wide_sub = to_wide(APPROVED_RUN_SUBKEY);
        let mut h_app: HKEY = null_mut();
        if RegOpenKeyExW(hive, wide_sub.as_ptr(), 0, KEY_READ, &mut h_app) != 0 {
            return true;
        }
        let wide_val = to_wide(value_name);
        let mut val_type: u32 = 0;
        let mut buf = [0u8; 32];
        let mut byte_len: u32 = buf.len() as u32;
        let rc = RegQueryValueExW(
            h_app,
            wide_val.as_ptr(),
            null(),
            &mut val_type,
            buf.as_mut_ptr(),
            &mut byte_len,
        );
        let _ = RegCloseKey(h_app);
        if rc == 0 && byte_len >= 1 {
            // Windows Task Manager convention: odd first byte (0x01, 0x03) = disabled; even (0x02, 0x06) = enabled
            (buf[0] & 1) == 0
        } else {
            true
        }
    }

    pub fn collect_windows_startup() -> Vec<StartupItem> {
        let mut items = Vec::new();
        let hives: [(HKEY, u32, &str, &str, bool); 2] = [
            (HKEY_CURRENT_USER, KEY_READ, "HKCU Run", "user", true),
            (
                HKEY_LOCAL_MACHINE,
                KEY_READ | KEY_WOW64_64KEY,
                "HKLM Run",
                "system",
                false,
            ),
        ];

        for (hive, sam, source_label, scope, can_toggle) in hives {
            unsafe {
                let wide_sub = to_wide(RUN_SUBKEY);
                let mut h_run: HKEY = null_mut();
                if RegOpenKeyExW(hive, wide_sub.as_ptr(), 0, sam, &mut h_run) != 0 {
                    continue;
                }

                let mut index: u32 = 0;
                loop {
                    let mut name_buf = [0u16; 512];
                    let mut name_len: u32 = name_buf.len() as u32;
                    let mut val_type: u32 = 0;
                    let mut data_buf = vec![0u8; 2048];
                    let mut data_len: u32 = data_buf.len() as u32;

                    let rc = RegEnumValueW(
                        h_run,
                        index,
                        name_buf.as_mut_ptr(),
                        &mut name_len,
                        null(),
                        &mut val_type,
                        data_buf.as_mut_ptr(),
                        &mut data_len,
                    );
                    if rc != 0 {
                        break;
                    }
                    index += 1;

                    if val_type != REG_SZ && val_type != REG_EXPAND_SZ_TYPE {
                        continue;
                    }

                    let val_name =
                        String::from_utf16_lossy(&name_buf[..name_len as usize]).trim().to_string();
                    if val_name.is_empty() {
                        continue;
                    }

                    let u16_slice = std::slice::from_raw_parts(
                        data_buf.as_ptr() as *const u16,
                        (data_len as usize) / 2,
                    );
                    let end = u16_slice
                        .iter()
                        .position(|&c| c == 0)
                        .unwrap_or(u16_slice.len());
                    let cmd_str = String::from_utf16_lossy(&u16_slice[..end]).trim().to_string();
                    if cmd_str.is_empty() {
                        continue;
                    }

                    let enabled = is_approved_enabled(hive, &val_name);
                    let exe_path = extract_executable_path(&cmd_str);
                    let impact = estimate_boot_impact(&val_name, &cmd_str, exe_path.as_deref());
                    let prefix = if can_toggle { "hkcu" } else { "hklm" };

                    items.push(StartupItem {
                        id: format!("{}:{}", prefix, val_name),
                        name: val_name,
                        command: cmd_str,
                        executable_path: exe_path,
                        source: source_label.to_string(),
                        scope: scope.to_string(),
                        enabled,
                        can_toggle,
                        impact,
                    });
                }

                let _ = RegCloseKey(h_run);
            }
        }

        // User Startup Folder (%APPDATA%\Microsoft\Windows\Start Menu\Programs\Startup)
        if let Some(appdata) = std::env::var_os("APPDATA") {
            let startup_dir = PathBuf::from(appdata)
                .join("Microsoft")
                .join("Windows")
                .join("Start Menu")
                .join("Programs")
                .join("Startup");
            collect_folder_shortcuts(&startup_dir, true, &mut items);
        }
        collect_folder_shortcuts(&disabled_startup_backup_dir(), false, &mut items);

        items
    }

    fn collect_folder_shortcuts(dir: &Path, enabled: bool, out: &mut Vec<StartupItem>) {
        let Ok(rd) = fs::read_dir(dir) else { return };
        for entry in rd.flatten() {
            let p = entry.path();
            if !p.is_file() {
                continue;
            }
            let fname = entry.file_name().to_string_lossy().to_string();
            if fname.eq_ignore_ascii_case("desktop.ini") {
                continue;
            }
            let clean_p = normalize_path_string(&p);
            let impact = estimate_boot_impact(&fname, &clean_p, Some(&clean_p));
            out.push(StartupItem {
                id: format!("folder:{}", fname),
                name: fname,
                command: clean_p.clone(),
                executable_path: Some(clean_p),
                source: "Startup Folder".to_string(),
                scope: "user".to_string(),
                enabled,
                can_toggle: true,
                impact,
            });
        }
    }

    pub fn set_windows_startup_state(id: &str, enabled: bool) -> Result<(), String> {
        if let Some(val_name) = id.strip_prefix("hkcu:") {
            unsafe {
                let wide_sub = to_wide(APPROVED_RUN_SUBKEY);
                let mut h_key: HKEY = null_mut();
                let mut disp: u32 = 0;
                let rc = RegCreateKeyExW(
                    HKEY_CURRENT_USER,
                    wide_sub.as_ptr(),
                    0,
                    null(),
                    REG_OPTION_NON_VOLATILE,
                    KEY_WRITE,
                    null(),
                    &mut h_key,
                    &mut disp,
                );
                if rc != 0 {
                    return Err(format!(
                        "Failed to open HKCU StartupApproved\\Run (code {})",
                        rc
                    ));
                }
                let mut payload = [0u8; 12];
                payload[0] = if enabled { 0x02 } else { 0x03 };
                let wide_val = to_wide(val_name);
                let rc_set = RegSetValueExW(
                    h_key,
                    wide_val.as_ptr(),
                    0,
                    REG_BINARY_TYPE,
                    payload.as_ptr(),
                    payload.len() as u32,
                );
                let _ = RegCloseKey(h_key);
                if rc_set != 0 {
                    return Err(format!("Failed to update startup state (code {})", rc_set));
                }
                return Ok(());
            }
        }

        if let Some(fname) = id.strip_prefix("folder:") {
            let Some(appdata) = std::env::var_os("APPDATA") else {
                return Err("APPDATA environment variable not found".to_string());
            };
            let startup_dir = PathBuf::from(appdata)
                .join("Microsoft")
                .join("Windows")
                .join("Start Menu")
                .join("Programs")
                .join("Startup");
            let backup_dir = disabled_startup_backup_dir();
            let (src, dst) = if enabled {
                (backup_dir.join(fname), startup_dir.join(fname))
            } else {
                (startup_dir.join(fname), backup_dir.join(fname))
            };
            if src.exists() {
                fs::rename(&src, &dst)
                    .map_err(|e| format!("Failed to move startup item: {}", e))?;
            }
            return Ok(());
        }

        Err("System-wide HKLM startup entries require Administrator Registry Editor.".to_string())
    }
}

/// Updates `Hidden` and `X-GNOME-Autostart-enabled` keys inside a `.desktop` file non-destructively.
pub fn rewrite_desktop_autostart_content(raw: &str, enabled: bool) -> String {
    let mut out_lines: Vec<String> = Vec::new();
    let mut wrote_gnome = false;
    let mut wrote_hidden = false;

    for line in raw.lines() {
        let trimmed = line.trim_start();
        if trimmed.starts_with("X-GNOME-Autostart-enabled=") {
            out_lines.push(format!(
                "X-GNOME-Autostart-enabled={}",
                if enabled { "true" } else { "false" }
            ));
            wrote_gnome = true;
        } else if trimmed.starts_with("Hidden=") {
            out_lines.push(format!("Hidden={}", if enabled { "false" } else { "true" }));
            wrote_hidden = true;
        } else {
            out_lines.push(line.to_string());
        }
    }

    if !wrote_gnome {
        out_lines.push(format!(
            "X-GNOME-Autostart-enabled={}",
            if enabled { "true" } else { "false" }
        ));
    }
    if !wrote_hidden && !enabled {
        out_lines.push("Hidden=true".to_string());
    }

    let mut joined = out_lines.join("\n");
    joined.push('\n');
    joined
}

#[cfg(not(windows))]
fn collect_unix_startup() -> Vec<StartupItem> {
    let mut items = Vec::new();
    let mut dirs: Vec<(PathBuf, &str, &str, bool)> = Vec::new();

    if let Some(home) = user_home_dir() {
        dirs.push((
            home.join(".config").join("autostart"),
            "XDG User Autostart",
            "user",
            true,
        ));
        let mac_agents = home.join("Library").join("LaunchAgents");
        if mac_agents.exists() {
            if let Ok(rd) = fs::read_dir(&mac_agents) {
                for entry in rd.flatten() {
                    let p = entry.path();
                    if p.extension().and_then(|e| e.to_str()) == Some("plist") {
                        let fname = entry.file_name().to_string_lossy().to_string();
                        let clean = normalize_path_string(&p);
                        items.push(StartupItem {
                            id: format!("plist:{}", clean),
                            name: fname.trim_end_matches(".plist").to_string(),
                            command: clean.clone(),
                            executable_path: Some(clean),
                            source: "macOS LaunchAgent".to_string(),
                            scope: "user".to_string(),
                            enabled: true,
                            can_toggle: false,
                            impact: "medium".to_string(),
                        });
                    }
                }
            }
        }
    }
    dirs.push((
        PathBuf::from("/etc/xdg/autostart"),
        "System XDG Autostart",
        "system",
        false,
    ));

    for (dir, source_label, scope, can_toggle) in dirs {
        let Ok(rd) = fs::read_dir(&dir) else { continue };
        for entry in rd.flatten() {
            let p = entry.path();
            if p.extension().and_then(|e| e.to_str()) != Some("desktop") {
                continue;
            }
            let Ok(raw) = fs::read_to_string(&p) else {
                continue;
            };
            let mut name = None;
            let mut exec = None;
            let mut hidden = false;
            let mut gnome_enabled = true;

            for line in raw.lines() {
                let t = line.trim();
                if let Some(v) = t.strip_prefix("Name=") {
                    if name.is_none() {
                        name = Some(v.trim().to_string());
                    }
                } else if let Some(v) = t.strip_prefix("Exec=") {
                    exec = Some(v.trim().to_string());
                } else if let Some(v) = t.strip_prefix("Hidden=") {
                    hidden = v.trim().eq_ignore_ascii_case("true");
                } else if let Some(v) = t.strip_prefix("X-GNOME-Autostart-enabled=") {
                    gnome_enabled = !v.trim().eq_ignore_ascii_case("false");
                }
            }

            let Some(cmd) = exec.filter(|s| !s.is_empty()) else {
                continue;
            };
            let display_name = name.unwrap_or_else(|| {
                entry
                    .file_name()
                    .to_string_lossy()
                    .trim_end_matches(".desktop")
                    .to_string()
            });
            let clean_path = normalize_path_string(&p);
            let exe_path = extract_executable_path(&cmd);
            let impact = estimate_boot_impact(&display_name, &cmd, exe_path.as_deref());
            let enabled = !hidden && gnome_enabled;

            items.push(StartupItem {
                id: format!(
                    "{}:{}",
                    if can_toggle { "xdg_user" } else { "xdg_sys" },
                    clean_path
                ),
                name: display_name,
                command: cmd,
                executable_path: exe_path.or(Some(clean_path)),
                source: source_label.to_string(),
                scope: scope.to_string(),
                enabled,
                can_toggle,
                impact,
            });
        }
    }

    items
}

pub fn list_startup_items() -> StartupReport {
    let started = Instant::now();
    #[cfg(windows)]
    let mut items = win_startup::collect_windows_startup();
    #[cfg(not(windows))]
    let mut items = collect_unix_startup();

    items.sort_by(|a, b| {
        b.can_toggle
            .cmp(&a.can_toggle)
            .then_with(|| b.enabled.cmp(&a.enabled))
            .then_with(|| a.name.to_lowercase().cmp(&b.name.to_lowercase()))
    });

    let enabled_count = items.iter().filter(|i| i.enabled).count();
    let high_impact_count = items
        .iter()
        .filter(|i| i.enabled && i.impact == "high")
        .count();

    StartupReport {
        items,
        enabled_count,
        high_impact_count,
        duration_ms: started.elapsed().as_millis(),
    }
}

pub fn toggle_startup_item(id: &str, enabled: bool) -> Result<StartupReport, String> {
    #[cfg(windows)]
    {
        win_startup::set_windows_startup_state(id, enabled)?;
    }
    #[cfg(not(windows))]
    {
        let Some(path_str) = id.strip_prefix("xdg_user:") else {
            return Err("Only user autostart entries in ~/.config/autostart can be toggled.".to_string());
        };
        let p = PathBuf::from(path_str);
        if !p.exists() {
            return Err(format!("Autostart file not found: {}", p.display()));
        }
        let raw = fs::read_to_string(&p).map_err(|e| e.to_string())?;
        let updated = rewrite_desktop_autostart_content(&raw, enabled);
        fs::write(&p, updated).map_err(|e| e.to_string())?;
    }

    Ok(list_startup_items())
}

/// Scans a workspace or home folder for safe-to-remove filesystem clutter:
/// 1. OS metadata files (`.DS_Store`, `Thumbs.db`, `ehthumbs.db`, `._*`)
/// 2. Broken / dangling symbolic links
/// 3. Stale crash dumps & transient error logs (`*.dmp`, `*.mdmp`, `npm-debug.log*`, `yarn-error.log*`, `hs_err_pid*.log`, old `.tmp`/`.bak`)
/// 4. Empty leaf directories (0 files, 0 subdirectories, inactive >= 1 day)
pub fn scan_workspace_hygiene(root_path: Option<String>) -> HygieneReport {
    let _guard = ScanSessionGuard::start("hygiene");
    let started = Instant::now();

    let scan_root = root_path
        .filter(|s| !s.trim().is_empty())
        .map(|s| resolve_clean_path(Path::new(&s)))
        .filter(|p| p.exists() && p.is_dir())
        .or_else(user_home_dir)
        .unwrap_or_else(|| PathBuf::from("/"));

    set_scan_phase("hygiene", &scan_root.to_string_lossy());

    let found: Arc<Mutex<Vec<HygieneItem>>> = Arc::new(Mutex::new(Vec::new()));
    let found_ref = Arc::clone(&found);
    let root_for_cmp = normalize_path_buf(&scan_root);

    let walker = WalkDirGeneric::<((), ())>::new(&scan_root)
        .skip_hidden(false)
        .follow_links(false)
        .max_depth(8)
        .process_read_dir(move |depth, dir_path, _state, children| {
            if is_scan_cancelled() || dir_path.join(".onyxignore").exists() {
                children.iter_mut().for_each(|e| {
                    if let Ok(ent) = e {
                        ent.read_children_path = None;
                    }
                });
                return;
            }

            let mut local_items: Vec<HygieneItem> = Vec::new();
            let mut batch_files = 0u64;

            // Check if current directory itself is a completely empty non-root leaf folder
            if depth.unwrap_or(0) > 0 && children.is_empty() && dir_path != root_for_cmp {
                let d_name = dir_path
                    .file_name()
                    .map(|n| n.to_string_lossy().to_string())
                    .unwrap_or_default();
                if !d_name.starts_with('.') {
                    if let Ok(meta) = fs::symlink_metadata(dir_path) {
                        let days = days_since_modified(meta.modified().ok());
                        if days >= 1 && !is_reparse_or_symlink(&meta) {
                            let clean = normalize_path_string(dir_path);
                            let parent_dir =
                                dir_path.parent().map(normalize_path_string).unwrap_or_default();
                            local_items.push(HygieneItem {
                                id: format!("hyg-{}", clean),
                                category: "empty_dir".to_string(),
                                name: d_name,
                                path: clean,
                                parent_dir,
                                is_dir: true,
                                size_bytes: 0,
                                modified_days_ago: days,
                                is_protected: is_path_protected(dir_path),
                            });
                        }
                    }
                }
            }

            children.iter_mut().for_each(|entry_res| {
                let Ok(entry) = entry_res else { return };
                let name_cow = entry.file_name.to_string_lossy();
                let name = name_cow.as_ref();
                let entry_path = entry.path();

                if entry.file_type.is_symlink() {
                    entry.read_children_path = None;
                    // Check if broken/dangling symlink
                    if fs::metadata(&entry_path).is_err() && fs::symlink_metadata(&entry_path).is_ok()
                    {
                        let clean = normalize_path_string(&entry_path);
                        let parent_dir = entry_path
                            .parent()
                            .map(normalize_path_string)
                            .unwrap_or_default();
                        local_items.push(HygieneItem {
                            id: format!("hyg-{}", clean),
                            category: "broken_symlink".to_string(),
                            name: name.to_string(),
                            path: clean,
                            parent_dir,
                            is_dir: false,
                            size_bytes: 0,
                            modified_days_ago: 0,
                            is_protected: is_path_protected(&entry_path),
                        });
                    }
                    return;
                }

                if entry.file_type.is_dir() {
                    if matches!(
                        name,
                        ".git"
                            | ".hg"
                            | ".svn"
                            | "node_modules"
                            | "target"
                            | ".venv"
                            | "venv"
                            | ".cargo"
                            | ".rustup"
                            | ".npm"
                            | ".cache"
                            | ".config"
                            | ".local"
                            | ".ssh"
                            | ".gnupg"
                            | "AppData"
                            | "Application Data"
                            | "Library"
                            | "Windows"
                            | "Program Files"
                            | "Program Files (x86)"
                            | "ProgramData"
                            | "$Recycle.Bin"
                            | "System Volume Information"
                            | "proc"
                            | "sys"
                            | "dev"
                            | "run"
                            | "usr"
                            | "etc"
                            | ".Trash"
                    ) {
                        entry.read_children_path = None;
                        return;
                    }
                    if let Ok(meta) = entry.metadata() {
                        if is_reparse_or_symlink(&meta) {
                            entry.read_children_path = None;
                        }
                    }
                    return;
                }

                if entry.file_type.is_file() {
                    batch_files += 1;
                    let lower = name.to_ascii_lowercase();

                    let is_os_clutter = matches!(
                        lower.as_str(),
                        ".ds_store" | "thumbs.db" | "ehthumbs.db" | "ehthumbs_vista.db"
                    ) || (name.starts_with("._") && name.len() > 2);

                    let is_crash_or_log = lower.ends_with(".dmp")
                        || lower.ends_with(".mdmp")
                        || lower.ends_with(".hdmp")
                        || lower.starts_with("npm-debug.log")
                        || lower.starts_with("yarn-error.log")
                        || (lower.starts_with("hs_err_pid") && lower.ends_with(".log"));

                    let is_old_scratch = lower.ends_with(".tmp")
                        || lower.ends_with(".temp")
                        || lower.ends_with(".bak")
                        || lower.ends_with(".old");

                    if !is_os_clutter && !is_crash_or_log && !is_old_scratch {
                        return;
                    }

                    if let Ok(meta) = entry.metadata() {
                        let days = days_since_modified(meta.modified().ok());
                        if is_old_scratch && days < 7 {
                            return;
                        }
                        let category = if is_os_clutter {
                            "os_clutter"
                        } else {
                            "temp_logs"
                        };
                        let clean = normalize_path_string(&entry_path);
                        let parent_dir = entry_path
                            .parent()
                            .map(normalize_path_string)
                            .unwrap_or_default();
                        local_items.push(HygieneItem {
                            id: format!("hyg-{}", clean),
                            category: category.to_string(),
                            name: name.to_string(),
                            path: clean,
                            parent_dir,
                            is_dir: false,
                            size_bytes: meta.len(),
                            modified_days_ago: days,
                            is_protected: is_path_protected(&entry_path),
                        });
                    }
                }
            });

            if batch_files > 0 {
                add_scanned_batch(batch_files, 0, None);
            }
            if !local_items.is_empty() {
                if let Ok(mut guard) = found_ref.lock() {
                    guard.extend(local_items);
                }
            }
        });

    for _ in walker {
        if is_scan_cancelled() {
            break;
        }
    }

    let mut items = found.lock().map(|g| g.clone()).unwrap_or_default();

    let empty_dirs_count = items.iter().filter(|i| i.category == "empty_dir").count();
    let broken_links_count = items
        .iter()
        .filter(|i| i.category == "broken_symlink")
        .count();
    let os_clutter_count = items.iter().filter(|i| i.category == "os_clutter").count();
    let temp_logs_count = items.iter().filter(|i| i.category == "temp_logs").count();
    let total_count = items.len();
    let total_bytes: u64 = items
        .iter()
        .filter(|i| !i.is_protected)
        .map(|i| i.size_bytes)
        .sum();

    items.sort_by(|a, b| {
        b.size_bytes
            .cmp(&a.size_bytes)
            .then_with(|| a.category.cmp(&b.category))
            .then_with(|| a.name.cmp(&b.name))
    });
    if items.len() > 250 {
        items.truncate(250);
    }

    HygieneReport {
        items,
        total_bytes,
        total_count,
        empty_dirs_count,
        broken_links_count,
        os_clutter_count,
        temp_logs_count,
        scanned_root: normalize_path_string(&scan_root),
        duration_ms: started.elapsed().as_millis(),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn rewrites_desktop_autostart_flags_cleanly() {
        let src = "[Desktop Entry]\nType=Application\nName=Discord\nExec=/usr/bin/discord\n";
        let disabled = rewrite_desktop_autostart_content(src, false);
        assert!(disabled.contains("X-GNOME-Autostart-enabled=false"));
        assert!(disabled.contains("Hidden=true"));

        let reenabled = rewrite_desktop_autostart_content(&disabled, true);
        assert!(reenabled.contains("X-GNOME-Autostart-enabled=true"));
        assert!(reenabled.contains("Hidden=false"));
    }

    #[test]
    fn hygiene_detects_os_clutter_and_broken_symlink() {
        let tmp = std::env::temp_dir().join("onyx_hygiene_unit_test");
        let _ = fs::remove_dir_all(&tmp);
        fs::create_dir_all(&tmp).unwrap();
        fs::write(tmp.join(".DS_Store"), b"clutter").unwrap();
        fs::write(tmp.join("crash.dmp"), b"minidump_payload").unwrap();

        #[cfg(unix)]
        {
            let _ = std::os::unix::fs::symlink("/nonexistent/onyx_missing_target", tmp.join("dangling_link"));
        }

        let rep = scan_workspace_hygiene(Some(tmp.to_string_lossy().to_string()));
        assert!(rep.os_clutter_count >= 1);
        assert!(rep.temp_logs_count >= 1);
        #[cfg(unix)]
        assert!(rep.broken_links_count >= 1);

        let _ = fs::remove_dir_all(&tmp);
    }
}
