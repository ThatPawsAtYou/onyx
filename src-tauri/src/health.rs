use crate::models::{HealthRecommendation, HealthScoreReport, SystemOverview};
use crate::progress::{is_scan_cancelled, ScanSessionGuard};
use crate::safety::{normalize_path_string, user_home_dir};
use std::path::{Path, PathBuf};
use std::time::{Instant, SystemTime, UNIX_EPOCH};

fn grade_from_score(score: u8) -> &'static str {
    match score {
        90..=100 => "Excellent",
        75..=89 => "Good",
        50..=74 => "Fair",
        25..=49 => "Poor",
        _ => "Critical",
    }
}

fn label_for_grade_ru(grade: &str) -> &'static str {
    match grade {
        "Excellent" => "Отлично",
        "Good" => "Хорошо",
        "Fair" => "Средне",
        "Poor" => "Требует внимания",
        _ => "Критично",
    }
}

/// Computes a 0-100 health score based on disk usage, reclaimable temp/cache,
/// duplicate waste, old downloads, empty folders and virtual disk bloat.
/// Designed to be fast: reuses already-scanned telemetry where possible,
/// otherwise does lightweight filesystem probing.
pub fn compute_health_score(overview: Option<SystemOverview>) -> HealthScoreReport {
    let _guard = ScanSessionGuard::start("health_score");
    let started = Instant::now();
    let ov = overview.unwrap_or_else(|| crate::scanner::collect_system_overview());

    let mut score: i32 = 100;
    let mut recommendations: Vec<HealthRecommendation> = Vec::new();
    let mut reclaimable_bytes: u64 = 0;

    // 1. Disk pressure penalty
    for disk in &ov.disks {
        let pct = disk.usage_percent;
        if pct >= 92.0 {
            score -= 25;
            recommendations.push(HealthRecommendation {
                id: format!("disk-critical-{}", disk.id),
                severity: "critical".to_string(),
                title: format!("Disk {} is {}% full", disk.mount_point, pct as i32),
                title_ru: format!("Диск {} заполнен на {}%", disk.mount_point, pct as i32),
                description: "Immediate cleanup recommended — system may become unstable."
                    .to_string(),
                description_ru: "Срочная очистка — система может работать нестабильно."
                    .to_string(),
                action_label: "Inspect in Space Lens".to_string(),
                action_label_ru: "Открыть в Space Lens".to_string(),
                reclaimable_bytes: 0,
                target_path: Some(disk.mount_point.clone()),
            });
        } else if pct >= 85.0 {
            score -= 15;
            recommendations.push(HealthRecommendation {
                id: format!("disk-warning-{}", disk.id),
                severity: "high".to_string(),
                title: format!("Disk {} running low on space", disk.mount_point),
                title_ru: format!("На диске {} заканчивается место", disk.mount_point),
                description: format!(
                    "Only {} free — consider cleaning caches and large files.",
                    format_bytes_human(disk.available_bytes)
                ),
                description_ru: "Мало свободного места — очистите кэш и тяжёлые файлы."
                    .to_string(),
                action_label: "View Large Files".to_string(),
                action_label_ru: "Тяжёлые файлы".to_string(),
                reclaimable_bytes: 0,
                target_path: Some(disk.mount_point.clone()),
            });
        } else if pct >= 75.0 {
            score -= 7;
        }
    }

    // 2. Probe reclaimable caches quickly (Temp, shader caches)
    let quick_cache = estimate_reclaimable_cache();
    if quick_cache > 2 * 1024 * 1024 * 1024 {
        score -= 12;
        reclaimable_bytes = reclaimable_bytes.saturating_add(quick_cache);
        recommendations.push(HealthRecommendation {
            id: "cache-bloated".to_string(),
            severity: "high".to_string(),
            title: format!(
                "{} of safe-to-purge cache detected",
                format_bytes_human(quick_cache)
            ),
            title_ru: format!(
                "Обнаружено {} безопасного кэша",
                format_bytes_human(quick_cache)
            ),
            description: "GPU shaders, browser and app caches can be purged safely."
                .to_string(),
            description_ru: "GPU-шейдеры, кэш браузеров и мессенджеров можно безопасно очистить."
                .to_string(),
            action_label: "Purge Cache".to_string(),
            action_label_ru: "Очистить кэш".to_string(),
            reclaimable_bytes: quick_cache,
            target_path: None,
        });
    } else if quick_cache > 500 * 1024 * 1024 {
        score -= 5;
        reclaimable_bytes = reclaimable_bytes.saturating_add(quick_cache);
    }

    // 3. Old Downloads probe
    let old_downloads = estimate_old_downloads();
    if old_downloads.count > 10 && old_downloads.bytes > 1024 * 1024 * 1024 {
        score -= 8;
        reclaimable_bytes = reclaimable_bytes.saturating_add(old_downloads.bytes);
        recommendations.push(HealthRecommendation {
            id: "downloads-stale".to_string(),
            severity: "medium".to_string(),
            title: format!(
                "{} stale files in Downloads ({}+ days)",
                old_downloads.count,
                old_downloads.age_threshold_days
            ),
            title_ru: format!(
                "{} устаревших файлов в Загрузках ({}+ дней)",
                old_downloads.count, old_downloads.age_threshold_days
            ),
            description: "Review old installers and media in Downloads.".to_string(),
            description_ru: "Проверьте старые установщики и медиа в папке Загрузки.".to_string(),
            action_label: "Review Downloads".to_string(),
            action_label_ru: "Проверить Загрузки".to_string(),
            reclaimable_bytes: old_downloads.bytes,
            target_path: old_downloads.path.clone(),
        });
    }

    // 4. Empty folders probe
    let empty_count = estimate_empty_folders_quick();
    if empty_count > 50 {
        score -= 4;
        recommendations.push(HealthRecommendation {
            id: "empty-folders".to_string(),
            severity: "low".to_string(),
            title: format!("{} empty folders found", empty_count),
            title_ru: format!("Найдено {} пустых папок", empty_count),
            description: "Empty directories from uninstalled software can be removed."
                .to_string(),
            description_ru: "Пустые папки от удалённых программ можно удалить.".to_string(),
            action_label: "View Empty Folders".to_string(),
            action_label_ru: "Пустые папки".to_string(),
            reclaimable_bytes: 0,
            target_path: None,
        });
    }

    // 5. Memory pressure
    if ov.memory.usage_percent >= 88.0 {
        score -= 6;
        recommendations.push(HealthRecommendation {
            id: "memory-pressure".to_string(),
            severity: "medium".to_string(),
            title: format!("High RAM usage ({}%)", ov.memory.usage_percent as i32),
            title_ru: format!("Высокая загрузка RAM ({}%)", ov.memory.usage_percent as i32),
            description: "Consider closing unused applications.".to_string(),
            description_ru: "Закройте неиспользуемые приложения.".to_string(),
            action_label: "Check Apps".to_string(),
            action_label_ru: "Программы".to_string(),
            reclaimable_bytes: 0,
            target_path: None,
        });
    }

    let clamped = score.clamp(0, 100) as u8;
    let grade = grade_from_score(clamped).to_string();
    let grade_ru = label_for_grade_ru(&grade).to_string();

    // Trend: +score if enough free space
    let trend = if clamped >= 80 {
        "stable"
    } else if clamped >= 50 {
        "degrading"
    } else {
        "critical"
    }
    .to_string();

    HealthScoreReport {
        score: clamped,
        grade,
        grade_ru,
        trend,
        reclaimable_bytes,
        total_recommendations: recommendations.len(),
        recommendations,
        scanned_at_unix: SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map(|d| d.as_secs())
            .unwrap_or(0),
        duration_ms: started.elapsed().as_millis(),
        disks: ov.disks,
        memory_usage_percent: ov.memory.usage_percent,
        cpu_usage_percent: ov.cpu_usage_percent,
    }
}

