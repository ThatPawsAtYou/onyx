# Changelog

All notable changes to **Onyx** will be documented in this file.

## [1.2.0] — 2026-11-30

### Added
- **AI Models, SDK Toolchains & Containers Analyzer (`AI & Hygiene` View / `ai.rs`):** New primary workspace tab and parallel Rust scanner (`scan_ai_storage`) surfacing disk usage across **Ollama (`~/.ollama/models`)**, **HuggingFace Hub**, **LM Studio**, **GPT4All**, **PyTorch / Torch Hub**, **OpenAI Whisper**, **Codeium / Windsurf**, **Playwright (`ms-playwright`)**, **Cypress**, **Puppeteer**, **Cargo (`registry` & `git`)**, **pnpm Store**, **Bun**, **Yarn Berry**, **Maven (`.m2`)**, **NuGet**, **Astral `uv`**, **Go (`pkg/mod`)**, **Conda (`pkgs`)**, **Docker / Podman** build caches, and **WSL2 / Docker `.vhdx`** virtual disks — distinguishing safe regenerable caches from re-downloadable model weights and read-only virtual disks.
- **Workspace Hygiene Scanner (`startup.rs`):** Detects stale incomplete downloads (`.crdownload`, `.part`, `.opdownload`, `.download`), crash dumps (`.dmp`, `.mdmp`, `core.*`), orphaned Windows Installer `.msp` patches, OS/editor clutter (`.DS_Store`, `Thumbs.db`, `.bak`, `.tmp`), and dangling broken symlinks (`scan_workspace_hygiene`).
- **Smart Storage Health Score & 1-Click Autopilot Sweep (`SmartHealthBanner.tsx`):** Computes a real-time `0–100` Storage Health Index (`A+` / `A` / `B` / `C`) on the Overview Dashboard and introduces a **1-Click Smart Autopilot** modal that previews and recycles 100% safe OS/GPU caches, inactive (`> 14d`) build artifacts, and safe SDK caches in one batch.
- **Startup & Autorun Manager (`AppsAndLeftoversView.tsx` / `startup.rs`):** Added a new **Startup & Autorun** sub-tab (`list_startup_items` & `toggle_startup_item`) supporting live non-elevated toggling of Windows Registry (`HKCU\...\Run` + `StartupApproved\Run`), Windows Startup Folder shortcuts, Linux `~/.config/autostart/*.desktop`, and macOS `~/Library/LaunchAgents/*.plist` entries with boot impact badges (`High` / `Medium` / `Low`).
- **Space Lens v2 — Radial Sunburst Ring & Multi-Select Batch Cleanup (`SpaceLensView.tsx` / `spacelens.rs`):**
  - Added an interactive **SVG Radial Sunburst Ring** mode alongside the Bento Treemap, raised visible directory node resolution from `30` to `64` (and extension breakdown to `24`), and added instant local node search filtering.
  - Added multi-node checkbox selection for **Batch Recycle Bin Cleanup** directly inside Space Lens, plus `Backspace` / `Alt+ArrowUp` keyboard navigation to parent folders.
- **Expanded Ecosystem & Cache Coverage (`scanner.rs`, `apps.rs`):**
  - Added `.nuxt`, `.svelte-kit`, `.astro`, `.angular`, `.parcel-cache`, `.vite`, `CMakeFiles`, `.mypy_cache`, `.terraform`, and `zig-cache`/`.zig-cache` to Dev Junk detection.
  - Added **Brave**, **Vivaldi**, **Opera**, **Cursor**, **Windsurf**, **JetBrains IDEs**, **Microsoft Teams**, **Zoom**, **CapCut**, and **OBS Studio** caches to System Cache cleaner.
  - Extended Windows Explorer `"Inspect in Onyx"` context menu registration (`apps.rs`) to cover physical **Drives** (`HKCU\Software\Classes\Drive\shell\OnyxInspect`) in addition to folders and folder backgrounds.
- **Keyboard Navigation & Hybrid Dev Tooling:** Added `Alt+1..6` global tab shortcuts, `Ctrl+R` / `⌘R` full rescan, global `ScanProgressBar` detection across sub-view scans, `scripts/dev-rpc-server.mjs` for web preview, and GitHub Actions CI/Release workflows (`.github/workflows/{ci,release}.yml`).
- **Full Bilingual Localization (`EN` / `RU`):** Added complete English and Russian translations for all `v1.2.0` views, badges, tooltips, and dialogs.

