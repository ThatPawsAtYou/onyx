use crate::models::{AiStorageItem, AiStorageReport};
use crate::progress::{is_scan_cancelled, set_scan_phase, ScanSessionGuard};
use crate::safety::{
    is_reparse_or_symlink, normalize_path_buf, normalize_path_string, user_home_dir,
};
use crate::scanner::{
    build_virtual_disk_hint, compute_dir_stats_parallel, days_since_modified, join_parts,
    probe_wsl_and_docker_vhdx,
};
use crate::whitelist::is_path_protected;
use rayon::prelude::*;
use std::collections::HashSet;
use std::fs;
use std::path::{Path, PathBuf};
use std::time::Instant;

#[derive(Clone)]
struct AiCandidate {
    category: &'static str,
    ecosystem: &'static str,
    title: String,
    subtitle: String,
    path: PathBuf,
    clean_contents_only: bool,
    safe_auto_select: bool,
}

/// Formats HuggingFace Hub folder names like `models--meta-llama--Llama-3.2-3B` -> `meta-llama / Llama-3.2-3B`
fn humanize_hf_repo_name(folder: &str) -> (String, &'static str) {
    if let Some(rest) = folder.strip_prefix("models--") {
        return (rest.replace("--", " / "), "HuggingFace Model Weights");
    }
    if let Some(rest) = folder.strip_prefix("datasets--") {
        return (rest.replace("--", " / "), "HuggingFace Cached Dataset");
    }
    if let Some(rest) = folder.strip_prefix("spaces--") {
        return (rest.replace("--", " / "), "HuggingFace Space Assets");
    }
    (folder.to_string(), "HuggingFace Hub Cache")
}

fn push_subdirs_as_candidates(
    parent: &Path,
    category: &'static str,
    ecosystem: &'static str,
    subtitle: &'static str,
    safe_auto_select: bool,
    out: &mut Vec<AiCandidate>,
) {
    let Ok(rd) = fs::read_dir(parent) else {
        return;
    };
    for entry in rd.flatten() {
        let p = normalize_path_buf(&entry.path());
        let Ok(meta) = fs::symlink_metadata(&p) else {
            continue;
        };
        if !meta.is_dir() || is_reparse_or_symlink(&meta) {
            continue;
        }
        let name = entry.file_name().to_string_lossy().to_string();
        if name.starts_with('.') {
            continue;
        }
        out.push(AiCandidate {
            category,
            ecosystem,
            title: format!("{} · {}", ecosystem, name),
            subtitle: subtitle.to_string(),
            path: p,
            clean_contents_only: false,
            safe_auto_select,
        });
    }
}

