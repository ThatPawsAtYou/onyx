# Security Policy

Because **Onyx** inspects and cleans filesystem directories, user data safety is our highest architectural priority.

## Supported Versions

| Version | Supported |
| :--- | :--- |
| `1.2.x` | Yes (Active) |
| `1.1.x` | Security fixes only |
| `< 1.1.0` | Upgrade to `1.2.0` recommended |

## Built-In Safety Invariants

1. **System Path Guardrails (`src-tauri/src/safety.rs`):**
   - Deletion of drive roots (`C:\`, `D:\`, `/`) and top-level user home directories is strictly blocked.
   - Critical operating system directories on Windows (`C:\Windows`, `C:\Program Files`, `C:\Program Files (x86)`, `C:\ProgramData`, `C:\Recovery`, `$Recycle.Bin`, `System Volume Information`) and Unix/Linux/macOS (`/bin`, `/boot`, `/dev`, `/etc`, `/lib`, `/proc`, `/sbin`, `/sys`, `/usr`, `/System`, `/Applications`) are protected against modification, with narrowly-scoped allowlists strictly limited to verified regenerable launcher cache subdirectories.
   - Virtual disk images (`.vhdx`, `.vhd`, `.vmdk`, `.vdi`, `.qcow2`) are explicitly blocked from deletion at the backend safety layer to prevent accidental WSL2/Docker/VM filesystem loss.
   - Any path containing parent traversal segments (`..`) is rejected immediately.
2. **User Protected Whitelist & `.onyxignore` (`src-tauri/src/whitelist.rs`):**
   - User-pinned protected paths (`protected_paths.json`) and directories containing a `.onyxignore` marker file are enforced in both frontend selection logic and backend `cleaner::move_targets_to_trash`.
3. **OS Recycle Bin / Trash Routing (`src-tauri/src/cleaner.rs`):**
   - Windows builds invoke batched COM `IFileOperation` (`FOF_ALLOWUNDO | FOFX_RECYCLEONDELETE`) with per-item `SHFileOperationW` fallback to send items to the Windows Recycle Bin.
   - Linux and macOS builds use `trash::delete_all` / `trash::delete` (Freedesktop Trash / macOS Trash), removing only verified dangling symlinks directly when Trash metadata resolution does not apply.
4. **Non-Destructive Startup Toggling (`src-tauri/src/startup.rs`):**
   - Disabling login startup entries never deletes user executables or scripts — it updates per-user `StartupApproved\Run` state flags on Windows, `Hidden=true` in XDG `.desktop` entries on Linux, or `Disabled=true` in user `LaunchAgents` on macOS.
5. **Zero Network Telemetry:**
   - Onyx runs 100% offline/locally and never transmits file names, directory paths, or hardware identifiers over the network.

## Reporting a Vulnerability

If you discover a potential path-validation bypass or unsafe cache rule, please open a private **GitHub Security Advisory** under the repository's **Security** tab before disclosing details publicly.