### Fixed
- **Steam / Battle.net Cache & `_CommonRedist` Cleanup Under `Program Files` (`safety.rs`):** Scoped `is_allowed_launcher_cache_subpath` so verified regenerable launcher caches (`steamapps/shadercache`, `steamapps/depotcache`, `steamapps/temp`, `_CommonRedist`, `ProgramData/Battle.net/Agent/Logs`, `ProgramData/NVIDIA Corporation/NV_Cache`) can be recycled safely while keeping `C:\Program Files`, `C:\Program Files (x86)`, and `C:\ProgramData` strictly protected against arbitrary deletion.
- **Backend Virtual Disk Deletion Guard (`safety.rs`):** Added a hard backend block preventing `.vhdx`, `.vhd`, `.vmdk`, `.vdi`, and `.qcow2` virtual disks from ever being passed to `cleaner::move_targets_to_trash` (e.g. via right-click context menu).
- **Filtered Cache Purge Accuracy (`SystemCacheCard.tsx`):** Fixed `SystemCacheCard` so clicking **Purge** while viewing a category filter tab (*GPU & Gaming*, *Apps & Chat*, *Browsers & OS*) purges only the active filtered items rather than all unfiltered items.
- **Duplicate View Whitelist Toggle Stability (`DuplicatesView.tsx`):** Decoupled `protectedSet` updates from `executeDuplicateScan` so toggling Shield protection on a file immediately updates selection state without re-running the entire filesystem duplicate scan.
- **Dangling Symlink Cleanup (`safety.rs`, `cleaner.rs`):** Replaced `Path::exists()` (which returns `false` on broken symlinks) with `fs::symlink_metadata` so dangling symlinks can be safely validated and removed.

### Performance Optimizations
- **Batched OS Recycle Bin Transactions (`cleaner.rs`):** Reworked `move_targets_to_trash` to submit all validated paths in a **single** Win32 `IFileOperation` COM batch on Windows and a single `trash::delete_all` batch on Linux/macOS (with automatic per-item fallback on partial failure), cutting multi-item cleanup latency by **10–25×**.
- **24 KB Tri-Window Pre-Hash & Reusable 256 KB Thread-Local Buffers (`duplicates.rs`):** Added middle-offset 8 KB sampling (`head 8 KB + mid 8 KB + tail 8 KB`) to eliminate pre-hash collisions on large media/ISO/container files, switched full SHA-256 hashing to zero-reallocation `256 KB` `thread_local!` buffers, and wired live progress/cancellation into Stage 2 & Stage 3 hashing.
- **Memoized `.onyxignore` & In-Memory JSON Caches (`whitelist.rs`, `snapshots.rs`, `history.rs`):** Added a 5-second directory-level `.onyxignore` cache and `OnceLock<Mutex<...>>` caches for Space Lens snapshots and cleanup history, eliminating redundant per-file `stat` syscalls and repeated disk JSON reads.
- **Zero-Reflow Cursor Spotlight (`BentoCard.tsx`) & Vendor Chunk Splitting (`vite.config.ts`):** Invalidated cached `DOMRect` bounds cleanly on `mouseleave` + `resize`/`scroll` and isolated `lucide-react` into its own cached vendor bundle chunk.

---

## [1.1.0] — 2026-11-26