pub fn scan_ai_and_containers() -> AiStorageReport {
    let _guard = ScanSessionGuard::start("ai_containers");
    let started = Instant::now();

    let Some(home) = user_home_dir() else {
        return AiStorageReport {
            items: Vec::new(),
            total_reclaimable_bytes: 0,
            total_virtual_disk_bytes: 0,
            duration_ms: 0,
        };
    };

    set_scan_phase("ai_containers", &home.to_string_lossy());

    let local_app_data = std::env::var_os("LOCALAPPDATA")
        .map(|p| normalize_path_buf(&PathBuf::from(p)))
        .unwrap_or_else(|| join_parts(&home, &["AppData", "Local"]));

    let mut candidates: Vec<AiCandidate> = Vec::new();

    // 1. HuggingFace Hub Cache (individual models & datasets)
    let hf_hub_roots = [
        std::env::var_os("HF_HOME")
            .map(|p| join_parts(&PathBuf::from(p), &["hub"]))
            .unwrap_or_else(|| join_parts(&home, &[".cache", "huggingface", "hub"])),
        join_parts(&home, &[".cache", "huggingface", "hub"]),
    ];
    for hf_hub in hf_hub_roots {
        if let Ok(rd) = fs::read_dir(&hf_hub) {
            for entry in rd.flatten() {
                let p = normalize_path_buf(&entry.path());
                if p.is_dir() {
                    let raw_name = entry.file_name().to_string_lossy().to_string();
                    if raw_name.starts_with('.') {
                        continue;
                    }
                    let (pretty, sub) = humanize_hf_repo_name(&raw_name);
                    candidates.push(AiCandidate {
                        category: "ai_models",
                        ecosystem: "HuggingFace",
                        title: pretty,
                        subtitle: sub.to_string(),
                        path: p,
                        clean_contents_only: false,
                        safe_auto_select: false,
                    });
                }
            }
        }
    }

    // 2. Ollama, LM Studio, GPT4All, Jan, PyTorch, Whisper, Ultralytics
    let ollama_dir = std::env::var_os("OLLAMA_MODELS")
        .map(|p| normalize_path_buf(&PathBuf::from(p)))
        .unwrap_or_else(|| join_parts(&home, &[".ollama", "models"]));
    if ollama_dir.exists() {
        candidates.push(AiCandidate {
            category: "ai_models",
            ecosystem: "Ollama",
            title: "Ollama Local LLM Store".to_string(),
            subtitle: "Local quantized GGUF blobs & model manifests".to_string(),
            path: ollama_dir,
            clean_contents_only: true,
            safe_auto_select: false,
        });
    }

    for lms in [
        join_parts(&home, &[".cache", "lm-studio", "models"]),
        join_parts(&home, &[".lmstudio", "models"]),
    ] {
        if lms.exists() {
            push_subdirs_as_candidates(
                &lms,
                "ai_models",
                "LM Studio",
                "Local GGUF model publisher directory",
                false,
                &mut candidates,
            );
        }
    }

    let standalone_ai_dirs = [
        (
            "PyTorch",
            "PyTorch Hub Checkpoints",
            "Cached TorchVision / TorchHub neural weights",
            join_parts(&home, &[".cache", "torch"]),
            true,
            false,
        ),
        (
            "Whisper",
            "OpenAI Whisper Models",
            "Cached speech-to-text model weights",
            join_parts(&home, &[".cache", "whisper"]),
            true,
            false,
        ),
        (
            "GPT4All",
            "GPT4All Local Models",
            "Downloaded local LLM weights",
            join_parts(&local_app_data, &["nomic.ai", "GPT4All"]),
            true,
            false,
        ),
        (
            "GPT4All",
            "GPT4All Local Models",
            "Downloaded local LLM weights (~/.local/share)",
            join_parts(&home, &[".local", "share", "nomic.ai", "GPT4All"]),
            true,
            false,
        ),
        (
            "Jan AI",
            "Jan Local LLM Models",
            "Downloaded local GGUF model weights",
            join_parts(&home, &["jan", "models"]),
            true,
            false,
        ),
    ];

    for (eco, title, sub, p, contents_only, auto_sel) in standalone_ai_dirs {
        if p.exists() {
            candidates.push(AiCandidate {
                category: "ai_models",
                ecosystem: eco,
                title: title.to_string(),
                subtitle: sub.to_string(),
                path: p,
                clean_contents_only: contents_only,
                safe_auto_select: auto_sel,
            });
        }
    }

    // 3. Headless Browsers & E2E Test Engines (Playwright, Cypress, Puppeteer)
    for pw_root in [
        join_parts(&home, &[".cache", "ms-playwright"]),
        join_parts(&local_app_data, &["ms-playwright"]),
        join_parts(&home, &["Library", "Caches", "ms-playwright"]),
    ] {
        if pw_root.exists() {
            push_subdirs_as_candidates(
                &pw_root,
                "headless_browsers",
                "Playwright",
                "Headless Chromium / WebKit / Firefox revision binary",
                true,
                &mut candidates,
            );
        }
    }

    for cy_root in [
        join_parts(&home, &[".cache", "Cypress"]),
        join_parts(&local_app_data, &["Cypress", "Cache"]),
    ] {
        if cy_root.exists() {
            push_subdirs_as_candidates(
                &cy_root,
                "headless_browsers",
                "Cypress",
                "Cached Cypress desktop test runner version",
                true,
                &mut candidates,
            );
        }
    }

    let puppeteer_dir = join_parts(&home, &[".cache", "puppeteer"]);
    if puppeteer_dir.exists() {
        candidates.push(AiCandidate {
            category: "headless_browsers",
            ecosystem: "Puppeteer",
            title: "Puppeteer Chromium Cache".to_string(),
            subtitle: "Downloaded headless Chromium test builds".to_string(),
            path: puppeteer_dir,
            clean_contents_only: true,
            safe_auto_select: true,
        });
    }

    // 4. SDK, Package & IDE Toolchain Stores (uv, Conda, Bun, Deno, Gradle, JetBrains)
    let sdk_dirs = [
        (
            "uv (Astral)",
            "uv Python Wheel & Source Cache",
            "Cached Python wheels & unpacked environments",
            join_parts(&home, &[".cache", "uv"]),
            true,
            true,
        ),
        (
            "uv (Astral)",
            "uv Python Wheel Cache",
            "Cached Python wheels & HTTP metadata",
            join_parts(&local_app_data, &["uv", "cache"]),
            true,
            true,
        ),
        (
            "Conda",
            "Miniconda Package Tarballs",
            "Downloaded Conda .conda/.tar.bz2 archives",
            join_parts(&home, &["miniconda3", "pkgs"]),
            true,
            true,
        ),
        (
            "Conda",
            "Anaconda Package Tarballs",
            "Downloaded Conda package cache",
            join_parts(&home, &["anaconda3", "pkgs"]),
            true,
            true,
        ),
        (
            "Conda",
            "Conda Shared Package Cache",
            "Cached Conda tarballs (~/.conda/pkgs)",
            join_parts(&home, &[".conda", "pkgs"]),
            true,
            true,
        ),
        (
            "Bun",
            "Bun Global Package Cache",
            "Cached npm registry packages for Bun",
            join_parts(&home, &[".bun", "install", "cache"]),
            true,
            true,
        ),
        (
            "Deno",
            "Deno Module & V8 Cache",
            "Compiled TypeScript & remote module cache",
            join_parts(&home, &[".cache", "deno"]),
            true,
            true,
        ),
        (
            "Deno",
            "Deno Windows Cache",
            "Compiled TypeScript & remote module cache",
            join_parts(&local_app_data, &["deno"]),
            true,
            true,
        ),
        (
            "Gradle",
            "Gradle Wrapper Distributions",
            "Downloaded Gradle zip distributions",
            join_parts(&home, &[".gradle", "wrapper", "dists"]),
            true,
            true,
        ),
        (
            "Gradle",
            "Gradle Global Build Cache",
            "Cached JARs & transform artifacts (~/.gradle/caches)",
            join_parts(&home, &[".gradle", "caches"]),
            true,
            false,
        ),
        (
            "Composer",
            "PHP Composer Archive Cache",
            "Cached Packagist zipballs",
            join_parts(&home, &[".cache", "composer"]),
            true,
            true,
        ),
    ];

    for (eco, title, sub, p, contents_only, auto_sel) in sdk_dirs {
        if p.exists() {
            candidates.push(AiCandidate {
                category: "sdk_toolchains",
                ecosystem: eco,
                title: title.to_string(),
                subtitle: sub.to_string(),
                path: p,
                clean_contents_only: contents_only,
                safe_auto_select: auto_sel,
            });
        }
    }

    for jb_root in [
        join_parts(&home, &[".cache", "JetBrains"]),
        join_parts(&local_app_data, &["JetBrains"]),
    ] {
        if jb_root.exists() {
            push_subdirs_as_candidates(
                &jb_root,
                "sdk_toolchains",
                "JetBrains IDE",
                "IDE index, local history & bytecode cache",
                false,
                &mut candidates,
            );
        }
    }

    // 5. Container Build Caches
    let container_dirs = [
        (
            "Docker",
            "Docker Buildx Cache",
            "Local Buildx layer & state cache",
            join_parts(&home, &[".docker", "buildx"]),
        ),
        (
            "Docker",
            "Docker BuildKit Cache",
            "Rootless Docker BuildKit cache",
            join_parts(&home, &[".local", "share", "docker", "buildkit"]),
        ),
        (
            "Podman",
            "Podman Blob Cache",
            "Cached OCI container image blobs",
            join_parts(&home, &[".local", "share", "containers", "cache"]),
        ),
    ];

    for (eco, title, sub, p) in container_dirs {
        if p.exists() {
            candidates.push(AiCandidate {
                category: "containers_vms",
                ecosystem: eco,
                title: title.to_string(),
                subtitle: sub.to_string(),
                path: p,
                clean_contents_only: true,
                safe_auto_select: true,
            });
        }
    }

    // Deduplicate candidate paths
    let mut seen_paths = HashSet::new();
    let unique_candidates: Vec<AiCandidate> = candidates
        .into_iter()
        .filter(|c| seen_paths.insert(c.path.clone()))
        .collect();

    let mut items: Vec<AiStorageItem> = unique_candidates
        .par_iter()
        .filter_map(|cand| {
            if is_scan_cancelled() {
                return None;
            }
            let (sz, count, mtime) = compute_dir_stats_parallel(&cand.path);
            if sz < 64 * 1024 {
                return None;
            }
            let clean_str = normalize_path_string(&cand.path);
            let protected = is_path_protected(&cand.path);
            Some(AiStorageItem {
                id: format!("ai-{}", clean_str),
                category: cand.category.to_string(),
                ecosystem: cand.ecosystem.to_string(),
                title: cand.title.clone(),
                subtitle: cand.subtitle.clone(),
                path: clean_str,
                clean_contents_only: cand.clean_contents_only,
                size_bytes: sz,
                file_count: count,
                modified_days_ago: days_since_modified(mtime),
                is_virtual_disk: false,
                compact_hint: None,
                safe_auto_select: cand.safe_auto_select && !protected,
                is_protected: protected,
            })
        })
        .collect();

    // Append WSL2 / Docker .vhdx and Linux QEMU/VirtualBox VM disk images (>= 32 MB)
    for vd in probe_wsl_and_docker_vhdx(32 * 1024 * 1024) {
        if seen_paths.insert(PathBuf::from(&vd.path)) {
            items.push(AiStorageItem {
                id: format!("vd-{}", vd.path),
                category: "containers_vms".to_string(),
                ecosystem: "WSL2 / Docker VHDX".to_string(),
                title: vd.name,
                subtitle: format!("Virtual filesystem disk ({})", vd.parent_dir),
                path: vd.path,
                clean_contents_only: false,
                size_bytes: vd.size_bytes,
                file_count: 1,
                modified_days_ago: vd.modified_days_ago,
                is_virtual_disk: true,
                compact_hint: vd.compact_hint,
                safe_auto_select: false,
                is_protected: vd.is_protected,
            });
        }
    }

    // Also inspect Linux/macOS VM image folders (~/.local/share/libvirt/images, ~/VirtualBox VMs)
    for vm_dir in [
        join_parts(&home, &[".local", "share", "libvirt", "images"]),
        join_parts(&home, &["VirtualBox VMs"]),
    ] {
        if let Ok(rd) = fs::read_dir(&vm_dir) {
            for entry in rd.flatten() {
                let p = normalize_path_buf(&entry.path());
                if let Ok(meta) = fs::symlink_metadata(&p) {
                    if meta.is_file() && meta.len() >= 32 * 1024 * 1024 {
                        let ext = p
                            .extension()
                            .map(|e| e.to_string_lossy().to_ascii_lowercase())
                            .unwrap_or_default();
                        let clean_str = normalize_path_string(&p);
                        let (is_vd, hint) = build_virtual_disk_hint(&ext, &clean_str);
                        if is_vd && seen_paths.insert(p.clone()) {
                            items.push(AiStorageItem {
                                id: format!("vd-{}", clean_str),
                                category: "containers_vms".to_string(),
                                ecosystem: "Virtual Machine".to_string(),
                                title: entry.file_name().to_string_lossy().to_string(),
                                subtitle: format!("{} virtual disk image", ext.to_uppercase()),
                                path: clean_str,
                                clean_contents_only: false,
                                size_bytes: meta.len(),
                                file_count: 1,
                                modified_days_ago: days_since_modified(meta.modified().ok()),
                                is_virtual_disk: true,
                                compact_hint: hint,
                                safe_auto_select: false,
                                is_protected: is_path_protected(&p),
                            });
                        }
                    }
                }
            }
        }
    }

    items.sort_by(|a, b| b.size_bytes.cmp(&a.size_bytes));

    let total_reclaimable_bytes = items
        .iter()
        .filter(|i| !i.is_virtual_disk && !i.is_protected)
        .map(|i| i.size_bytes)
        .sum();
    let total_virtual_disk_bytes = items
        .iter()
        .filter(|i| i.is_virtual_disk)
        .map(|i| i.size_bytes)
        .sum();

    AiStorageReport {
        items,
        total_reclaimable_bytes,
        total_virtual_disk_bytes,
        duration_ms: started.elapsed().as_millis(),
    }
}
