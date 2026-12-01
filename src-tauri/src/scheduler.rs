use crate::models::{ScheduledTask, SchedulerConfig};
use crate::safety::onyx_app_data_dir;
use std::fs;
use std::path::PathBuf;
use std::time::{SystemTime, UNIX_EPOCH};

fn scheduler_file_path() -> PathBuf {
    if let Some(dir) = onyx_app_data_dir() {
        let _ = fs::create_dir_all(&dir);
        return dir.join("scheduler_config.json");
    }
    std::env::temp_dir().join("onyx_scheduler_config.json")
}

fn default_config() -> SchedulerConfig {
    SchedulerConfig {
        enabled: false,
        interval: "weekly".to_string(),
        retain_days: 7,
        auto_clean_cache: true,
        auto_clean_temp: true,
        auto_clean_downloads: false,
        auto_empty_folders: false,
        last_run_unix: None,
        next_run_unix: None,
        total_auto_runs: 0,
        total_auto_freed_bytes: 0,
    }
}

pub fn load_scheduler_config() -> SchedulerConfig {
    let path = scheduler_file_path();
    if let Ok(raw) = fs::read_to_string(&path) {
        if let Ok(cfg) = serde_json::from_str::<SchedulerConfig>(&raw) {
            return cfg;
        }
    }
    default_config()
}

pub fn save_scheduler_config(cfg: &SchedulerConfig) -> Result<SchedulerConfig, String> {
    let json = serde_json::to_string_pretty(cfg).map_err(|e| e.to_string())?;
    fs::write(scheduler_file_path(), json).map_err(|e| e.to_string())?;
    Ok(cfg.clone())
}

pub fn update_scheduler_config(
    enabled: Option<bool>,
    interval: Option<String>,
    retain_days: Option<u32>,
    auto_clean_cache: Option<bool>,
    auto_clean_temp: Option<bool>,
    auto_clean_downloads: Option<bool>,
    auto_empty_folders: Option<bool>,
) -> Result<SchedulerConfig, String> {
    let mut cfg = load_scheduler_config();

    if let Some(v) = enabled {
        cfg.enabled = v;
    }
    if let Some(v) = interval {
        let normalized = v.to_lowercase();
        if matches!(normalized.as_str(), "daily" | "weekly" | "monthly" | "never") {
            cfg.interval = normalized;
        } else {
            return Err("Invalid interval: use daily, weekly, monthly or never".to_string());
        }
    }
    if let Some(v) = retain_days {
        if !(1..=365).contains(&v) {
            return Err("retain_days must be 1..365".to_string());
        }
        cfg.retain_days = v;
    }
    if let Some(v) = auto_clean_cache {
        cfg.auto_clean_cache = v;
    }
    if let Some(v) = auto_clean_temp {
        cfg.auto_clean_temp = v;
    }
    if let Some(v) = auto_clean_downloads {
        cfg.auto_clean_downloads = v;
    }
    if let Some(v) = auto_empty_folders {
        cfg.auto_empty_folders = v;
    }

    // Recompute next_run if enabled
    if cfg.enabled {
        let now = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map(|d| d.as_secs())
            .unwrap_or(0);
        let delta_secs = match cfg.interval.as_str() {
            "daily" => 24 * 3600,
            "weekly" => 7 * 24 * 3600,
            "monthly" => 30 * 24 * 3600,
            _ => 7 * 24 * 3600,
        };
        let base = cfg.last_run_unix.unwrap_or(now);
        cfg.next_run_unix = Some(base + delta_secs as u64);
    } else {
        cfg.next_run_unix = None;
    }

    save_scheduler_config(&cfg)
}

pub fn record_scheduler_run(freed_bytes: u64) -> SchedulerConfig {
    let mut cfg = load_scheduler_config();
    let now = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0);
    cfg.last_run_unix = Some(now);
    cfg.total_auto_runs += 1;
    cfg.total_auto_freed_bytes = cfg.total_auto_freed_bytes.saturating_add(freed_bytes);
    // Compute next run
    if cfg.enabled {
        let delta_secs = match cfg.interval.as_str() {
            "daily" => 24 * 3600,
            "weekly" => 7 * 24 * 3600,
            "monthly" => 30 * 24 * 3600,
            _ => 7 * 24 * 3600,
        };
        cfg.next_run_unix = Some(now + delta_secs);
    }
    let _ = save_scheduler_config(&cfg);
    cfg
}

pub fn get_scheduler_tasks_preview() -> Vec<ScheduledTask> {
    let cfg = load_scheduler_config();
    let mut tasks = Vec::new();
    if cfg.auto_clean_cache {
        tasks.push(ScheduledTask {
            id: "sched-cache".to_string(),
            label: "System & GPU Cache".to_string(),
            label_ru: "Системный и GPU кэш".to_string(),
            enabled: cfg.enabled,
            interval: cfg.interval.clone(),
            next_run_unix: cfg.next_run_unix,
            category: "system_cache".to_string(),
        });
    }
    if cfg.auto_clean_temp {
        tasks.push(ScheduledTask {
            id: "sched-temp".to_string(),
            label: "Temporary Files".to_string(),
            label_ru: "Временные файлы".to_string(),
            enabled: cfg.enabled,
            interval: cfg.interval.clone(),
            next_run_unix: cfg.next_run_unix,
            category: "temp".to_string(),
        });
    }
    if cfg.auto_clean_downloads {
        tasks.push(ScheduledTask {
            id: "sched-downloads".to_string(),
            label: "Stale Downloads".to_string(),
            label_ru: "Устаревшие загрузки".to_string(),
            enabled: cfg.enabled,
            interval: cfg.interval.clone(),
            next_run_unix: cfg.next_run_unix,
            category: "downloads".to_string(),
        });
    }
    if cfg.auto_empty_folders {
        tasks.push(ScheduledTask {
            id: "sched-empty".to_string(),
            label: "Empty Folders".to_string(),
            label_ru: "Пустые папки".to_string(),
            enabled: cfg.enabled,
            interval: cfg.interval.clone(),
            next_run_unix: cfg.next_run_unix,
            category: "empty".to_string(),
        });
    }
    if tasks.is_empty() {
        tasks.push(ScheduledTask {
            id: "sched-idle".to_string(),
            label: "No auto-tasks configured".to_string(),
            label_ru: "Авто-задачи не настроены".to_string(),
            enabled: false,
            interval: cfg.interval.clone(),
            next_run_unix: None,
            category: "idle".to_string(),
        });
    }
    tasks
}
