<div align="center">
  <img src="./public/onyx-icon.svg" alt="Onyx Logo" width="96" height="96" />

  # Onyx

  **High-Performance Desktop Disk Space Analyzer, AI/SDK Cache Cleaner & System Utility**  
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
  <img src="./docs/screenshots/01-overview-dashboard.png" alt="Onyx Overview Bento Dashboard" width="100%" />
</div>

---

## Screenshots

| Space Lens — Treemap, Sunburst & Storage Diff | Installed Apps, Startup Manager & Leftover Hunter |
| :---: | :---: |
| <img src="./docs/screenshots/02-space-lens-treemap.png" alt="Space Lens Directory Treemap and Storage Diff" width="100%" /> | <img src="./docs/screenshots/07-apps-and-leftovers.png" alt="Installed Apps and Orphaned Leftover Hunter" width="100%" /> |
| **Smart Duplicate Finder (`SHA-256`)** | **Analytics & Cleanup Audit Log** |
| <img src="./docs/screenshots/03-duplicate-finder.png" alt="Smart SHA-256 Duplicate Finder" width="100%" /> | <img src="./docs/screenshots/04-analytics-audit-log.png" alt="File Extensions Analytics and Cleanup Audit Log" width="100%" /> |
| **Command Palette (`Ctrl+K` / `⌘K`)** | **Built-In Russian (`RU`) Localization** |
| <img src="./docs/screenshots/05-command-palette.png" alt="Command Palette Quick Search" width="100%" /> | <img src="./docs/screenshots/06-russian-localization.png" alt="Onyx Russian Localization" width="100%" /> |

---

## Overview

**Onyx** is a fast, native, cross-platform desktop utility for analyzing disk usage, profiling local AI/LLM & developer toolchains, managing OS startup items, tracking folder growth over time, and safely reclaiming tens of gigabytes of wasted storage. Engineered at the intersection of systems-level **Rust** performance and modern **Framer / Linear / Raycast** dark-mode craft, Onyx replaces cluttered legacy file tables with an interactive **Obsidian Bento** canvas (`#050505`), tactile spring animations, and work-stealing parallel filesystem traversal (`jwalk` + `rayon` + `walkdir` + `sha2`).

Onyx runs **100% locally** against real operating system telemetry with zero external network calls, zero ads, and strict OS Recycle Bin / Trash + Protected Whitelist guardrails. Out of the box, the interface defaults to **English (`EN`)** and includes a one-click in-app language toggle for **Russian (`RU`)**.

---

## What's New in `v1.2.0`

1. **AI Models, SDK Toolchains & Workspace Hygiene (`AI & Hygiene` View):**
   - Dedicated primary workspace tab auditing multi-gigabyte local AI weights and developer stores: **Ollama (`~/.ollama/models`)**, **HuggingFace Hub**, **LM Studio**, **GPT4All**, **PyTorch / Torch Hub**, **Whisper**, **Codeium / Windsurf**, **Playwright (`ms-playwright`)**, **Cypress**, **Puppeteer**, **Cargo Registry/Git**, **pnpm Store**, **Bun**, **Yarn Berry**, **Maven (`.m2`)**, **NuGet**, **Astral `uv`**, **Go `pkg/mod`**, **Conda `pkgs`**, **Docker/Podman** build caches, and **WSL2/Docker `.vhdx`** virtual disks.
   - **Workspace Hygiene Scanner:** Hunts unfinished browser downloads (`.crdownload`, `.part`, `.opdownload`), crash dumps (`.dmp`), orphaned Windows Installer patches, `.DS_Store`/`Thumbs.db` clutter, and dangling broken symlinks.
2. **Smart Storage Health Score & 1-Click Autopilot Sweep (`SmartHealthBanner`):**
   - Computes a live **0–100 Storage Health Index** (`A+` / `A` / `B` / `C`) combining free volume headroom and reclaimable cache pressure.
   - Includes a **1-Click Smart Autopilot Sweep** review dialog that batches 100% safe OS/GPU/browser caches, inactive (>14d) build artifacts, and safe SDK caches into a single Recycle Bin transaction while leaving source code, logins, and active AI weights untouched.
3. **Startup & Autorun Manager (`Apps & Startup`):**
   - Enumerates and toggles login startup entries in real time across Windows Registry (`HKCU\...\Run` + `StartupApproved\Run` binary state), Windows Startup Folder (`.lnk` <-> `.lnk.onyx_disabled`), Linux XDG Autostart (`~/.config/autostart/*.desktop`), and macOS `LaunchAgents` — zero Administrator/UAC elevation required.
