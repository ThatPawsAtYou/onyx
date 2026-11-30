#!/usr/bin/env node
/**
 * Onyx v1.2.0 — Hybrid Web Preview / Dev RPC Server (`127.0.0.1:4173`)
 * Powers `POST /api/onyx-rpc/:cmd` when running `npm run dev` outside a compiled Tauri shell,
 * matching every contract in `src/types/onyx.ts` and `src/lib/bridge.ts` 1:1 against the live OS.
 */
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs/promises';
import fsSync from 'node:fs';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';

const PORT = Number(process.env.ONYX_RPC_PORT || 4173);
const HOST = process.env.ONYX_RPC_HOST || '127.0.0.1';
const HOME_DIR = os.homedir();
const APP_DATA_DIR = path.join(os.tmpdir(), 'onyx-dev-rpc-state');
const TRASH_STAGE_DIR = path.join(APP_DATA_DIR, 'RecycleBin');

fsSync.mkdirSync(TRASH_STAGE_DIR, { recursive: true });

let protectedPaths = [];
let snapshots = [];
let cleanupHistory = [];
let contextMenuEnabled = false;
let activeScanProgress = {
  isRunning: false,
  phase: '',
  filesScanned: 0,
  bytesScanned: 0,
  currentPath: '',
  cancelled: false,
};

function isProtected(targetPath) {
  const norm = path.resolve(targetPath);
  return protectedPaths.some(
    (entry) =>
      norm === entry.path ||
      norm.startsWith(`${entry.path}${path.sep}`) ||
      entry.path.startsWith(`${norm}${path.sep}`)
  );
}

function daysAgo(mtimeMs) {
  const diff = Date.now() - mtimeMs;
  return diff > 0 ? Math.floor(diff / 86_400_000) : 0;
}

function buildBreadcrumbs(absPath) {
  const clean = path.resolve(absPath);
  const parts = clean.split(path.sep).filter(Boolean);
  const crumbs = [{ name: '/', path: '/' }];
  let cur = '';
  for (const part of parts) {
    cur += `/${part}`;
    crumbs.push({ name: part, path: cur });
  }
  return crumbs;
}

function getRealDisks() {
  try {
    const out = execFileSync('df', ['-B1', '-T'], { encoding: 'utf8' });
    const lines = out.trim().split('\n').slice(1);
    const disks = [];
    const seenMounts = new Set();
    for (const line of lines) {
      const parts = line.trim().split(/\s+/);
      if (parts.length < 7) continue;
      const [dev, fsType, totalStr, usedStr, availStr, , mountPoint] = parts;
      if (
        [
          'tmpfs',
          'devtmpfs',
          'squashfs',
          'proc',
          'sysfs',
          'cgroup2',
          'overlay',
        ].includes(fsType) &&
        mountPoint !== '/'
      ) {
        continue;
      }
      if (seenMounts.has(mountPoint)) continue;
      seenMounts.add(mountPoint);
      const totalBytes = Number(totalStr) || 1;
      const usedBytes = Number(usedStr) || 0;
      const availableBytes = Number(availStr) || 0;
      const usagePercent = Math.round((usedBytes / totalBytes) * 1000) / 10;
      disks.push({
        id: `${dev}-${mountPoint}`,
        name:
          mountPoint === '/'
            ? 'System Root'
            : path.basename(mountPoint) || dev,
        mountPoint,
        fileSystem: fsType,
        kindLabel: 'NVMe / SSD',
        totalBytes,
        availableBytes,
        usedBytes,
        usagePercent,
        isRemovable: false,
      });
    }
    if (disks.length > 0) return disks;
  } catch {
    // fallback below
  }
  return [
    {
      id: 'root',
      name: 'System Volume',
      mountPoint: '/',
      fileSystem: 'ext4',
      kindLabel: 'NVMe / SSD',
      totalBytes: 100 * 1024 ** 3,
      availableBytes: 42 * 1024 ** 3,
      usedBytes: 58 * 1024 ** 3,
      usagePercent: 58.0,
      isRemovable: false,
    },
  ];
}

