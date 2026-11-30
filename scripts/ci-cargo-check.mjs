#!/usr/bin/env node
import { spawnSync } from 'node:child_process';

const args = process.argv.slice(2);
const res = spawnSync('cargo', args, {
  cwd: 'src-tauri',
  encoding: 'utf8',
  maxBuffer: 64 * 1024 * 1024,
});

if (res.stderr) {
  process.stderr.write(res.stderr);
}

if (args.includes('--message-format=json') && res.stdout) {
  for (const line of res.stdout.split('\n')) {
    if (!line.trim()) continue;
    try {
      const msg = JSON.parse(line);
      if (msg.reason === 'compiler-message' && msg.message) {
        const m = msg.message;
        if (m.level === 'error' || m.level === 'warning') {
          const span = (m.spans && m.spans[0]) || null;
          const loc = span
            ? `file=src-tauri/${span.file_name.replace(/\\/g, '/')},line=${span.line_start}`
            : 'title=cargo';
          const text = String(m.rendered || m.message || '')
            .replace(/%/g, '%25')
            .replace(/\r/g, '')
            .replace(/\n/g, '%0A');
          const ghLevel = m.level === 'error' ? 'error' : 'warning';
          console.log(`::${ghLevel} ${loc}::${text}`);
        }
      }
    } catch {
      // ignore non-json lines
    }
  }
} else if (res.stdout) {
  process.stdout.write(res.stdout);
}

if (res.status !== 0 && res.stderr) {
  const errSnippet = res.stderr
    .slice(-1800)
    .replace(/%/g, '%25')
    .replace(/\r/g, '')
    .replace(/\n/g, '%0A');
  console.log(`::error title=cargo-stderr::${errSnippet}`);
}

process.exit(res.status ?? 1);
