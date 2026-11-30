# Contributing to Onyx

Thank you for your interest in contributing to **Onyx**! We aim to keep both the systems-level Rust codebase and the React Obsidian Bento interface fast, safe, and clean.

## Local Development Setup

1. Clone the repository:
   ```bash
   git clone https://github.com/ThatPawsAtYou/onyx.git
   cd onyx
   ```
2. Install frontend dependencies:
   ```bash
   npm install
   ```
3. Launch Onyx in native desktop development mode:
   ```bash
   npm run tauri:dev
   ```
   *(For browser-only UI development without compiling Tauri, run `npm run dev:rpc` in one terminal and `npm run dev` in another.)*

## Engineering Guidelines

- **Rust Backend (`src-tauri/`):**
  - Run `cargo fmt` and `cargo clippy --manifest-path src-tauri/Cargo.toml` before submitting changes.
  - Every file deletion path **must** pass `safety::validate_safe_cleanup_path` and `whitelist::is_path_protected`, and route through the batched OS Recycle Bin / Trash (`cleaner::move_targets_to_trash`).
  - Virtual disk images (`.vhdx`, `.vmdk`, `.qcow2`) and active user credentials/session stores must **never** be marked `reclaimable` for deletion.
  - Execute heavy filesystem I/O inside `tauri::async_runtime::spawn_blocking` and `rayon` thread pools while checking `progress::is_cancelled()` so the UI thread remains responsive at 60+ FPS and scans stop immediately on user request.
- **Frontend (`src/`):**
  - Maintain strict TypeScript compilation (`npm run typecheck` and `npm run build` must succeed with zero errors).
  - Follow the Obsidian Bento design language (`#050505` background, `border-white/10` hairline borders, `tabular-nums` for byte/percentage readouts, and `Framer Motion` spring interactions).
  - Add any new user-facing strings to both `en` (default) and `ru` dictionaries in `src/lib/i18n.ts`.

## Pull Request Checklist

- [ ] `npm run build` succeeds with zero TypeScript or Vite warnings/errors.
- [ ] `cargo test --manifest-path src-tauri/Cargo.toml --lib` passes all safety, duplicate hashing, startup, and snapshot unit tests.
- [ ] Both English (`EN`) and Russian (`RU`) translations are updated if UI text changed.