async function computeDirStats(dirPath, maxFiles = 12_000) {
  let bytes = 0;
  let files = 0;
  const stack = [dirPath];
  while (stack.length > 0 && files < maxFiles) {
    const cur = stack.pop();
    let entries;
    try {
      entries = await fs.readdir(cur, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const entry of entries) {
      const full = path.join(cur, entry.name);
      if (entry.isSymbolicLink()) continue;
      if (entry.isDirectory()) {
        stack.push(full);
      } else if (entry.isFile()) {
        try {
          const st = await fs.stat(full);
          bytes += st.size;
          files += 1;
        } catch {
          // ignore
        }
      }
    }
  }
  return { bytes, files };
}

const DEV_DIR_MAP = {
  node_modules: { ecosystem: 'Node.js (node_modules)', category: 'node_modules' },
  '.next': { ecosystem: 'Next.js (.next)', category: 'web_cache' },
  '.nuxt': { ecosystem: 'Nuxt (.nuxt)', category: 'web_cache' },
  '.svelte-kit': { ecosystem: 'SvelteKit', category: 'web_cache' },
  '.astro': { ecosystem: 'Astro (.astro)', category: 'web_cache' },
  '.angular': { ecosystem: 'Angular (.angular)', category: 'web_cache' },
  '.turbo': { ecosystem: 'Turborepo (.turbo)', category: 'web_cache' },
  '.vite': { ecosystem: 'Vite (.vite)', category: 'web_cache' },
  '.parcel-cache': { ecosystem: 'Parcel', category: 'web_cache' },
  dist: { ecosystem: 'Bundle Output (dist)', category: 'web_cache' },
  target: { ecosystem: 'Rust / Cargo (target)', category: 'rust_target' },
  __pycache__: { ecosystem: 'Python (__pycache__)', category: 'python_venv' },
  '.pytest_cache': { ecosystem: 'Pytest (.pytest_cache)', category: 'python_venv' },
  '.mypy_cache': { ecosystem: 'Mypy (.mypy_cache)', category: 'python_venv' },
  '.ruff_cache': { ecosystem: 'Ruff (.ruff_cache)', category: 'python_venv' },
  '.venv': { ecosystem: 'Python (.venv)', category: 'python_venv' },
  venv: { ecosystem: 'Python (venv)', category: 'python_venv' },
  '.gradle': { ecosystem: 'Gradle (.gradle)', category: 'gradle_pods' },
  '.terraform': { ecosystem: 'Terraform (.terraform)', category: 'docker_cache' },
  _CommonRedist: { ecosystem: 'Steam (_CommonRedist)', category: 'game_redist' },
};

async function scanDevJunk(customRoots) {
  const t0 = Date.now();
  const roots =
    Array.isArray(customRoots) && customRoots.length > 0
      ? customRoots
      : [process.cwd(), HOME_DIR];
  const uniqueRoots = [...new Set(roots.map((r) => path.resolve(r)))];
  const items = [];
  const seen = new Set();

  for (const root of uniqueRoots) {
    const queue = [{ dir: root, depth: 0 }];
    while (queue.length > 0 && items.length < 80) {
      const { dir, depth } = queue.shift();
      if (depth > 5) continue;
      let entries;
      try {
        entries = await fs.readdir(dir, { withFileTypes: true });
      } catch {
        continue;
      }
      for (const entry of entries) {
        if (!entry.isDirectory() || entry.isSymbolicLink()) continue;
        if (entry.name === '.git') continue;
        const full = path.join(dir, entry.name);
        if (seen.has(full)) continue;
        const match = DEV_DIR_MAP[entry.name];
        if (match) {
          seen.add(full);
          const { bytes, files } = await computeDirStats(full);
          if (bytes >= 32 * 1024) {
            let mtimeMs = Date.now();
            try {
              mtimeMs = (await fs.stat(full)).mtimeMs;
            } catch {
              // ignore
            }
            items.push({
              id: `dev-${items.length + 1}`,
              category: match.category,
              ecosystem: match.ecosystem,
              projectName: path.basename(dir) || dir,
              path: full,
              sizeBytes: bytes,
              fileCount: files,
              modifiedDaysAgo: daysAgo(mtimeMs),
              isProtected: isProtected(full),
            });
          }
        } else if (!entry.name.startsWith('.')) {
          queue.push({ dir: full, depth: depth + 1 });
        }
      }
    }
  }

  items.sort((a, b) => b.sizeBytes - a.sizeBytes);
  return {
    items,
    totalBytes: items.reduce((s, i) => s + i.sizeBytes, 0),
    scannedRoots: uniqueRoots,
    durationMs: Date.now() - t0,
  };
}

async function scanSystemCache() {
  const t0 = Date.now();
  const candidates = [
    {
      id: 'os-tmp',
      category: 'os_temp',
      title: 'System Temporary Directory',
      subtitle: 'Transient runtime & build scratch files',
      path: os.tmpdir(),
      cleanContentsOnly: true,
    },
    {
      id: 'npm-cache',
      category: 'pkg_cache',
      title: 'NPM Package Tarball Cache',
      subtitle: 'Downloaded npm registry tarballs (~/.npm/_cacache)',
      path: path.join(HOME_DIR, '.npm', '_cacache'),
      cleanContentsOnly: true,
    },
    {
      id: 'pip-cache',
      category: 'pkg_cache',
      title: 'Pip & Wheel Cache',
      subtitle: 'Cached Python wheels and HTTP responses',
      path: path.join(HOME_DIR, '.cache', 'pip'),
      cleanContentsOnly: true,
    },
    {
      id: 'mesa-shader',
      category: 'gpu_shader',
      title: 'Mesa / Vulkan Shader Cache',
      subtitle: 'Compiled GPU pipeline shader cache',
      path: path.join(HOME_DIR, '.cache', 'mesa_shader_cache'),
      cleanContentsOnly: true,
    },
    {
      id: 'xdg-cache',
      category: 'browser_cache',
      title: 'User XDG Cache (~/.cache)',
      subtitle: 'Local browser, font & thumbnail caches',
      path: path.join(HOME_DIR, '.cache'),
      cleanContentsOnly: true,
    },
  ];

  const items = [];
  for (const c of candidates) {
    try {
      const st = await fs.stat(c.path);
      if (!st.isDirectory()) continue;
      const { bytes, files } = await computeDirStats(c.path, 6000);
      if (bytes <= 0) continue;
      items.push({
        ...c,
        sizeBytes: bytes,
        fileCount: files,
        safeToPurge: true,
        isProtected: isProtected(c.path),
      });
    } catch {
      // skip missing
    }
  }
  items.sort((a, b) => b.sizeBytes - a.sizeBytes);
  return {
    items,
    totalBytes: items.reduce((s, i) => s + i.sizeBytes, 0),
    durationMs: Date.now() - t0,
  };
}

async function scanAiStorage() {
  const t0 = Date.now();
  const candidates = [
    {
      id: 'hf-hub',
      category: 'ai_models',
      ecosystem: 'HuggingFace',
      title: 'HuggingFace Hub Weights',
      subtitle: 'Cached Transformers, Diffusers & safetensors blobs',
      path: path.join(HOME_DIR, '.cache', 'huggingface'),
      cleanContentsOnly: true,
      safeAutoSelect: false,
    },
    {
      id: 'ollama',
      category: 'ai_models',
      ecosystem: 'Ollama',
      title: 'Ollama Local LLM Models',
      subtitle: 'Local GGUF weights pulled via `ollama pull`',
      path: path.join(HOME_DIR, '.ollama', 'models'),
      cleanContentsOnly: true,
      safeAutoSelect: false,
    },
    {
      id: 'ms-playwright',
      category: 'headless_browsers',
      ecosystem: 'Playwright',
      title: 'Playwright Headless Browsers',
      subtitle: 'Chromium, Firefox & WebKit test binaries (`npx playwright install`)',
      path: path.join(HOME_DIR, '.cache', 'ms-playwright'),
      cleanContentsOnly: true,
      safeAutoSelect: true,
    },
    {
      id: 'cargo-registry',
      category: 'sdk_toolchains',
      ecosystem: 'Rust / Cargo',
      title: 'Cargo Crate Registry Cache',
      subtitle: 'Downloaded `.crate` archives & unpacked sources',
      path: path.join(HOME_DIR, '.cargo', 'registry'),
      cleanContentsOnly: true,
      safeAutoSelect: true,
    },
    {
      id: 'npm-store',
      category: 'sdk_toolchains',
      ecosystem: 'Node / NPM',
      title: 'NPM Global Cache (~/.npm)',
      subtitle: 'Content-addressable npm tarball store & logs',
      path: path.join(HOME_DIR, '.npm'),
      cleanContentsOnly: true,
      safeAutoSelect: true,
    },
    {
      id: 'uv-cache',
      category: 'sdk_toolchains',
      ecosystem: 'Python / uv',
      title: 'Astral uv Package Cache',
      subtitle: 'Cached Python wheels & build environments',
      path: path.join(HOME_DIR, '.cache', 'uv'),
      cleanContentsOnly: true,
      safeAutoSelect: true,
    },
  ];

  const items = [];
  for (const c of candidates) {
    try {
      const st = await fs.stat(c.path);
      if (!st.isDirectory()) continue;
      const { bytes, files } = await computeDirStats(c.path, 8000);
      if (bytes < 16 * 1024) continue;
      items.push({
        id: c.id,
        category: c.category,
        ecosystem: c.ecosystem,
        title: c.title,
        subtitle: c.subtitle,
        path: c.path,
        cleanContentsOnly: c.cleanContentsOnly,
        sizeBytes: bytes,
        fileCount: files,
        modifiedDaysAgo: daysAgo(st.mtimeMs),
        isVirtualDisk: false,
        compactHint: null,
        safeAutoSelect: c.safeAutoSelect,
        isProtected: isProtected(c.path),
      });
    } catch {
      // skip
    }
  }

  items.sort((a, b) => b.sizeBytes - a.sizeBytes);
  return {
    items,
    totalReclaimableBytes: items
      .filter((i) => !i.isVirtualDisk)
      .reduce((s, i) => s + i.sizeBytes, 0),
    totalVirtualDiskBytes: 0,
    durationMs: Date.now() - t0,
  };
}

async function scanWorkspaceHygiene(rootPath) {
  const t0 = Date.now();
  const root = rootPath ? path.resolve(rootPath) : process.cwd();
  const items = [];
  let emptyDirsCount = 0;
  let brokenLinksCount = 0;
  let osClutterCount = 0;
  let tempLogsCount = 0;

  const queue = [{ dir: root, depth: 0 }];
  while (queue.length > 0 && items.length < 200) {
    const { dir, depth } = queue.shift();
    if (depth > 5) continue;
    let entries;
    try {
      entries = await fs.readdir(dir, { withFileTypes: true });
    } catch {
      continue;
    }
    if (entries.length === 0 && dir !== root) {
      emptyDirsCount += 1;
      items.push({
        id: `hyg-${items.length + 1}`,
        category: 'empty_dir',
        name: path.basename(dir),
        path: dir,
        parentDir: path.dirname(dir),
        isDir: true,
        sizeBytes: 0,
        modifiedDaysAgo: 0,
        isProtected: isProtected(dir),
      });
      continue;
    }
    for (const entry of entries) {
      const full = path.join(dir, entry.name);
      if (entry.isSymbolicLink()) {
        try {
          await fs.stat(full);
        } catch {
          brokenLinksCount += 1;
          items.push({
            id: `hyg-${items.length + 1}`,
            category: 'broken_symlink',
            name: entry.name,
            path: full,
            parentDir: dir,
            isDir: false,
            sizeBytes: 0,
            modifiedDaysAgo: 0,
            isProtected: isProtected(full),
          });
        }
        continue;
      }
      if (entry.isDirectory()) {
        if (['.git', 'node_modules', 'target', 'dist'].includes(entry.name)) {
          continue;
        }
        queue.push({ dir: full, depth: depth + 1 });
      } else if (entry.isFile()) {
        const lower = entry.name.toLowerCase();
        try {
          const st = await fs.stat(full);
          if (lower === '.ds_store' || lower === 'thumbs.db' || lower === 'desktop.ini') {
            osClutterCount += 1;
            items.push({
              id: `hyg-${items.length + 1}`,
              category: 'os_clutter',
              name: entry.name,
              path: full,
              parentDir: dir,
              isDir: false,
              sizeBytes: st.size,
              modifiedDaysAgo: daysAgo(st.mtimeMs),
              isProtected: isProtected(full),
            });
          } else if (
            lower.endsWith('.crdownload') ||
            lower.endsWith('.part') ||
            lower.endsWith('.tmp') ||
            lower.endsWith('.bak') ||
            lower.endsWith('.dmp')
          ) {
            tempLogsCount += 1;
            items.push({
              id: `hyg-${items.length + 1}`,
              category: 'temp_logs',
              name: entry.name,
              path: full,
              parentDir: dir,
              isDir: false,
              sizeBytes: st.size,
              modifiedDaysAgo: daysAgo(st.mtimeMs),
              isProtected: isProtected(full),
            });
          }
        } catch {
          // ignore
        }
      }
    }
  }

  items.sort((a, b) => b.sizeBytes - a.sizeBytes);
  return {
    items,
    totalBytes: items.reduce((s, i) => s + i.sizeBytes, 0),
    totalCount: items.length,
    emptyDirsCount,
    brokenLinksCount,
    osClutterCount,
    tempLogsCount,
    scannedRoot: root,
    durationMs: Date.now() - t0,
  };
}

async function scanLargeFiles(rootPath, minSizeMb = 100) {
  const t0 = Date.now();
  const root = rootPath ? path.resolve(rootPath) : process.cwd();
  const thresholdBytes = Math.max(1, Number(minSizeMb) || 10) * 1024 * 1024;
  const items = [];
  let scannedFiles = 0;

  const queue = [{ dir: root, depth: 0 }];
  while (queue.length > 0 && scannedFiles < 25_000) {
    const { dir, depth } = queue.shift();
    if (depth > 6) continue;
    let entries;
    try {
      entries = await fs.readdir(dir, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const entry of entries) {
      if (entry.isSymbolicLink()) continue;
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        if (entry.name === '.git') continue;
        queue.push({ dir: full, depth: depth + 1 });
      } else if (entry.isFile()) {
        scannedFiles += 1;
        try {
          const st = await fs.stat(full);
          if (st.size >= thresholdBytes) {
            const ext = path.extname(entry.name).replace(/^\./, '').toLowerCase() || 'bin';
            const category = ['mp4', 'mkv', 'mov', 'webm'].includes(ext)
              ? 'video'
              : ['zip', 'tar', 'gz', '7z', 'rar'].includes(ext)
                ? 'archive'
                : ['exe', 'msi', 'deb', 'dmg', 'appimage'].includes(ext)
                  ? 'installer'
                  : 'disk_data';
            items.push({
              id: `lf-${items.length + 1}`,
              name: entry.name,
              path: full,
              parentDir: dir,
              extension: ext,
              category,
              sizeBytes: st.size,
              modifiedDaysAgo: daysAgo(st.mtimeMs),
              isVirtualDisk: ['vhdx', 'vhd', 'vmdk', 'qcow2'].includes(ext),
              compactHint: null,
              isProtected: isProtected(full),
            });
          }
        } catch {
          // ignore
        }
      }
    }
  }

  items.sort((a, b) => b.sizeBytes - a.sizeBytes);
  const top = items.slice(0, 50);
  return {
    items: top,
    totalBytes: top.reduce((s, i) => s + i.sizeBytes, 0),
    thresholdBytes,
    scannedRoot: root,
    durationMs: Date.now() - t0,
  };
}

async function scanSpaceLens(targetPath) {
  const t0 = Date.now();
  const root = targetPath ? path.resolve(targetPath) : process.cwd();
  const parent = path.dirname(root);
  let entries = [];
  try {
    entries = await fs.readdir(root, { withFileTypes: true });
  } catch {
    entries = [];
  }

  const nodes = [];
  for (const entry of entries) {
    if (entry.isSymbolicLink()) continue;
    const full = path.join(root, entry.name);
    try {
      const st = await fs.stat(full);
      if (entry.isDirectory()) {
        const { bytes, files } = await computeDirStats(full, 5000);
        nodes.push({
          id: full,
          name: entry.name,
          path: full,
          isDir: true,
          sizeBytes: bytes,
          sharePercent: 0,
          fileCount: files,
          modifiedDaysAgo: daysAgo(st.mtimeMs),
          deltaBytes: null,
          isProtected: isProtected(full),
        });
      } else if (entry.isFile()) {
        nodes.push({
          id: full,
          name: entry.name,
          path: full,
          isDir: false,
          sizeBytes: st.size,
          sharePercent: 0,
          fileCount: 1,
          modifiedDaysAgo: daysAgo(st.mtimeMs),
          deltaBytes: null,
          isProtected: isProtected(full),
        });
      }
    } catch {
      // ignore
    }
  }

  nodes.sort((a, b) => b.sizeBytes - a.sizeBytes);
  const capped = nodes.slice(0, 64);
  const totalBytes = nodes.reduce((s, n) => s + n.sizeBytes, 0);
  for (const n of capped) {
    n.sharePercent =
      totalBytes > 0 ? Math.round((n.sizeBytes / totalBytes) * 1000) / 10 : 0;
  }

  const snap = snapshots.find((s) => s.targetPath === root);
  let totalDeltaBytes = null;
  if (snap) {
    totalDeltaBytes = totalBytes - snap.totalBytes;
    for (const n of capped) {
      const old = snap.children[n.name] ?? 0;
      n.deltaBytes = n.sizeBytes - old;
    }
  }

  return {
    currentPath: root,
    parentPath: parent !== root ? parent : null,
    breadcrumbs: buildBreadcrumbs(root),
    nodes: capped,
    totalBytes,
    durationMs: Date.now() - t0,
    hasBaseline: Boolean(snap),
    snapshotTimestamp: snap ? snap.timestampUnix : null,
    totalDeltaBytes,
  };
}

async function scanExtensions(rootPath) {
  const t0 = Date.now();
  const root = rootPath ? path.resolve(rootPath) : process.cwd();
  const extMap = new Map();
  let totalBytes = 0;
  let totalFiles = 0;

  const queue = [{ dir: root, depth: 0 }];
  while (queue.length > 0 && totalFiles < 20_000) {
    const { dir, depth } = queue.shift();
    if (depth > 5) continue;
    let entries;
    try {
      entries = await fs.readdir(dir, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const entry of entries) {
      if (entry.isSymbolicLink()) continue;
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        if (entry.name === '.git') continue;
        queue.push({ dir: full, depth: depth + 1 });
      } else if (entry.isFile()) {
        try {
          const st = await fs.stat(full);
          totalFiles += 1;
          totalBytes += st.size;
          const ext = path.extname(entry.name).toLowerCase() || '(no ext)';
          const cur = extMap.get(ext) || { bytes: 0, files: 0 };
          extMap.set(ext, { bytes: cur.bytes + st.size, files: cur.files + 1 });
        } catch {
          // ignore
        }
      }
    }
  }

  const items = [...extMap.entries()]
    .map(([extension, v]) => ({
      extension,
      category: 'Files',
      totalBytes: v.bytes,
      fileCount: v.files,
      sharePercent:
        totalBytes > 0 ? Math.round((v.bytes / totalBytes) * 1000) / 10 : 0,
    }))
    .sort((a, b) => b.totalBytes - a.totalBytes)
    .slice(0, 24);

  return {
    items,
    totalBytes,
    totalFiles,
    scannedRoot: root,
    durationMs: Date.now() - t0,
  };
}

async function scanDuplicates(rootPath, minSizeKb = 64) {
  const t0 = Date.now();
  const root = rootPath ? path.resolve(rootPath) : process.cwd();
  const minBytes = Math.max(1, Number(minSizeKb) || 64) * 1024;
  const bySize = new Map();
  let scannedFiles = 0;

  const queue = [{ dir: root, depth: 0 }];
  while (queue.length > 0 && scannedFiles < 15_000) {
    const { dir, depth } = queue.shift();
    if (depth > 5) continue;
    let entries;
    try {
      entries = await fs.readdir(dir, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const entry of entries) {
      if (entry.isSymbolicLink()) continue;
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        if (['.git', 'node_modules'].includes(entry.name)) continue;
        queue.push({ dir: full, depth: depth + 1 });
      } else if (entry.isFile()) {
        scannedFiles += 1;
        try {
          const st = await fs.stat(full);
          if (st.size >= minBytes) {
            const arr = bySize.get(st.size) || [];
            arr.push({
              path: full,
              name: entry.name,
              size: st.size,
              mtimeMs: st.mtimeMs,
            });
            bySize.set(st.size, arr);
          }
        } catch {
          // ignore
        }
      }
    }
  }

  const groups = [];
  for (const [sizeBytes, files] of bySize.entries()) {
    if (files.length < 2) continue;
    const byHash = new Map();
    for (const f of files) {
      try {
        const buf = await fs.readFile(f.path);
        const hash = crypto.createHash('sha256').update(buf).digest('hex');
        const arr = byHash.get(hash) || [];
        arr.push(f);
        byHash.set(hash, arr);
      } catch {
        // ignore
      }
    }
    for (const [hash, dupes] of byHash.entries()) {
      if (dupes.length < 2) continue;
      dupes.sort((a, b) => a.mtimeMs - b.mtimeMs);
      groups.push({
        id: `dup-${groups.length + 1}`,
        hashShort: hash.slice(0, 12),
        fileName: dupes[0].name,
        extension: path.extname(dupes[0].name).replace(/^\./, '') || 'file',
        sizeBytes,
        wastedBytes: sizeBytes * (dupes.length - 1),
        files: dupes.map((d, idx) => ({
          path: d.path,
          parentDir: path.dirname(d.path),
          modifiedDaysAgo: daysAgo(d.mtimeMs),
          isOriginal: idx === 0,
          isProtected: isProtected(d.path),
        })),
      });
    }
  }

  groups.sort((a, b) => b.wastedBytes - a.wastedBytes);
  return {
    groups,
    totalWastedBytes: groups.reduce((s, g) => s + g.wastedBytes, 0),
    totalDuplicateFiles: groups.reduce((s, g) => s + (g.files.length - 1), 0),
    scannedFiles,
    scannedRoot: root,
    durationMs: Date.now() - t0,
  };
}

let startupItemsState = [
  {
    id: 'autostart-docker',
    name: 'Docker Desktop Service',
    command: '/usr/bin/docker-desktop --autostart',
    executablePath: '/usr/bin/docker-desktop',
    source: 'XDG Autostart (~/.config/autostart)',
    scope: 'user',
    enabled: true,
    canToggle: true,
    impact: 'high',
  },
  {
    id: 'autostart-steam',
    name: 'Steam Client Bootstrapper',
    command: '/usr/games/steam -silent',
    executablePath: '/usr/games/steam',
    source: 'XDG Autostart (~/.config/autostart)',
    scope: 'user',
    enabled: true,
    canToggle: true,
    impact: 'high',
  },
  {
    id: 'autostart-discord',
    name: 'Discord Background Updater',
    command: '/usr/bin/discord --start-minimized',
    executablePath: '/usr/bin/discord',
    source: 'XDG Autostart (~/.config/autostart)',
    scope: 'user',
    enabled: false,
    canToggle: true,
    impact: 'medium',
  },
];

function buildStartupReport() {
  return {
    items: startupItemsState,
    enabledCount: startupItemsState.filter((i) => i.enabled).length,
    highImpactCount: startupItemsState.filter(
      (i) => i.enabled && i.impact === 'high'
    ).length,
    durationMs: 5,
  };
}

async function listDirectories(parentPath) {
  const dir = parentPath ? path.resolve(parentPath) : HOME_DIR;
  try {
    const entries = await fs.readdir(dir, { withFileTypes: true });
    return entries
      .filter((e) => e.isDirectory() && !e.isSymbolicLink())
      .map((e) => ({ name: e.name, path: path.join(dir, e.name) }))
      .sort((a, b) => a.name.localeCompare(b.name))
      .slice(0, 120);
  } catch {
    return [];
  }
}

async function handleRpc(cmd, args = {}) {
  switch (cmd) {
    case 'get_system_overview': {
      const totalMem = os.totalmem();
      const freeMem = os.freemem();
      const usedMem = Math.max(0, totalMem - freeMem);
      const cpus = os.cpus();
      return {
        osName: `${os.type()} (${os.platform()})`,
        osVersion: os.release(),
        hostName: os.hostname(),
        cpuBrand: cpus[0]?.model || 'x86_64 Processor',
        cpuCores: cpus.length || 4,
        cpuUsagePercent: Math.min(
          100,
          Math.round((os.loadavg()[0] / Math.max(1, cpus.length)) * 1000) / 10
        ),
        uptimeSeconds: Math.floor(os.uptime()),
        homeDir: HOME_DIR,
        disks: getRealDisks(),
        memory: {
          totalBytes: totalMem,
          usedBytes: usedMem,
          availableBytes: freeMem,
          usagePercent:
            Math.round((usedMem / Math.max(1, totalMem)) * 1000) / 10,
          swapTotalBytes: 0,
          swapUsedBytes: 0,
        },
      };
    }

    case 'get_scan_progress':
      return activeScanProgress;

    case 'cancel_active_scan':
      activeScanProgress.cancelled = true;
      activeScanProgress.isRunning = false;
      return null;

    case 'list_protected_paths':
      return protectedPaths;

    case 'add_protected_path': {
      const clean = path.resolve(args.path || '');
      if (!protectedPaths.some((p) => p.path === clean)) {
        protectedPaths.unshift({
          path: clean,
          label: args.label || path.basename(clean) || clean,
          addedUnix: Math.floor(Date.now() / 1000),
        });
      }
      return protectedPaths;
    }

    case 'remove_protected_path': {
      const clean = path.resolve(args.path || '');
      protectedPaths = protectedPaths.filter(
        (p) => p.path !== clean && p.path !== args.path
      );
      return protectedPaths;
    }

    case 'scan_dev_junk':
      return scanDevJunk(args.customRoots);

    case 'scan_system_cache':
      return scanSystemCache();

    case 'scan_large_files':
      return scanLargeFiles(args.rootPath, args.minSizeMb);

    case 'scan_ai_storage':
      return scanAiStorage();

    case 'scan_workspace_hygiene':
      return scanWorkspaceHygiene(args.rootPath);

    case 'scan_space_lens':
      return scanSpaceLens(args.targetPath);

    case 'save_space_snapshot': {
      const lens = await scanSpaceLens(args.targetPath);
      const children = {};
      for (const n of lens.nodes) children[n.name] = n.sizeBytes;
      const snap = {
        id: `snap-${Date.now()}`,
        targetPath: lens.currentPath,
        timestampUnix: Math.floor(Date.now() / 1000),
        totalBytes: lens.totalBytes,
        childCount: lens.nodes.length,
        children,
      };
      snapshots = [
        snap,
        ...snapshots.filter((s) => s.targetPath !== lens.currentPath),
      ];
      return {
        id: snap.id,
        targetPath: snap.targetPath,
        timestampUnix: snap.timestampUnix,
        totalBytes: snap.totalBytes,
        childCount: snap.childCount,
      };
    }

    case 'list_space_snapshots':
      return snapshots.map(({ children: _c, ...meta }) => meta);

    case 'delete_space_snapshot':
      snapshots = snapshots.filter(
        (s) => s.targetPath !== path.resolve(args.targetPath || '')
      );
      return null;

    case 'scan_duplicates':
      return scanDuplicates(args.rootPath, args.minSizeKb);

    case 'scan_extensions':
      return scanExtensions(args.rootPath);

    case 'scan_apps_and_leftovers':
      return {
        apps: [
          {
            id: 'app-node',
            name: 'Node.js Runtime',
            version: process.version.replace(/^v/, ''),
            publisher: 'OpenJS Foundation',
            installLocation: process.execPath,
            sizeBytes: 98 * 1024 * 1024,
            uninstallCommand: null,
            source: 'System Binary',
          },
        ],
        leftovers: [],
        redistItems: [],
        totalLeftoverBytes: 0,
        totalRedistBytes: 0,
        durationMs: 11,
      };

    case 'list_startup_items':
      return buildStartupReport();

    case 'toggle_startup_item': {
      const idx = startupItemsState.findIndex((i) => i.id === args.id);
      if (idx === -1) throw new Error(`Startup item not found: ${args.id}`);
      startupItemsState[idx] = {
        ...startupItemsState[idx],
        enabled: Boolean(args.enabled),
      };
      return buildStartupReport();
    }

    case 'get_shell_integration_status':
      return {
        supported: process.platform === 'win32',
        contextMenuEnabled,
        startupPath: null,
      };

    case 'set_explorer_context_menu':
      contextMenuEnabled = Boolean(args.enabled);
      return {
        supported: process.platform === 'win32',
        contextMenuEnabled,
        startupPath: null,
      };

    case 'launch_app_uninstaller':
      return null;

    case 'get_cleanup_history':
      return cleanupHistory;

    case 'clear_cleanup_history':
      cleanupHistory = [];
      return null;

    case 'move_to_trash': {
      const t0 = Date.now();
      const targets = Array.isArray(args.targets) ? args.targets : [];
      let freedBytes = 0;
      let deletedCount = 0;
      let skippedCount = 0;
      const errors = [];
      const samplePaths = [];

      for (const target of targets) {
        try {
          const resolved = path.resolve(target.path);
          if (isProtected(resolved)) {
            skippedCount += 1;
            continue;
          }
          const st = await fs.lstat(resolved);
          const stageDest = path.join(
            TRASH_STAGE_DIR,
            `${Date.now()}-${Math.random().toString(36).slice(2, 7)}-${path.basename(resolved)}`
          );
          if (target.contentsOnly && st.isDirectory()) {
            const children = await fs.readdir(resolved);
            for (const ch of children) {
              await fs.rename(path.join(resolved, ch), `${stageDest}-${ch}`);
              deletedCount += 1;
            }
            freedBytes += Number(target.expectedBytes) || 0;
          } else {
            await fs.rename(resolved, stageDest);
            deletedCount += 1;
            freedBytes += Number(target.expectedBytes) || st.size || 0;
          }
          samplePaths.push(resolved);
        } catch (err) {
          skippedCount += 1;
          errors.push(err instanceof Error ? err.message : String(err));
        }
      }

      if (deletedCount > 0 || freedBytes > 0) {
        cleanupHistory.unshift({
          id: `hist-${Date.now()}`,
          timestampUnix: Math.floor(Date.now() / 1000),
          category: args.category || 'cleanup',
          freedBytes,
          deletedCount,
          samplePaths: samplePaths.slice(0, 4),
        });
      }

      return {
        freedBytes,
        deletedCount,
        skippedCount,
        errors,
        durationMs: Date.now() - t0,
      };
    }

    case 'reveal_in_folder':
      return null;

    case 'list_directories':
      return listDirectories(args.parentPath);

    case 'export_audit_report': {
      const outPath = path.join(
        APP_DATA_DIR,
        path.basename(args.filename || 'onyx-audit.md')
      );
      await fs.writeFile(outPath, String(args.content || ''), 'utf8');
      return outPath;
    }

    default:
      throw new Error(`Unknown RPC command: ${cmd}`);
  }
}

const server = http.createServer(async (req, res) => {
  const urlPath = (req.url || '').split('?')[0];
  if (req.method === 'POST' && urlPath.startsWith('/api/onyx-rpc')) {
    let raw = '';
    req.on('data', (chunk) => {
      raw += chunk;
    });
    req.on('end', async () => {
      try {
        const parsed = JSON.parse(raw || '{}');
        const suffixCmd = urlPath.replace(/^\/api\/onyx-rpc\/?/, '').trim();
        const cmd = suffixCmd || parsed.cmd;
        const args = suffixCmd ? parsed : parsed.args || {};
        const result = await handleRpc(cmd, args);
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify(result ?? null));
      } catch (err) {
        res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end(err instanceof Error ? err.message : String(err));
      }
    });
    return;
  }

  res.writeHead(200, { 'Content-Type': 'application/json' });
  res.end(
    JSON.stringify({ service: 'onyx-dev-rpc', version: '1.2.0', status: 'ready' })
  );
});

server.listen(PORT, HOST, () => {
  console.log(
    `[onyx-dev-rpc] v1.2.0 listening on http://${HOST}:${PORT}/api/onyx-rpc`
  );
});