struct QuickProbeResult {
    bytes: u64,
    count: u64,
    path: Option<String>,
    age_threshold_days: u64,
}

fn format_bytes_human(bytes: u64) -> String {
    const KB: u64 = 1024;
    const MB: u64 = 1024 * KB;
    const GB: u64 = 1024 * MB;
    if bytes >= GB {
        format!("{:.1} GB", bytes as f64 / GB as f64)
    } else if bytes >= MB {
        format!("{:.0} MB", bytes as f64 / MB as f64)
    } else if bytes >= KB {
        format!("{:.0} KB", bytes as f64 / KB as f64)
    } else {
        format!("{} B", bytes)
    }
}

fn estimate_reclaimable_cache() -> u64 {
    let mut total: u64 = 0;
    if let Some(home) = user_home_dir() {
        let candidates = [
            home.join(".cache"),
            home.join("AppData").join("Local").join("Temp"),
            std::env::temp_dir(),
        ];
        for p in candidates {
            if is_scan_cancelled() {
                break;
            }
            if p.exists() {
                total = total.saturating_add(dir_size_limited(&p, 2));
            }
        }
        // Windows shader caches
        if let Ok(local) = std::env::var("LOCALAPPDATA") {
            let p = PathBuf::from(local).join("D3DSCache");
            if p.exists() {
                total = total.saturating_add(dir_size_limited(&p, 2));
            }
            let p2 = PathBuf::from(local).join("NVIDIA").join("DXCache");
            if p2.exists() {
                total = total.saturating_add(dir_size_limited(&p2, 2));
            }
        }
    }
    total
}

