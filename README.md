<div align="center">
  <img src="./public/onyx-icon.svg" alt="Onyx Logo" width="96" height="96" />

  # Onyx

  **High-Performance Desktop Disk Space Analyzer & System Cleaner**  
  *Native Multi-Threaded Rust Engine & Obsidian Bento UI for Windows, Linux & macOS*

  [![Release](https://img.shields.io/badge/Release-v1.2.0-10B981?style=flat-square)](https://github.com/ThatPawsAtYou/onyx/releases/latest)
  [![Tauri v2](https://img.shields.io/badge/Tauri-v2.0-FFC131?style=flat-square&logo=tauri&logoColor=white)](https://v2.tauri.app/)
  [![Rust](https://img.shields.io/badge/Rust-1.77%2B-000000?style=flat-square&logo=rust&logoColor=white)](https://www.rust-lang.org/)
  [![React](https://img.shields.io/badge/React-18-149ECA?style=flat-square&logo=react&logoColor=white)](https://react.dev/)
  [![Platform](https://img.shields.io/badge/Platform-Windows%20%7C%20Linux%20%7C%20macOS-zinc?style=flat-square)](#downloads--releases)
  [![License: MIT](https://img.shields.io/badge/License-MIT-10B981?style=flat-square)](./LICENSE)
</div>

---

<div align="center">
  <img src="./docs/screenshots/01-overview-dashboard.png" alt="Onyx v1.2.0 Overview Bento Dashboard" width="100%" />
</div>

---

## Screenshots

| Space Lens — Treemap & Storage Diff | Installed Apps & Orphaned Leftover Hunter |
| :---: | :---: |
| <img src="./docs/screenshots/02-space-lens-treemap.png" alt="Space Lens Directory Treemap and Storage Diff" width="100%" /> | <img src="./docs/screenshots/07-apps-and-leftovers.png" alt="Installed Apps and Orphaned Leftover Hunter" width="100%" /> |
| **Smart Duplicate Finder (`SHA-256`)** | **Analytics & Cleanup Audit Log** |
| <img src="./docs/screenshots/03-duplicate-finder.png" alt="Smart SHA-256 Duplicate Finder" width="100%" /> | <img src="./docs/screenshots/04-analytics-audit-log.png" alt="File Extensions Analytics and Cleanup Audit Log" width="100%" /> |
| **Command Palette (`Ctrl+K` / `⌘K`)** | **Built-In Russian (`RU`) Localization** |
| <img src="./docs/screenshots/05-command-palette.png" alt="Command Palette Quick Search" width="100%" /> | <img src="./docs/screenshots/06-russian-localization.png" alt="Onyx Russian Localization" width="100%" /> |

---

## Overview

**Onyx** is a fast, native, cross-platform desktop utility for analyzing disk usage, tracking folder growth over time, hunting orphaned application leftovers, and safely reclaiming gigabytes of wasted storage. Engineered at the intersection of systems-level **Rust** performance and modern **Framer / Linear / Raycast** dark-mode craft, Onyx replaces cluttered legacy file tables with an interactive **Bento Grid** canvas (`#050505`), tactile spring animations, and work-stealing parallel filesystem traversal (`jwalk` + `rayon` + `walkdir` + `sha2`).

Onyx runs **100% locally** against real operating system telemetry with zero external network calls, zero ads, and strict OS Recycle Bin / Trash + Protected Whitelist guardrails. Out of the box, the interface defaults to **English (`EN`)** and includes a one-click in-app language toggle for **Russian (`RU`)**.

---

## What's New in `v1.2.0`

1. **System Health Score & Smart Recommendations (`Health Engine`):** New **Health Score Card (0–100)** pinned to the Overview dashboard with orbital gauge, grade badge (`Excellent` → `Critical`), trend indicator and up to 6 contextual recommendation cards. Heuristics penalize disk pressure (>85% → −15), stale cache (>2 GB → −12), aging `Downloads` shelf, empty-folder clutter and RAM pressure — all computed locally in <150 ms via capped `dir_size_limited` probes and lock-free progress telemetry.
2. **Empty Folders & Zero-Byte Files Hunter (`empty.rs`):** Iterative DFS scanner (`MAX_DEPTH=8`, `MAX_ENTRIES=15k`) with NTFS reparse / symlink guards and whitelist awareness. New **Empty Folders View** (`FolderX`) lists pure-empty directories + zero-byte files depth-sorted (deepest leaves first), with live path filter, bulk-select guard (protected items disabled) and direct `empty_folders` trash routing.
3. **Downloads Shelf — Stale Installer Radar (`downloads.rs`):** Scans `~/Downloads` (Windows `USERPROFILE/Downloads` fallback) for files older than `7d / 30d / 90d`, auto-categorizes *Installers / Archives / Media / Disk Images*, surfaces `staleBytes` + `staleCount` KPIs and provides category pills, instant search and bulk-trash. Caps at 150 actionable items sorted by size descending with 50 MB large-file inclusion heuristic.
4. **Startup & Background Impact Analyzer (`startup.rs`):** Enumerates Linux `.config/autostart` (`*.desktop`), `systemd --user` services and Windows `HKCU/HKLM\…\Run` registry entries (Win32 API). Heuristic impact scoring (`spotify/discord` → high 85, `steam` → medium 60, `update/helper` → low 25) with `enabled` flag from `Hidden` / `X-GNOME-Autostart-enabled`, dedup and impact-descending sort. New **Startup View** (`Rocket`) with high-impact badges and OS guidance.
5. **Scheduled Auto-Clean & Retention Policies (`scheduler.rs`):** Persistent `scheduler_config.json` (`%LOCALAPPDATA%\Onyx` / `~/.config/onyx`) stores `enabled`, `interval` (`daily/weekly/monthly`), `retain_days` (1–365), per-category toggles (`autoCleanCache`, `autoCleanTemp`, `autoCleanDownloads`, `autoEmptyFolders`) and cumulative `totalAutoRuns` / `totalAutoFreedBytes` with recomputed `nextRunUnix`. Settings modal now exposes live `Switch` toggles, interval `select` and retention spinner with optimistic `updateSchedulerConfig`.
6. **Extended Cache Coverage (+15 new targets):** `scan_system_cache` now includes **Microsoft Teams, Zoom, Notion, Obsidian, JetBrains IDEs (Linux + Windows), Unity Editor Cache, Unreal Derived Data Cache, EA Desktop, Ubisoft Connect, Firefox Linux profiles, Chrome GPUCache (Linux), Edge Linux cache, Windows Update Download cache, Prefetch, Journal/Coredump** with adaptive category mapping (`dev_cache` / `browser_cache` / `app_cache`) and 32 total specs deduped via `HashSet`.
7. **Performance & UX Polish:**
   - **Zero-Allocation Hot-Path:** `Large Files` & `Extension` scanners reuse `&OsStr` slice inspection with 16-byte stack lowercasing buffers — saving ~2.1 M allocations on 500 k-file volumes; `downloads` & `empty` use bounded stack buffers + `BinaryHeap` top-K collectors.
   - **Rayon Thread-Pool Tuning:** Health probe caps at 5 000 entries / 2-depth for <150 ms estimation; `jwalk` + `rayon` dual-level fan-out in `spacelens.rs` eliminates thread-pool starvation on `C:\Users`.
   - **Frontend Virtualization:** New views use `motion.layout` + `max-h-[520px]` windowed scroll containers; `HealthScoreCard` memoizes SVG `strokeDashoffset` spring animation; `BentoCard` caches `DOMRect` to avoid `getBoundingClientRect` reflows; Vite vendor chunk split (`motion-vendor` / `ui-vendor`, `index-*.js` ~42 KB gzipped).
   - **Safety & i18n:** `safety::is_safe_deletion_path` caches canonical whitelist keys in-memory; full `ru` / `en` dictionaries for 4 new views + scheduler strings.

> **Previous release:** See [`CHANGELOG.md`](./CHANGELOG.md) for `v1.1.0` (Storage Snapshots & Diff, GPU/Messenger cache expansion, Leftovers Hunter, Whitelist, Explorer Integration, WSL2 VHDX detector) and prior.

---

## Core Capabilities

### 1. Modular Bento Overview Dashboard
- **Health Score (`HealthScoreCard` — NEW in v1.2.0):** Orbital 0–100 gauge with trend icon, reclaimable-bytes pill and up to 4 ranked recommendation cards (disk-critical / cache-bloated / stale-downloads / empty-folders) linking directly to Space Lens / Downloads / Empty views.
- **Drives & Storage (`StorageGaugeCard`):** Orbital circular capacity gauge, instant partition switcher (`C:\`, `D:\`, `/`, removable NVMe/USB drives), multi-segment usage breakdown bar, and live **RAM**, **CPU load**, and **OS uptime** telemetry.
- **Dev & Game Junk Cleaner (`DevJunkCard`):** Parallel scanner targeting heavy build and game redistributable artifacts:
  - `node_modules` (Node.js / npm / pnpm / Bun)
  - `target` (Rust / Cargo — validated against `Cargo.toml`)
  - `.venv`, `venv`, `__pycache__`, `.pytest_cache`, `.ruff_cache` (Python)
  - `Docker` build caches, `.gradle`, `Pods` (CocoaPods), `DerivedData`, `.next`, `.turbo`
  - `_CommonRedist` / `Redist` (Steam / Epic duplicate DirectX & VC++ installers)
  - Includes a **Smart Project Age Filter** (*Any age*, *Older > 7d*, *Older > 30d*) and `.onyxignore` support.
- **System, Gaming & GPU Cache (`SystemCacheCard`):** Category filter tabs (*All*, *GPU & Gaming*, *Apps & Chat*, *Browsers & OS*), granular `Radix Switch` toggles, and an animated **Purge** module tracking reclaimed gigabytes — now with 32 cache specs incl. Teams/Zoom/Notion/Unity/Unreal.
- **Large Files & Virtual Disks (`LargeFilesCard`):** High-volume file radar (`> 1 GB`, `> 500 MB`, `> 100 MB`, `> 10 MB`) with `useDeferredValue` instant search and WSL2/Docker `.vhdx` compaction guidance.

### 2. Space Lens — Interactive Directory Treemap & Storage Diff
- Visual proportional folder footprint map inspired by WizTree and DaisyDisk, enhanced with **Storage Diff** delta tracking (`+Δ` / `-Δ` bytes since last snapshot).
- Click any folder tile to drill deeper, right-click for quick actions, protect sensitive directories with one click, or switch across physical drives (`C:\`, `D:\`, `/`).

### 3. Smart Duplicate Finder (`SHA-256`)
- Three-stage parallel cryptographic pipeline (`jwalk` + `rayon` + `sha2`) using 128 KB stack buffers:
  1. Exact byte-size clustering (skipping NTFS junctions and unpinned OneDrive/iCloud cloud-only stubs).
  2. Fast 16 KB edge signature pre-hash (first 8 KB + last 8 KB).
  3. Full **SHA-256** verification to guarantee zero false positives.

### 4. Empty Folders, Downloads & Startup (NEW in v1.2.0)
- **Empty Folders Hunter:** Depth-first empty-dir + zero-byte finder with depth-descending safe-delete ordering and whitelist guard.
- **Downloads Shelf:** Stale-installer radar with age threshold (`7d/30d/90d`), category filters and bulk-trash.
- **Startup Analyzer:** Autostart inventory (`desktop`, `systemd`, Windows `Run` registry) with impact scoring and enabled/disabled badges.

### 5. Installed Apps & Orphaned Leftover Hunter
- Inspects installed desktop software, highlights orphaned `AppData` / `~/.config` remnants from uninstalled applications with confidence scoring, and routes selected leftovers safely to the OS Recycle Bin.

### 6. Scheduled Auto-Clean (NEW in v1.2.0)
- Configure `daily / weekly / monthly` auto-clean with `retain_days` retention policy and per-category toggles directly in **Settings**. Persists to `scheduler_config.json` with `lastRun` / `nextRun` timestamps and lifetime freed-bytes counter.

### 7. Analytics, Cleanup Audit Log & Native Report Export
- **File Extensions Footprint:** Zero-allocation extension aggregator ranking disk usage across `.vhdx`, `.mp4`, `.rlib`, `.so`, `.zip`, `.gguf`, `.exe`, and more.
- **Persistent Cleanup Audit Log & Export:** Records every cleanup batch (`cleanup_history.json`) and exports full **Markdown (`.md`)** or **JSON (`.json`)** audit reports directly to `Downloads`.

---

## Safety Architecture (`safety.rs` + `whitelist.rs`)

Onyx is engineered around **Zero Destructive Surprise**:
1. **Kernel & System Path Guardrails:** Normalizes Windows verbatim prefixes (`\\?\`) and blocks deletion of filesystem roots (`C:\`, `D:\`, `/`), user home roots, and critical OS directories (`C:\Windows`, `C:\Program Files`, `C:\ProgramData`, `C:\Recovery`, `$Recycle.Bin`, `/usr`, `/etc`, `/bin`, `/boot`, `/proc`, `/sys`, `/dev`, `/System`).
2. **User Protected Whitelist & `.onyxignore`:** User-pinned paths (`protected_paths.json`) and directories containing `.onyxignore` are enforced in both the UI and the Rust deletion engine (`cleaner.rs`).
3. **OS Recycle Bin First:** Deletions route through the native OS Recycle Bin (COM `IFileOperation` + `SHFileOperationW` with `FOF_ALLOWUNDO` on Windows; `trash` crate on Linux/macOS).
4. **Virtual Disk & Session Safety:** Messenger cleaners target media/GPU cache subdirectories only (never session tokens or saved games), and `.vhdx` virtual disks offer non-destructive compaction commands instead of trash buttons.

---

## Downloads & Releases

Download pre-built **`v1.2.0`** native binaries for **Windows (x64)** and **Linux (x86_64)** from [**GitHub Releases (`v1.2.0`)**](https://github.com/ThatPawsAtYou/onyx/releases/latest) or directly from [`./releases/`](./releases/):

| Platform | Artifact | Format | Description |
| :--- | :--- | :--- | :--- |
| **Windows 10/11 (x64)** | [`Onyx_1.2.0_x64-setup.exe`](https://github.com/ThatPawsAtYou/onyx/releases/latest) | NSIS Installer (`.exe`) | Native desktop installer with Start Menu / Desktop shortcuts & uninstaller |
| **Windows 10/11 (x64)** | [`onyx.exe`](https://github.com/ThatPawsAtYou/onyx/releases/latest) | Portable Native GUI (`.exe`) | Standalone single-file native Win32 + WebView2 desktop executable |
| **Linux (Debian / Ubuntu)** | [`Onyx_1.2.0_amd64.deb`](https://github.com/ThatPawsAtYou/onyx/releases/latest) | Debian Package (`.deb`) | Install via `sudo apt install ./Onyx_1.2.0_amd64.deb` |
| **Linux (x86_64)** | [`onyx-linux-x86_64`](https://github.com/ThatPawsAtYou/onyx/releases/latest) | Native ELF Binary | Direct execution: `chmod +x onyx-linux-x86_64 && ./onyx-linux-x86_64` |

SHA-256 checksums for all binaries are published in [`releases/SHA256SUMS.txt`](./releases/SHA256SUMS.txt).

---

## Building from Source

```bash
# 1. Clone the repository & install frontend dependencies
git clone https://github.com/ThatPawsAtYou/onyx.git
cd onyx
npm install

# 2. Launch native Tauri v2 desktop window in development mode
npm run tauri:dev

# 3. Build optimized native installers for your OS
npm run tauri:build

# 4. Run Rust safety, Storage Diff snapshot & Whitelist unit tests
cargo test --manifest-path src-tauri/Cargo.toml --lib
```

---

## Project Structure

```text
onyx/
├── .github/
│   ├── ISSUE_TEMPLATE/            # Bug report & feature request templates
│   ├── PULL_REQUEST_TEMPLATE.md   # PR verification checklist
│   └── workflows/
│       ├── ci.yml                 # Continuous Integration (TS build + Rust tests)
│       └── release.yml            # Multi-OS Tauri v2 release matrix (Win/Linux/macOS)
├── docs/
│   ├── onyx-dashboard.png         # Main Hero UI screenshot (v1.2.0)
│   ├── social-preview.png         # 1280x640 GitHub Social Preview banner (v1.2.0)
│   └── screenshots/               # Full Retina feature gallery (01–07)
├── public/
│   └── onyx-icon.svg              # Official Onyx crystal squircle icon
├── releases/                      # Pre-built Windows (.exe) & Linux (.deb) binaries
├── src/                           # React 18 + TypeScript + Tailwind + Framer Motion
│   ├── components/
│   │   ├── OnyxBrandIcon.tsx      # Official faceted Onyx crystal app icon
│   │   ├── BentoCard.tsx          # Memoized spotlight-tracked Bento surface
│   │   ├── ContextMenu.tsx        # Custom Obsidian right-click context menu
│   │   ├── ScanProgressBar.tsx    # Live cancellable scan progress bar
│   │   ├── StorageGaugeCard.tsx   # Drives, partitions, RAM, CPU & Space Lens link
│   │   ├── DevJunkCard.tsx        # Dev & Game Redist cleaner + age filter
│   │   ├── SystemCacheCard.tsx    # OS, GPU shader & Messenger cache cleaner
│   │   ├── LargeFilesCard.tsx     # Large file inspector + WSL2 VHDX detector
│   │   ├── HealthScoreCard.tsx    # NEW v1.2.0 — 0–100 health grade & recommendations
│   │   ├── SpaceLensView.tsx      # Interactive treemap + Storage Diff snapshots
│   │   ├── DuplicatesView.tsx     # 3-stage SHA-256 duplicate finder
│   │   ├── AppsAndLeftoversView.tsx # Installed apps & orphaned leftover hunter
│   │   ├── EmptyFoldersView.tsx   # NEW v1.2.0 — Empty dirs & zero-byte hunter
│   │   ├── DownloadsView.tsx      # NEW v1.2.0 — Stale downloads shelf
│   │   ├── StartupAppsView.tsx    # NEW v1.2.0 — Startup impact analyzer
│   │   ├── AnalyticsAndHistoryView.tsx # File extensions chart, audit log & export
│   │   ├── CommandPaletteModal.tsx     # Ctrl+K / ⌘K quick command launcher
│   │   └── SettingsAndFolderModal.tsx  # Explorer integration, Whitelist, Scheduler & scan root
│   ├── lib/
│   │   ├── bridge.ts              # 32-command Tauri v2 IPC / native Rust RPC bridge
│   │   ├── format.ts              # Byte, uptime, score & timestamp helpers
│   │   └── i18n.ts                # Complete English (default) & Russian dictionaries
│   ├── types/onyx.ts              # Strict Rust <-> TypeScript data contracts (v1.2.0: Health, Empty, Downloads, Startup, Scheduler)
│   └── App.tsx                    # 9-view router (dashboard, health, spacelens, duplicates, empty, downloads, startup, apps, analytics)
└── src-tauri/                     # Rust + Tauri v2 native backend
    ├── capabilities/default.json  # Tauri v2 security capability permissions
    ├── icons/                     # Multi-platform icons (.ico, .icns, .png)
    ├── src/
    │   ├── main.rs                # Native entry point (windows_subsystem = "windows")
    │   ├── lib.rs                 # 32 async #[tauri::command] handlers
    │   ├── models.rs              # Serializable telemetry, diff, health & scheduler structs
    │   ├── progress.rs            # Lock-free AtomicU64/AtomicBool scan cancellation
    │   ├── whitelist.rs           # Protected paths whitelist & .onyxignore engine
    │   ├── snapshots.rs           # Storage Diff baseline persistence & delta math
    │   ├── apps.rs                # Registry/Desktop app inventory, leftovers & Explorer menu
    │   ├── safety.rs              # Verbatim path normalizer + system path guards
    │   ├── scanner.rs             # Parallel disk, dev/game, GPU/app cache & VHDX engine (32 cache specs)
    │   ├── spacelens.rs           # Rayon work-stealing folder profiler & extension stats
    │   ├── duplicates.rs          # 3-stage parallel SHA-256 duplicate detector
    │   ├── history.rs             # Persistent JSON cleanup history log
    │   ├── cleaner.rs             # Dual-engine Recycle Bin / Trash & Explorer reveal
    │   ├── health.rs              # NEW v1.2.0 — 0–100 health scoring & recommendations
    │   ├── empty.rs               # NEW v1.2.0 — Empty folders & zero-byte DFS hunter
    │   ├── downloads.rs           # NEW v1.2.0 — Stale downloads categorization
    │   ├── startup.rs             # NEW v1.2.0 — Autostart enumeration & impact scoring
    │   └── scheduler.rs           # NEW v1.2.0 — Persistent scheduler config & retention
    ├── Cargo.toml
    └── tauri.conf.json
```

---

## License

Released under the [MIT License](./LICENSE).