4. **Space Lens v2 — Interactive Radial Sunburst Ring + Multi-Select Batch Clean:**
   - Switch instantaneously between **Bento Treemap** and **SVG Radial Sunburst Ring** visualizations (`64` proportional nodes, `24` top file extensions), filter folders locally, select multiple directories/files for batched Recycle Bin cleanup, and navigate up via `Backspace` or `Alt+↑`.
5. **Engine Speed & Critical Safety Upgrades:**
   - **Batched Recycle Bin Transactions (`cleaner.rs`):** Sends up to thousands of paths in a **single** Win32 `IFileOperation` COM batch (Windows) or `trash::delete_all` call (Linux/macOS), making multi-item cleanups up to **10–25× faster** with automatic per-item fallback.
   - **Scoped Game/Launcher Cache Unblocking (`safety.rs`):** Fixed a `v1.1.0` edge case where Steam (`depotcache`/`shadercache`/`_CommonRedist`) and Battle.net caches inside `C:\Program Files (x86)` or `C:\ProgramData` were blocked by the blanket `Program Files` guard, while also adding explicit backend deletion protection for `.vhdx`/`.vmdk`/`.qcow2` virtual disks.
   - **Tri-Window 24 KB Pre-Hash + 256 KB Thread-Local SHA-256 (`duplicates.rs`):** Samples first 8 KB + **middle 8 KB** + last 8 KB (eliminating collisions on identically-sized ISO/video/VM containers) and hashes full files through reusable `256 KB` `thread_local!` buffers with live cancellation & progress reporting.
   - **Memoized `.onyxignore` & In-Memory State Caches (`whitelist.rs`, `snapshots.rs`, `history.rs`):** Eliminates redundant `stat` syscalls per file during deep scans and serves Space Lens snapshot diffs from memory in microseconds.

---

## Core Capabilities