### Added
- **Storage Snapshots & Diff Mode ("Where Did My Space Go?"):** Space Lens now captures compact directory snapshots (`space_snapshots.json`) and computes exact per-folder byte growth (`+Δ` in rose) and shrinkage (`-Δ` in emerald) since your last baseline, with **`Changed Only`** filtering and one-click **`Update Snapshot`** controls.
- **Game, GPU Shader & Messenger Cache Cleaner:** Expanded `scan_system_cache` and `scan_dev_junk` with safe, session-preserving targets for **DirectX (`D3DSCache`)**, **NVIDIA (`DXCache` / `GLCache`)**, **AMD (`DxCache`)**, **Mesa Shader Cache**, **Steam (`depotcache` / `shadercache`)**, **Epic Games**, **Battle.net**, **EA**, **Riot**, **Telegram Desktop** media cache, **Discord**, **Slack**, **Spotify**, **VS Code**, **Figma**, **Adobe Media Cache**, and duplicate **`_CommonRedist`** game redistributables, organized under quick category tabs (*All*, *GPU & Gaming*, *Apps & Chat*, *Browsers & OS*).
- **Installed Apps & Orphaned Leftover Hunter (`Apps & Leftovers`):** New primary workspace view enumerating installed software (`HKCU`/`HKLM` Windows Uninstall Registry on Windows; `.desktop`, Flatpak, and Snap apps on Linux) alongside an intelligent **Orphaned Leftover Hunter** that flags stale `AppData` / `~/.config` remnants from uninstalled apps with confidence scoring and Recycle Bin cleanup.
- **Protected Paths Whitelist & `.onyxignore`:** Added persistent user path protection (`protected_paths.json` via Settings, per-row Shield buttons, or Right-Click menu) plus automatic `.onyxignore` marker file detection — strictly enforced across both UI auto-selection and `cleaner::move_targets_to_trash`.
- **Windows Explorer `"Inspect in Onyx"`, Drag & Drop, Right-Click Menu & Live Stop:**
  - Per-user (`HKCU\Software\Classes\Directory\shell\OnyxInspect`) Windows Explorer folder context menu toggle requiring zero Administrator/UAC elevation, plus startup CLI target routing into Space Lens.
  - Native & HTML5 folder **Drag & Drop** overlay for instant Space Lens inspection.
  - Custom Obsidian **Right-Click Context Menu** across Space Lens, Dev Junk, Large Files, Duplicates, and Apps & Leftovers.
  - **Live Cancellable Scan Progress Bar** backed by lock-free `AtomicU64` / `AtomicBool` counters (`progress.rs`) with instant **`Stop`** cancellation.
- **WSL2 & Docker Virtual Disk (`.vhdx`) Detector:** Automatically flags bloated `.vhdx`, `.vhd`, `.vmdk`, `.vdi`, and `.qcow2` virtual disks in Large Files, hides destructive Trash buttons on virtual disks, and provides a one-click **`Copy Shrink Cmd`** button (`wsl --shutdown ; Optimize-VHD -Path "..." -Mode Full`).

### Performance Optimizations
- **Deadlock-Free Rayon Work-Stealing Space Lens:** Replaced nested `jwalk` inside `par_iter` with a 2-level `rayon::par_iter()` fan-out over sequential `WalkDir` workers (`spacelens.rs`), eliminating thread-pool starvation on massive trees like `C:\Users` while scaling cleanly across all CPU cores.
- **Zero-Allocation Hot-Path File Inspection:** Rewrote `scan_extension_stats` and `scan_large_files` to inspect `&OsStr` byte slices with stack ASCII lowercase buffers instead of allocating 2–3 heap `String`s per file, cutting millions of heap allocations on large volumes.
- **128 KB SHA-256 Hashing Buffers & Targeted Crate Optimization:** Doubled duplicate hashing stack read buffers to `128 KB` and enabled `[profile.release.package.{sha2,jwalk,walkdir,rayon}] opt-level = 3` while keeping `opt-level = "s"` binary compactness.
- **Zero-Layout-Thrash Bento Cards & Code-Split Bundle:** Memoized `BentoCard` with cached hover `DOMRect` coordinates (eliminating `getBoundingClientRect()` forced reflows on every `mousemove`), added `useDeferredValue` search filtering, and split Vite vendor chunks (`index-*.js` reduced to ~41 KB gzipped).

---

## [1.0.1] — 2026-11-25