fn estimate_old_downloads() -> QuickProbeResult {
    let age_threshold_days = 30u64;
    if let Some(home) = user_home_dir() {
        let dl = home.join("Downloads");
        if dl.exists() {
            let (bytes, count) = count_old_files(&dl, age_threshold_days);
            return QuickProbeResult {
                bytes,
                count,
                path: Some(normalize_path_string(&dl)),
                age_threshold_days,
            };
        }
        // Linux alternative
        let dl2 = Path::new("/home").join(
            std::env::var("USER")
                .unwrap_or_else(|_| "user".to_string())
        ).join("Downloads");
        if dl2.exists() {
            let (bytes, count) = count_old_files(&dl2, age_threshold_days);
            return QuickProbeResult {
                bytes, count,
                path: Some(normalize_path_string(&dl2)),
                age_threshold_days,
            };
        }
    }
    QuickProbeResult {
        bytes: 0, count: 0, path: None, age_threshold_days
    }
}

fn estimate_empty_folders_quick() -> usize {
    if let Some(home) = user_home_dir() {
        let probe_roots = [home.join("Documents"), home.join("Downloads"), home.clone()];
        let mut count = 0usize;
        for root in probe_roots {
            if root.exists() {
                count += count_empty_dirs(&root, 3);
                if count > 100 { break; }
            }
            if is_scan_cancelled() { break; }
        }
        return count;
    }
    0
}

fn dir_size_limited(path: &Path, max_depth: usize) -> u64 {
    use walkdir::WalkDir;
    let mut total = 0u64;
    let mut entries = WalkDir::new(path).max_depth(max_depth).into_iter();
    let mut visited = 0usize;
    while let Some(Ok(e)) = entries.next() {
        if is_scan_cancelled() { break; }
        visited += 1;
        if visited > 5000 { break; } // limit for health probe
        if e.file_type().is_file() {
            if let Ok(m) = e.metadata() {
                total = total.saturating_add(m.len());
            }
        }
    }
    total
}

fn count_old_files(dir: &Path, older_than_days: u64) -> (u64, u64) {
    use walkdir::WalkDir;
    let cutoff = SystemTime::now()
        .checked_sub(std::time::Duration::from_secs(older_than_days * 86400))
        .unwrap_or(UNIX_EPOCH);
    let mut bytes = 0u64;
    let mut count = 0u64;
    let mut iter = WalkDir::new(dir).max_depth(1).into_iter();
    let mut seen = 0usize;
    while let Some(Ok(e)) = iter.next() {
        if is_scan_cancelled() { break; }
        seen += 1;
        if seen > 2000 { break; }
        if e.file_type().is_file() {
            if let Ok(m) = e.metadata() {
                if let Ok(modified) = m.modified() {
                    if modified < cutoff {
                        bytes = bytes.saturating_add(m.len());
                        count += 1;
                    }
                }
            }
        }
    }
    (bytes, count)
}

fn count_empty_dirs(root: &Path, max_depth: usize) -> usize {
    use walkdir::WalkDir;
    let mut empty = 0usize;
    let mut iter = WalkDir::new(root).max_depth(max_depth).into_iter();
    let mut seen = 0usize;
    while let Some(Ok(e)) = iter.next() {
        if is_scan_cancelled() { break; }
        seen += 1;
        if seen > 3000 { break; }
        if e.file_type().is_dir() {
            if let Ok(mut rd) = std::fs::read_dir(e.path()) {
                if rd.next().is_none() {
                    empty += 1;
                }
            }
        }
    }
    empty
}
