## Summary
-

## Safety & Verification Checklist
- [ ] Cleanup paths pass `safety::validate_safe_cleanup_path()` and `whitelist::is_path_protected()`
- [ ] No permanent `fs::remove_dir_all` / `fs::remove_file` added for user files (Recycle Bin / Trash only)
- [ ] Both English (`en`) and Russian (`ru`) translations updated in `src/lib/i18n.ts`
- [ ] `npm run build` and `cargo test` pass cleanly