### 1. Modular Bento Overview Dashboard
- **Smart Storage Health & Autopilot (`SmartHealthBanner`):** Live health score gauge, breakdown pills across Dev Artifacts, OS/GPU Caches, and AI/SDK Stores, plus one-click Autopilot preview & Recycle Bin sweep.
- **Drives & Storage (`StorageGaugeCard`):** Orbital circular capacity gauge, instant partition switcher (`C:\`, `D:\`, `/`, removable NVMe/USB drives), multi-segment usage breakdown bar, and live **RAM**, **CPU load**, and **OS uptime** telemetry.
- **Dev & Game Junk Cleaner (`DevJunkCard`):** Parallel scanner targeting heavy build and game redistributable artifacts (`node_modules`, Rust `target`, `.venv`/`__pycache__`/`.mypy_cache`, `.next`, `.nuxt`, `.svelte-kit`, `.astro`, `.angular`, `.vite`, `.parcel-cache`, `.turbo`, `CMakeFiles`, `.terraform`, `Zig`, `_CommonRedist`) with a **Smart Project Age Filter** (*Any age*, *Older > 7d*, *Older > 30d*) and `.onyxignore` support.
- **System, Gaming & GPU Cache (`SystemCacheCard`):** Safe cleanup for **DirectX (`D3DSCache`)**, **NVIDIA/AMD/Mesa** shader caches, **Steam / Epic / Battle.net / EA / Riot**, **Telegram / Discord / Slack / Teams / Zoom / CapCut / OBS / JetBrains / Cursor / Windsurf**, and **Chrome / Edge / Brave / Vivaldi / Opera / Firefox** caches.
- **Large Files & Virtual Disks (`LargeFilesCard`):** High-volume file radar (`> 1 GB`, `> 500 MB`, `> 100 MB`, `> 10 MB`) with `useDeferredValue` instant search and WSL2/Docker `.vhdx` compaction guidance.

### 2. Space Lens v2 — Treemap, Radial Sunburst & Storage Diff
- Visual proportional folder footprint map with instant **Treemap / Radial Sunburst** view switching, **Storage Diff** delta tracking (`+Δ` / `-Δ` bytes since baseline snapshot), local instant filter, and multi-select batch Recycle Bin cleanup.

### 3. AI & Hygiene — LLM Weights, Headless Browsers, SDK Stores & Clutter
- Dedicated visibility into modern developer storage hogs (`Ollama`, `HuggingFace`, `LM Studio`, `PyTorch`, `Playwright`, `Cypress`, `Cargo`, `pnpm`, `uv`, `Maven`, `NuGet`, `Docker/WSL2`) paired with a **Workspace Hygiene** scanner for `.crdownload`/`.part` partial downloads, `.dmp` crash dumps, and broken symlinks.

### 4. Smart Duplicate Finder (`SHA-256`)
- Three-stage parallel cryptographic pipeline (`jwalk` + `rayon` + `sha2`) using reusable `256 KB` thread-local buffers:
  1. Exact byte-size clustering (skipping NTFS junctions and unpinned OneDrive/iCloud cloud-only stubs).
  2. Fast **24 KB Tri-Window** signature pre-hash (first 8 KB + middle 8 KB + last 8 KB).
  3. Full **SHA-256** verification to guarantee zero false positives.

### 5. Installed Apps, Startup Manager & Orphaned Leftover Hunter
- Inspects installed desktop software, toggles login **Startup & Autorun** programs without elevation, highlights orphaned `AppData` / `~/.config` remnants from uninstalled applications, and surfaces Windows Explorer `"Inspect in Onyx"` integration (for both Folders and Drives).

### 6. Keyboard-First Workflow
- `Ctrl+K` / `⌘K` — Open **Command Palette** across views, actions, AI stores, dev projects, and large files.
- `Alt+1` … `Alt+6` — Jump directly between *Overview*, *Space Lens*, *AI & Hygiene*, *Duplicates*, *Apps & Startup*, and *Analytics*.
- `Ctrl+R` / `⌘R` — Trigger full parallel rescan.
- `Backspace` / `Alt+↑` — Navigate to parent directory in Space Lens.

---

## Safety Architecture (`safety.rs` + `whitelist.rs`)

Onyx is engineered around **Zero Destructive Surprise**:
1. **Kernel & System Path Guardrails:** Normalizes Windows verbatim prefixes (`\\?\`) and blocks deletion of filesystem roots (`C:\`, `D:\`, `/`), user home roots, and critical OS directories (`C:\Windows`, `C:\Program Files`, `C:\Program Files (x86)`, `C:\ProgramData`, `C:\Recovery`, `$Recycle.Bin`, `/usr`, `/etc`, `/bin`, `/boot`, `/proc`, `/sys`, `/dev`, `/System`), with narrowly-scoped exceptions strictly limited to verified regenerable launcher cache subdirectories.
2. **User Protected Whitelist & `.onyxignore`:** User-pinned paths (`protected_paths.json`) and directories containing `.onyxignore` are enforced in both the UI and the Rust deletion engine (`cleaner.rs`).
3. **Batched OS Recycle Bin First:** Deletions route through batched native OS Recycle Bin transactions (COM `IFileOperation` + `SHFileOperationW` fallback with `FOF_ALLOWUNDO` on Windows; `trash::delete_all` on Linux/macOS).
4. **Hard Virtual Disk Block & Session Safety:** `.vhdx`, `.vhd`, `.vmdk`, `.vdi`, and `.qcow2` virtual disks are rejected by `safety::is_safe_deletion_path` and offer non-destructive compaction commands instead; messenger cleaners target media/GPU cache subdirectories only.

---

## Downloads & Releases

Download native binaries for **Windows (x64)** and **Linux (x86_64)** from [**GitHub Releases**](https://github.com/ThatPawsAtYou/onyx/releases/latest) or build `v1.2.0` installers directly via `npm run tauri:build` / GitHub Actions (`release.yml`):

| Platform | Artifact | Format | Description |
| :--- | :--- | :--- | :--- |
| **Windows 10/11 (x64)** | `Onyx_1.2.0_x64-setup.exe` | NSIS Installer (`.exe`) | Native desktop installer with Start Menu / Desktop shortcuts & uninstaller |
| **Windows 10/11 (x64)** | `onyx.exe` | Portable Native GUI (`.exe`) | Standalone single-file native Win32 + WebView2 desktop executable |
| **Linux (Debian / Ubuntu)** | `Onyx_1.2.0_amd64.deb` | Debian Package (`.deb`) | Install via `sudo apt install ./Onyx_1.2.0_amd64.deb` |
| **Linux (x86_64)** | `onyx-linux-x86_64` | Native ELF Binary | Direct execution: `chmod +x onyx-linux-x86_64 && ./onyx-linux-x86_64` |

---

## Building from Source

```bash
# 1. Clone the repository & install frontend dependencies
git clone https://github.com/ThatPawsAtYou/onyx.git
cd onyx
npm install

# 2. Launch native Tauri v2 desktop window in development mode
npm run tauri:dev

# (Optional) Launch hybrid Web Preview + local Node RPC server
npm run dev:rpc &
npm run dev

# 3. Build optimized native installers for your OS
npm run tauri:build

# 4. Run Rust safety, Storage Diff, Duplicate & Startup unit tests
cargo test --manifest-path src-tauri/Cargo.toml --lib
```

---

## Project Structure

```text
onyx/
├── .github/
│   ├── ISSUE_TEMPLATE/               # Bug report & feature request templates
│   ├── PULL_REQUEST_TEMPLATE.md      # PR safety & i18n verification checklist
│   └── workflows/
│       ├── ci.yml                    # Continuous Integration (TS build + Rust tests)
│       └── release.yml               # Multi-OS Tauri v2 release matrix (Win/Linux)
├── docs/
│   ├── onyx-dashboard.png            # Main Hero UI screenshot
│   ├── social-preview.png            # 1280x640 GitHub Social Preview banner
│   └── screenshots/                  # Full Retina feature gallery (01–07)
├── public/
│   └── onyx-icon.svg                 # Official Onyx crystal squircle icon
├── scripts/
│   └── dev-rpc-server.mjs            # Hybrid web preview RPC server (127.0.0.1:4173)
├── src/                              # React 18 + TypeScript + Tailwind + Framer Motion
│   ├── components/
│   │   ├── OnyxBrandIcon.tsx         # Official faceted Onyx crystal app icon
│   │   ├── BentoCard.tsx             # Memoized spotlight-tracked Bento surface
│   │   ├── SmartHealthBanner.tsx     # Health Score (0–100) + 1-Click Autopilot Sweep
│   │   ├── ContextMenu.tsx           # Custom Obsidian right-click context menu
│   │   ├── ScanProgressBar.tsx       # Global live cancellable scan progress bar
│   │   ├── StorageGaugeCard.tsx      # Drives, partitions, RAM, CPU & Space Lens link
│   │   ├── DevJunkCard.tsx           # Dev & Game Redist cleaner + age filter
│   │   ├── SystemCacheCard.tsx       # OS, GPU shader & Messenger cache cleaner
│   │   ├── LargeFilesCard.tsx        # Large file inspector + WSL2 VHDX detector
│   │   ├── SpaceLensView.tsx         # Space Lens v2: Treemap + Sunburst + Diff + Batch Trash
│   │   ├── AiAndHygieneView.tsx      # AI/LLM weights, SDK stores & Workspace Hygiene
│   │   ├── DuplicatesView.tsx        # 3-stage Tri-Window SHA-256 duplicate finder
│   │   ├── AppsAndLeftoversView.tsx  # Installed apps, Startup Manager & leftover hunter
│   │   ├── AnalyticsAndHistoryView.tsx # File extensions chart, audit log & export
│   │   ├── CommandPaletteModal.tsx   # Ctrl+K / ⌘K quick command launcher
│   │   └── SettingsAndFolderModal.tsx# Explorer integration, Whitelist & scan root
│   ├── lib/
│   │   ├── bridge.ts                 # 29-command Tauri v2 IPC / hybrid RPC bridge
│   │   ├── format.ts                 # Byte & uptime formatting helpers
│   │   └── i18n.ts                   # Complete English (default) & Russian dictionaries
│   ├── types/onyx.ts                 # Strict Rust <-> TypeScript data contracts
│   └── App.tsx
└── src-tauri/                        # Rust + Tauri v2 native backend
    ├── capabilities/default.json     # Tauri v2 security capability permissions
    ├── icons/                        # Multi-platform icons (.ico, .icns, .png)
    ├── src/
    │   ├── main.rs                   # Native entry point (windows_subsystem = "windows")
    │   ├── lib.rs                    # 29 async #[tauri::command] handlers
    │   ├── models.rs                 # Serializable telemetry, AI, startup & diff structs
    │   ├── progress.rs               # Lock-free AtomicU64/AtomicBool scan cancellation
    │   ├── whitelist.rs              # Protected paths whitelist & memoized .onyxignore
    │   ├── snapshots.rs              # In-memory cached Storage Diff persistence
    │   ├── ai.rs                     # AI/LLM models, headless browsers, SDKs & containers
    │   ├── startup.rs                # Startup/Autorun manager & Workspace Hygiene scanner
    │   ├── apps.rs                   # Registry/Desktop apps, leftovers & Explorer menu
    │   ├── safety.rs                 # Verbatim normalizer, VHDX block & scoped cache rules
    │   ├── scanner.rs                # Parallel disk, dev/game, GPU/app cache & VHDX engine
    │   ├── spacelens.rs              # Rayon work-stealing folder profiler (64 nodes)
    │   ├── duplicates.rs             # Tri-Window 24 KB + 256 KB thread-local SHA-256 engine
    │   ├── history.rs                # In-memory cached persistent cleanup audit log
    │   └── cleaner.rs                # Batched COM IFileOperation / trash::delete_all engine
    ├── Cargo.toml
    └── tauri.conf.json
```

---

## License

Released under the [MIT License](./LICENSE).