### Fixed
- **Windows Recycle Bin `Win32 code 124` (`DE_INVALIDFILES`) Fix:** Normalized extended-length Windows verbatim paths (`\\?\C:\...`, `\\?\UNC\server\share`), `/` separators, and trailing directory backslashes before invoking Windows Shell APIs, resolving Recycle Bin errors when deleting directories and files across `C:\`, `D:\`, or custom drives.
- **Dual-Engine Windows Recycle Bin (`IFileOperation` + `SHFileOperationW`):** Upgraded Windows deletion to initialize STA COM per worker thread (`CoInitializeEx`), clear `FILE_ATTRIBUTE_READONLY` attributes that block Shell recycling, execute modern Vista+/Win11 `IFileOperation` (`FOF_ALLOWUNDO | FOFX_RECYCLEONDELETE | FOFX_EARLYFAILURE`), and fall back automatically to double-null-terminated `SHFileOperationW` (including `GetShortPathNameW` 8.3 fallback for paths exceeding `MAX_PATH`).
- **Windows Explorer "Reveal in Folder" Reliability:** Replaced `explorer.exe /select,"path"` command-line parsing quirks (which failed on `\\?\` prefixes or paths containing commas) with native Win32 Shell `SHOpenFolderAndSelectItems` + `ILCreateFromPathW`.
- **Native Audit Report Export in WebView2:** Added a native `export_audit_report` backend command that writes `.md` and `.json` storage reports directly to the user's `Downloads` folder (avoiding silent `blob:` download blocks in embedded WebView2 hosts) and shows the saved path.
- **Safety Path Guard Canonicalization:** Hardened `safety::is_safe_deletion_path` to compare normalized paths cleanly on Windows (`\\?\C:\Windows` vs `C:\Windows`) and protect critical directories such as `C:\ProgramData`, `C:\Recovery`, `$Recycle.Bin`, and `System Volume Information`.
- **Error Toast Styling:** Fixed error notification banner icon and layout so Recycle Bin or permission warnings render a rose `AlertTriangle` indicator with full message readability.

### Improved & Optimized
- **Instant Cleanup & Progressive Non-Blocking Scans:** `move_to_trash` now uses pre-scanned `expectedBytes` instead of re-walking multi-gigabyte `node_modules` / `target` trees prior to deletion, and overview cards render progressively as each parallel scanner finishes.
- **NTFS Junction & OneDrive Cloud-Placeholder Protection:** Skips NTFS reparse points (`FILE_ATTRIBUTE_REPARSE_POINT`) to prevent double-counting cycles and ignores unpinned OneDrive/iCloud cloud-only stubs (`FILE_ATTRIBUTE_RECALL_ON_DATA_ACCESS`) during SHA-256 duplicate hashing so cloud files are never hydrated unintentionally.
- **Accurate Live CPU Load Telemetry & Bounded Memory Heaps:** Persisted a stateful `sysinfo::System` instance for real CPU delta percentages and switched Large Files & Extension scanners to bounded `BinaryHeap` top-K collectors.
- **Multi-Drive Folder Picker & UI Polish:** Added instant drive pills (`C:\`, `D:\`, mounted volumes), `Up` button, and keyboard `Enter` navigation to the Scan Root modal, wired *Purge System Cache* in the Command Palette, and streamlined the application footer and header badges.

---

## [1.0.0] — 2026-11-25

### Added
- **Native Desktop Architecture:** Tauri v2 + multi-threaded Rust backend (`sysinfo`, `jwalk`, `rayon`, `sha2`, `trash` / Win32 Shell) paired with a native Win32 + WebView2 GUI window on Windows (`onyx.exe`) and WebKitGTK on Linux (`Onyx_1.0.0_amd64.deb`).
- **Obsidian Bento UI:** Dark-mode design system (`#050505`, `border-white/10`), cursor-tracked spotlight cards, `Framer Motion` spring physics, and offline-bundled `Geist Sans`, `Geist Mono`, and `Inter` fonts.
- **Storage Gauge Card:** Orbital disk usage indicator, physical partition switcher, multi-segment category bar, and live RAM, CPU load, and OS uptime telemetry.
- **Dev Junk Cleaner:** Parallel scanner for `node_modules`, Rust `target`, Python `.venv`/`__pycache__`, `Docker`, `.gradle`, `Pods`, `.next`, and `.turbo` with a smart project age filter (*Any age*, *Older > 7d*, *Older > 30d*).
- **System Cache Cleaner:** Safe detection and one-click animated **Purge** for OS `Temp` folders, browser caches, package manager tarballs, and crash logs.
- **Large Files Inspector:** High-volume file scanner (`> 1 GB`, `> 500 MB`, `> 100 MB`, `> 10 MB`) with category tabs and instant filename/path search.
- **Space Lens:** Interactive proportional folder treemap with subdirectory drill-down and breadcrumb navigation.
- **Smart Duplicate Finder (`SHA-256`):** Three-stage parallel duplicate detection (byte size → 8 KB edge hash → full SHA-256) with one-click *Smart Auto-Select Copies*.
- **Analytics & Cleanup Audit Log:** File extension storage breakdown, persistent local cleanup history (`cleanup_history.json`), and one-click Markdown (`.md`) / JSON (`.json`) storage audit export.
- **Command Palette (`Ctrl+K` / `⌘K`):** Keyboard-driven quick launcher across views, actions, and discovered disk items.
- **Bilingual Localization:** English (`EN`) enabled by default with instant in-app switching to Russian (`RU`).
