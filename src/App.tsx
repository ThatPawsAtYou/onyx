import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  AlertTriangle,
  BarChart3,
  Bot,
  CheckCircle2,
  Command,
  Copy,
  Cpu,
  Download,
  FolderSearch,
  FolderUp,
  Globe,
  Layers,
  LayoutGrid,
  PackageSearch,
  RefreshCw,
  ShieldCheck,
  SlidersHorizontal,
} from 'lucide-react';
import {
  ActiveView,
  AiStorageReport,
  ContextMenuTarget,
  DevJunkItem,
  DevJunkScanReport,
  DiskTelemetry,
  LargeFileItem,
  LargeFilesReport,
  ProtectedPathEntry,
  SpaceNode,
  SystemCacheItem,
  SystemCacheReport,
  SystemOverview,
  TrashTarget,
} from './types/onyx';
import { detectInitialLang, Lang, translations } from './lib/i18n';
import { cn, formatBytes } from './lib/format';
import {
  addProtectedPath,
  consumeStartupTargetPath,
  exportAuditReport,
  fetchProtectedPaths,
  fetchSystemOverview,
  isTauriRuntime,
  moveTargetsToTrash,
  removeProtectedPath,
  revealPathInFolder,
  runAiStorageScan,
  runDevJunkScan,
  runLargeFilesScan,
  runSystemCacheScan,
} from './lib/bridge';
import { StorageGaugeCard } from './components/StorageGaugeCard';
import { DevJunkCard } from './components/DevJunkCard';
import { SystemCacheCard } from './components/SystemCacheCard';
import { LargeFilesCard } from './components/LargeFilesCard';
import { SmartHealthBanner } from './components/SmartHealthBanner';
import { SpaceLensView } from './components/SpaceLensView';
import { AiAndHygieneView } from './components/AiAndHygieneView';
import { DuplicatesView } from './components/DuplicatesView';
import { AppsAndLeftoversView } from './components/AppsAndLeftoversView';
import { AnalyticsAndHistoryView } from './components/AnalyticsAndHistoryView';
import { CommandPaletteModal } from './components/CommandPaletteModal';
import {
  FolderPickerModal,
  SettingsModal,
} from './components/SettingsAndFolderModal';
import { OnyxBrandIcon } from './components/OnyxBrandIcon';
import { ContextMenu } from './components/ContextMenu';
import { ScanProgressBar } from './components/ScanProgressBar';

const APP_VERSION = '1.2.0';

interface ToastMessage {
  id: number;
  message: string;
  tone: 'emerald' | 'indigo' | 'rose';
}

export const App: React.FC = () => {
  const [lang, setLang] = useState<Lang>(() => detectInitialLang());
  const t = translations[lang];

  const [activeView, setActiveView] = useState<ActiveView>('dashboard');
  const [spaceLensStartPath, setSpaceLensStartPath] = useState<string>('');

  const [overview, setOverview] = useState<SystemOverview | null>(null);
  const [selectedDiskId, setSelectedDiskId] = useState<string | null>(null);

  const [devReport, setDevReport] = useState<DevJunkScanReport | null>(null);
  const [cacheReport, setCacheReport] = useState<SystemCacheReport | null>(
    null
  );
  const [largeReport, setLargeReport] = useState<LargeFilesReport | null>(null);
  const [aiReport, setAiReport] = useState<AiStorageReport | null>(null);

  const [protectedEntries, setProtectedEntries] = useState<
    ProtectedPathEntry[]
  >([]);

  const [customRoot, setCustomRoot] = useState<string>('');
  const [minLargeSizeMb, setMinLargeSizeMb] = useState<number>(() => {
    try {
      const saved = Number(window.localStorage.getItem('onyx-large-mb'));
      if ([10, 100, 500, 1024].includes(saved)) return saved;
    } catch {
      // ignore
    }
    return 100;
  });

  const [isScanningDev, setIsScanningDev] = useState<boolean>(false);
  const [isScanningCache, setIsScanningCache] = useState<boolean>(false);
  const [isScanningLarge, setIsScanningLarge] = useState<boolean>(false);
  const [isScanningAi, setIsScanningAi] = useState<boolean>(false);

  const [isCleaningDev, setIsCleaningDev] = useState<boolean>(false);
  const [isPurgingCache, setIsPurgingCache] = useState<boolean>(false);

  const [sessionFreedBytes, setSessionFreedBytes] = useState<number>(0);
  const [sessionCacheFreedBytes, setSessionCacheFreedBytes] =
    useState<number>(0);

  const [folderModalOpen, setFolderModalOpen] = useState<boolean>(false);
  const [settingsModalOpen, setSettingsModalOpen] = useState<boolean>(false);
  const [paletteOpen, setPaletteOpen] = useState<boolean>(false);

  const [contextMenuTarget, setContextMenuTarget] =
    useState<ContextMenuTarget | null>(null);
  const [isDragOver, setIsDragOver] = useState<boolean>(false);

  const [toast, setToast] = useState<ToastMessage | null>(null);
  const [engineError, setEngineError] = useState<string | null>(null);

  const isScanning =
    isScanningDev || isScanningCache || isScanningLarge || isScanningAi;

  const protectedSet = useMemo(
    () => new Set(protectedEntries.map((p) => p.path.toLowerCase())),
    [protectedEntries]
  );

  const notify = useCallback(
    (message: string, tone: ToastMessage['tone'] = 'emerald') => {
      const id = Date.now();
      setToast({ id, message, tone });
      setTimeout(() => {
        setToast((prev) => (prev?.id === id ? null : prev));
      }, 3600);
    },
    []
  );

  const handleChangeLang = useCallback((nextLang: Lang) => {
    setLang(nextLang);
    try {
      window.localStorage.setItem('onyx-lang', nextLang);
    } catch {
      // Ignore storage access errors
    }
  }, []);

  // Load whitelist + check if Onyx was launched with a CLI folder target ("Inspect in Onyx")
  useEffect(() => {
    fetchProtectedPaths()
      .then((list) => setProtectedEntries(list))
      .catch(() => {});

    consumeStartupTargetPath()
      .then((startupDir) => {
        if (startupDir) {
          setSpaceLensStartPath(startupDir);
          setActiveView('spacelens');
        }
      })
      .catch(() => {});
  }, []);

  // Tauri native drag-and-drop listener + Win32 WebView2 folder drop bridge
  useEffect(() => {
    const onCustomDrop = (ev: Event) => {
      const detail = (ev as CustomEvent<string>).detail;
      if (detail && typeof detail === 'string') {
        setIsDragOver(false);
        setSpaceLensStartPath(detail);
        setActiveView('spacelens');
      }
    };
    window.addEventListener('onyx://folder-drop', onCustomDrop);

    let unlistenFn: (() => void) | null = null;
    if (isTauriRuntime()) {
      import('@tauri-apps/api/event')
        .then(async ({ listen }) => {
          const unlistenDrop = await listen<{ paths?: string[] }>(
            'tauri://drag-drop',
            (event) => {
              setIsDragOver(false);
              const first = event.payload?.paths?.[0];
              if (first) {
                setSpaceLensStartPath(first);
                setActiveView('spacelens');
              }
            }
          );
          const unlistenEnter = await listen('tauri://drag-enter', () =>
            setIsDragOver(true)
          );
          const unlistenLeave = await listen('tauri://drag-leave', () =>
            setIsDragOver(false)
          );
          unlistenFn = () => {
            unlistenDrop();
            unlistenEnter();
            unlistenLeave();
          };
        })
        .catch(() => {});
    }

    return () => {
      window.removeEventListener('onyx://folder-drop', onCustomDrop);
      if (unlistenFn) unlistenFn();
    };
  }, []);

  const refreshOverviewOnly = useCallback(async () => {
    try {
      const sys = await fetchSystemOverview();
      setOverview(sys);
      setSelectedDiskId((prev) => prev || sys.disks[0]?.id || null);
      return sys;
    } catch {
      return null;
    }
  }, []);

  const runFullScan = useCallback(
    async (rootOverride: string, largeThresholdMb: number) => {
      setEngineError(null);
      setIsScanningDev(true);
      setIsScanningCache(true);
      setIsScanningLarge(true);
      setIsScanningAi(true);

      const rootsArg = rootOverride.trim() ? [rootOverride.trim()] : undefined;

      try {
        const sysPromise = fetchSystemOverview().then((sys) => {
          setOverview(sys);
          setSelectedDiskId((prev) => prev || sys.disks[0]?.id || null);
          return sys;
        });

        const cachePromise = runSystemCacheScan()
          .then((caches) => {
            setCacheReport(caches);
            return caches;
          })
          .finally(() => setIsScanningCache(false));

        const devPromise = runDevJunkScan(rootsArg)
          .then((dev) => {
            setDevReport(dev);
            return dev;
          })
          .finally(() => setIsScanningDev(false));

        const largePromise = runLargeFilesScan(
          rootOverride.trim() || undefined,
          largeThresholdMb
        )
          .then((large) => {
            setLargeReport(large);
            return large;
          })
          .finally(() => setIsScanningLarge(false));

        const aiPromise = runAiStorageScan()
          .then((ai) => {
            setAiReport(ai);
            return ai;
          })
          .catch(() => null)
          .finally(() => setIsScanningAi(false));

        await Promise.all([
          sysPromise,
          cachePromise,
          devPromise,
          largePromise,
          aiPromise,
        ]);
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        setEngineError(msg);
        setIsScanningDev(false);
        setIsScanningCache(false);
        setIsScanningLarge(false);
        setIsScanningAi(false);
      }
    },
    []
  );

  // Global keyboard shortcuts: Ctrl+K (Palette), Alt+1..6 (Views), Ctrl+R (Rescan)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPaletteOpen((prev) => !prev);
        return;
      }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'r') {
        e.preventDefault();
        runFullScan(customRoot, minLargeSizeMb);
        return;
      }
      if (e.altKey && !e.ctrlKey && !e.metaKey) {
        const viewOrder: ActiveView[] = [
          'dashboard',
          'spacelens',
          'ai',
          'duplicates',
          'apps',
          'analytics',
        ];
        const num = Number(e.key);
        if (num >= 1 && num <= viewOrder.length) {
          e.preventDefault();
          setActiveView(viewOrder[num - 1]);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [customRoot, minLargeSizeMb, runFullScan]);

  useEffect(() => {
    runFullScan(customRoot, minLargeSizeMb);
  }, [customRoot]);

  const handleChangeLargeThreshold = useCallback(
    async (nextMb: number) => {
      setMinLargeSizeMb(nextMb);
      try {
        window.localStorage.setItem('onyx-large-mb', String(nextMb));
      } catch {
        // ignore
      }
      setIsScanningLarge(true);
      try {
        const large = await runLargeFilesScan(customRoot || undefined, nextMb);
        setLargeReport(large);
      } catch (err) {
        notify(err instanceof Error ? err.message : String(err), 'rose');
      } finally {
        setIsScanningLarge(false);
      }
    },
    [customRoot, notify]
  );

  useEffect(() => {
    const timer = setInterval(() => {
      fetchSystemOverview()
        .then((sys) => setOverview(sys))
        .catch(() => {});
    }, 6000);
    return () => clearInterval(timer);
  }, []);

  const handleSelectDisk = (disk: DiskTelemetry) => {
    setSelectedDiskId(disk.id);
  };

  const handleOpenInSpaceLens = (targetPath: string) => {
    setSpaceLensStartPath(targetPath);
    setActiveView('spacelens');
  };

  const handleToggleProtectPath = useCallback(
    async (path: string, currentlyProtected: boolean) => {
      try {
        if (currentlyProtected) {
          const updated = await removeProtectedPath(path);
          setProtectedEntries(updated);
          notify(`${t.toastProtectedRemoved}: ${path}`, 'indigo');
        } else {
          const updated = await addProtectedPath(path);
          setProtectedEntries(updated);
          notify(`${t.toastProtectedAdded}: ${path}`, 'emerald');
        }
      } catch (err) {
        notify(err instanceof Error ? err.message : String(err), 'rose');
      }
    },
    [notify, t.toastProtectedAdded, t.toastProtectedRemoved]
  );

  const handleAddProtectedPath = async (path: string) => {
    const updated = await addProtectedPath(path);
    setProtectedEntries(updated);
    notify(`${t.toastProtectedAdded}: ${path}`, 'emerald');
  };

  const handleRemoveProtectedPath = async (path: string) => {
    const updated = await removeProtectedPath(path);
    setProtectedEntries(updated);
    notify(`${t.toastProtectedRemoved}: ${path}`, 'indigo');
  };

  const handleExecuteAutopilot = async (targets: TrashTarget[]) => {
    if (targets.length === 0) return;
    try {
      const res = await moveTargetsToTrash(targets, 'autopilot_sweep');
      if (res.deletedCount > 0 || res.freedBytes > 0) {
        setSessionFreedBytes((prev) => prev + res.freedBytes);
        setSessionCacheFreedBytes((prev) => prev + res.freedBytes);
        notify(
          `${t.toastCleaned}: ${formatBytes(res.freedBytes, 2)} (${
            res.deletedCount
          })`,
          'emerald'
        );
        await runFullScan(customRoot, minLargeSizeMb);
      } else if (res.errors.length > 0) {
        notify(res.errors[0], 'rose');
      }
    } catch (err) {
      notify(err instanceof Error ? err.message : String(err), 'rose');
    }
  };

  const handleCleanDevItems = async (selected: DevJunkItem[]) => {
    if (selected.length === 0) return;
    setIsCleaningDev(true);
    try {
      const targets = selected.map((s) => ({
        path: s.path,
        contentsOnly: false,
        expectedBytes: s.sizeBytes,
      }));
      const res = await moveTargetsToTrash(targets, 'dev_junk');

      if (res.deletedCount > 0) {
        setSessionFreedBytes((prev) => prev + res.freedBytes);
        notify(
          `${t.toastCleaned}: ${formatBytes(res.freedBytes, 2)} (${
            res.deletedCount
          })`,
          'emerald'
        );
        const [, freshDev] = await Promise.all([
          refreshOverviewOnly(),
          runDevJunkScan(customRoot ? [customRoot] : undefined),
        ]);
        setDevReport(freshDev);
      } else if (res.errors.length > 0) {
        notify(res.errors[0], 'rose');
      }
    } catch (err) {
      notify(err instanceof Error ? err.message : String(err), 'rose');
    } finally {
      setIsCleaningDev(false);
    }
  };

  const handlePurgeCaches = async (selected: SystemCacheItem[]) => {
    if (selected.length === 0) return;
    setIsPurgingCache(true);
    try {
      const targets = selected.map((s) => ({
        path: s.path,
        contentsOnly: s.cleanContentsOnly,
        expectedBytes: s.sizeBytes,
      }));
      const res = await moveTargetsToTrash(targets, 'system_cache');
      if (res.deletedCount > 0 || res.freedBytes > 0) {
        setSessionFreedBytes((prev) => prev + res.freedBytes);
        setSessionCacheFreedBytes((prev) => prev + res.freedBytes);
        notify(
          `${t.toastCleaned}: ${formatBytes(res.freedBytes, 2)}`,
          'emerald'
        );
        const [, freshCache] = await Promise.all([
          refreshOverviewOnly(),
          runSystemCacheScan(),
        ]);
        setCacheReport(freshCache);
      } else if (res.errors.length > 0) {
        notify(res.errors[0], 'rose');
      }
    } catch (err) {
      notify(err instanceof Error ? err.message : String(err), 'rose');
    } finally {
      setIsPurgingCache(false);
    }
  };

  const handleTrashLargeFile = async (file: LargeFileItem) => {
    try {
      const res = await moveTargetsToTrash(
        [
          {
            path: file.path,
            contentsOnly: false,
            expectedBytes: file.sizeBytes,
          },
        ],
        'large_files'
      );
      if (res.deletedCount > 0) {
        setSessionFreedBytes((prev) => prev + res.freedBytes);
        setLargeReport((prev) => {
          if (!prev) return prev;
          const remaining = prev.items.filter((i) => i.id !== file.id);
          return {
            ...prev,
            items: remaining,
            totalBytes: remaining.reduce((acc, f) => acc + f.sizeBytes, 0),
          };
        });
        notify(
          `${t.toastCleaned}: ${formatBytes(res.freedBytes, 2)} (${file.name})`,
          'emerald'
        );
        await refreshOverviewOnly();
      } else if (res.errors.length > 0) {
        notify(res.errors[0], 'rose');
      }
    } catch (err) {
      notify(err instanceof Error ? err.message : String(err), 'rose');
    }
  };

  const handleTrashSpaceLensNode = async (node: SpaceNode): Promise<boolean> => {
    try {
      const res = await moveTargetsToTrash(
        [
          {
            path: node.path,
            contentsOnly: false,
            expectedBytes: node.sizeBytes,
          },
        ],
        'space_lens'
      );
      if (res.deletedCount > 0) {
        setSessionFreedBytes((prev) => prev + res.freedBytes);
        notify(
          `${t.toastCleaned}: ${formatBytes(res.freedBytes, 2)} (${node.name})`,
          'emerald'
        );
        refreshOverviewOnly();
        return true;
      } else if (res.errors.length > 0) {
        notify(res.errors[0], 'rose');
      }
    } catch (err) {
      notify(err instanceof Error ? err.message : String(err), 'rose');
    }
    return false;
  };

  const handleBatchTrashSpaceLens = async (
    targets: TrashTarget[]
  ): Promise<boolean> => {
    try {
      const res = await moveTargetsToTrash(targets, 'space_lens_batch');
      if (res.deletedCount > 0) {
        setSessionFreedBytes((prev) => prev + res.freedBytes);
        notify(
          `${t.toastCleaned}: ${formatBytes(res.freedBytes, 2)} (${
            res.deletedCount
          })`,
          'emerald'
        );
        refreshOverviewOnly();
        return true;
      } else if (res.errors.length > 0) {
        notify(res.errors[0], 'rose');
      }
    } catch (err) {
      notify(err instanceof Error ? err.message : String(err), 'rose');
    }
    return false;
  };

  const handleTrashDuplicates = async (paths: string[]) => {
    try {
      const targets = paths.map((p) => ({ path: p, contentsOnly: false }));
      const res = await moveTargetsToTrash(targets, 'duplicates');
      if (res.deletedCount > 0) {
        setSessionFreedBytes((prev) => prev + res.freedBytes);
        notify(
          `${t.toastCleaned}: ${formatBytes(res.freedBytes, 2)} (${
            res.deletedCount
          })`,
          'emerald'
        );
        refreshOverviewOnly();
      } else if (res.errors.length > 0) {
        notify(res.errors[0], 'rose');
      }
    } catch (err) {
      notify(err instanceof Error ? err.message : String(err), 'rose');
    }
  };

  const handleCleanGenericTargets = async (
    targets: TrashTarget[],
    category: string
  ) => {
    try {
      const res = await moveTargetsToTrash(targets, category);
      if (res.deletedCount > 0 || res.freedBytes > 0) {
        setSessionFreedBytes((prev) => prev + res.freedBytes);
        notify(
          `${t.toastCleaned}: ${formatBytes(res.freedBytes, 2)} (${
            res.deletedCount
          })`,
          'emerald'
        );
        refreshOverviewOnly();
      } else if (res.errors.length > 0) {
        notify(res.errors[0], 'rose');
      }
    } catch (err) {
      notify(err instanceof Error ? err.message : String(err), 'rose');
    }
  };

  const handleTrashArbitraryTarget = async (target: ContextMenuTarget) => {
    try {
      const res = await moveTargetsToTrash(
        [
          {
            path: target.path,
            contentsOnly: false,
            expectedBytes: target.sizeBytes,
          },
        ],
        'context_menu'
      );
      if (res.deletedCount > 0) {
        setSessionFreedBytes((prev) => prev + res.freedBytes);
        notify(
          `${t.toastCleaned}: ${formatBytes(res.freedBytes, 2)} (${target.name})`,
          'emerald'
        );
        await runFullScan(customRoot, minLargeSizeMb);
      } else if (res.errors.length > 0) {
        notify(res.errors[0], 'rose');
      }
    } catch (err) {
      notify(err instanceof Error ? err.message : String(err), 'rose');
    }
  };

  const handleRevealPath = async (path: string) => {
    try {
      await revealPathInFolder(path);
      notify(`${t.revealFolder}: ${path}`, 'indigo');
    } catch (err) {
      notify(err instanceof Error ? err.message : path, 'rose');
    }
  };

  const handleCopyText = async (text: string, toastText: string) => {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = text;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
    }
    notify(toastText, 'indigo');
  };

  const handleOpenContextMenu = useCallback(
    (e: React.MouseEvent, item: Omit<ContextMenuTarget, 'x' | 'y'>) => {
      e.preventDefault();
      setContextMenuTarget({
        ...item,
        x: e.clientX,
        y: e.clientY,
      });
    },
    []
  );

  const saveReportFile = async (
    filename: string,
    content: string,
    mime: string
  ) => {
    try {
      const savedPath = await exportAuditReport(filename, content);
      notify(`${t.toastExported}: ${savedPath}`, 'indigo');
    } catch {
      const blob = new Blob([content], { type: mime });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      notify(`${t.toastExported} (${filename})`, 'indigo');
    }
  };

  const handleExportMarkdownReport = () => {
    if (!overview) return;
    const nowIso = new Date().toISOString();
    const lines: string[] = [
      `# Onyx v${APP_VERSION} — System Storage Audit Report`,
      ``,
      `- **Generated**: ${nowIso}`,
      `- **Host**: \`${overview.hostName}\` (${overview.osName})`,
      `- **CPU**: ${overview.cpuBrand} (${overview.cpuCores} Threads, ${overview.cpuUsagePercent.toFixed(1)}% Load)`,
      `- **Memory**: ${formatBytes(overview.memory.usedBytes, 2)} / ${formatBytes(overview.memory.totalBytes, 2)} (${overview.memory.usagePercent}%)`,
      ``,
      `## Physical & Mounted Volumes`,
      `| Mount | Volume | FS | Type | Used | Free | Total | Usage |`,
      `|---|---|---|---|---|---|---|---|`,
      ...overview.disks.map(
        (d) =>
          `| \`${d.mountPoint}\` | ${d.name} | ${d.fileSystem} | ${d.kindLabel} | ${formatBytes(d.usedBytes, 2)} | ${formatBytes(d.availableBytes, 2)} | ${formatBytes(d.totalBytes, 2)} | ${d.usagePercent}% |`
      ),
      ``,
      `## AI Models, SDK Stores & Containers (${formatBytes(aiReport?.totalReclaimableBytes || 0, 2)})`,
      ...(aiReport?.items.slice(0, 25).map(
        (a) =>
          `- **${a.title}** (${a.ecosystem}) — \`${formatBytes(a.sizeBytes, 2)}\` — \`${a.path}\``
      ) || ['- None detected']),
      ``,
      `## Developer & Game Artifacts (${formatBytes(devReport?.totalBytes || 0, 2)})`,
      ...(devReport?.items.slice(0, 25).map(
        (i) =>
          `- **${i.projectName}** (${i.ecosystem}) — \`${formatBytes(i.sizeBytes, 2)}\` — \`${i.path}\``
      ) || ['- None detected']),
      ``,
      `## System, GPU Shader & Messenger Caches (${formatBytes(cacheReport?.totalBytes || 0, 2)})`,
      ...(cacheReport?.items.map(
        (b) =>
          `- **${b.title}** — \`${formatBytes(b.sizeBytes, 2)}\` (\`${b.path}\`)`
      ) || ['- None detected']),
      ``,
      `## Top Large Files & Virtual Disks (${formatBytes(largeReport?.totalBytes || 0, 2)})`,
      ...(largeReport?.items.slice(0, 25).map(
        (f) =>
          `- **${f.name}** — \`${formatBytes(f.sizeBytes, 2)}\` — \`${f.path}\``
      ) || ['- None detected']),
      ``,
    ];
    saveReportFile(
      `onyx-storage-audit-${overview.hostName}.md`,
      lines.join('\n'),
      'text/markdown;charset=utf-8'
    );
  };

  const handleExportJsonReport = () => {
    if (!overview) return;
    const payload = {
      generatedAt: new Date().toISOString(),
      version: APP_VERSION,
      overview,
      aiStorage: aiReport,
      devJunk: devReport,
      caches: cacheReport,
      largeFiles: largeReport,
    };
    saveReportFile(
      `onyx-storage-audit-${overview.hostName}.json`,
      JSON.stringify(payload, null, 2),
      'application/json;charset=utf-8'
    );
  };

  // HTML5 Drag & Drop support for web/hybrid views
  const handleHtmlDragOver = (e: React.DragEvent) => {
    if (e.dataTransfer?.types?.includes('Files')) {
      e.preventDefault();
      setIsDragOver(true);
    }
  };

  const handleHtmlDragLeave = (e: React.DragEvent) => {
    if (e.currentTarget === e.target) {
      setIsDragOver(false);
    }
  };

  const handleHtmlDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragOver(false);
    const file = e.dataTransfer?.files?.[0] as
      | (File & { path?: string })
      | undefined;
    if (file?.path) {
      setSpaceLensStartPath(file.path);
      setActiveView('spacelens');
    }
  };

  const activeScanRoot = customRoot || overview?.homeDir || '/';
  const primaryDisk =
    overview?.disks.find((d) => d.id === selectedDiskId) ?? overview?.disks[0];
  const isMacPlatform =
    typeof navigator !== 'undefined' &&
    /Mac|iPod|iPhone|iPad/i.test(navigator.platform || '');

  const navItems: { id: ActiveView; label: string; icon: typeof LayoutGrid }[] =
    [
      { id: 'dashboard', label: t.navDashboard, icon: LayoutGrid },
      { id: 'spacelens', label: t.navSpaceLens, icon: Layers },
      { id: 'ai', label: t.navAiHygiene, icon: Bot },
      { id: 'duplicates', label: t.navDuplicates, icon: Copy },
      { id: 'apps', label: t.navApps, icon: PackageSearch },
      { id: 'analytics', label: t.navAnalytics, icon: BarChart3 },
    ];

  return (
    <div
      onDragOver={handleHtmlDragOver}
      onDragLeave={handleHtmlDragLeave}
      onDrop={handleHtmlDrop}
      className="relative min-h-screen w-full overflow-x-hidden bg-[#050505] text-zinc-100 selection:bg-white selection:text-zinc-950"
    >
      {/* Subtle Top Radial Obsidian Spotlight */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-x-0 top-0 z-0 h-[440px] bg-[radial-gradient(ellipse_68%_45%_at_50%_-10%,rgba(120,130,255,0.10),transparent_72%)]"
      />

      {/* Drag & Drop Inspection Overlay */}
      <AnimatePresence>
        {isDragOver && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-4 z-50 flex flex-col items-center justify-center rounded-[28px] border-2 border-dashed border-cyan-400/60 bg-[#050508]/90 backdrop-blur-xl"
          >
            <FolderUp size={42} className="text-cyan-300" />
            <h3 className="mt-3 text-lg font-semibold text-white">
              {t.dropOverlayTitle}
            </h3>
            <p className="mt-1 text-xs text-zinc-400">
              {t.dropOverlaySubtitle}
            </p>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Global Right-Click Context Menu */}
      <ContextMenu
        target={contextMenuTarget}
        onClose={() => setContextMenuTarget(null)}
        onInspectSpaceLens={(path) => {
          setSpaceLensStartPath(path);
          setActiveView('spacelens');
        }}
        onRevealPath={handleRevealPath}
        onCopyPath={(path) =>
          handleCopyText(path, `${t.toastPathCopied}: ${path}`)
        }
        onToggleProtect={(path, prot) => handleToggleProtectPath(path, prot)}
        onMoveToTrash={handleTrashArbitraryTarget}
        t={t}
      />

      {/* Floating Toast Notification */}
      <AnimatePresence>
        {toast && (
          <motion.div
            key={toast.id}
            initial={{ opacity: 0, y: -18, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -12, scale: 0.96 }}
            transition={{ type: 'spring', stiffness: 420, damping: 30 }}
            className={cn(
              'fixed right-6 top-5 z-50 flex items-center gap-2.5 rounded-full border px-4 py-2 text-xs font-medium shadow-2xl backdrop-blur-xl',
              toast.tone === 'emerald' &&
                'border-emerald-400/30 bg-zinc-950/90 text-emerald-200',
              toast.tone === 'indigo' &&
                'border-indigo-400/30 bg-zinc-950/90 text-indigo-200',
              toast.tone === 'rose' &&
                'border-rose-400/30 bg-zinc-950/90 text-rose-200'
            )}
          >
            {toast.tone === 'rose' ? (
              <AlertTriangle size={14} className="shrink-0 text-rose-400" />
            ) : (
              <CheckCircle2 size={14} className="shrink-0" />
            )}
            <span className="max-w-xl truncate">{toast.message}</span>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Main Container */}
      <div className="relative z-10 mx-auto max-w-[1380px] px-4 py-5 sm:px-7 sm:py-6">
        {/* Top Desktop App Header */}
        <header className="flex flex-wrap items-center justify-between gap-4 pb-4">
          <div className="flex items-center gap-3.5">
            <OnyxBrandIcon className="h-10 w-10 shrink-0 drop-shadow-[0_8px_24px_rgba(0,0,0,0.75)]" />

            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-[18px] font-semibold tracking-[-0.03em] text-white">
                  Onyx
                </h1>
                <span className="rounded-full border border-emerald-400/25 bg-emerald-500/10 px-2 py-0.5 font-mono text-[10px] font-medium text-emerald-200">
                  v{APP_VERSION}
                </span>
              </div>
              <p className="text-xs text-zinc-400">{t.appSubtitle}</p>
            </div>
          </div>

          {/* Right Toolbar */}
          <div className="flex flex-wrap items-center gap-2">
            {sessionFreedBytes > 0 && (
              <motion.div
                initial={{ opacity: 0, scale: 0.9 }}
                animate={{ opacity: 1, scale: 1 }}
                className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/30 bg-emerald-500/10 px-3 py-1.5 font-mono text-xs font-semibold text-emerald-300"
              >
                <span>
                  {t.reclaimedSession}: +{formatBytes(sessionFreedBytes, 2)}
                </span>
              </motion.div>
            )}

            <motion.button
              type="button"
              whileTap={{ scale: 0.97 }}
              onClick={() => setPaletteOpen(true)}
              className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-[#0A0A0D] px-3 py-1.5 text-xs text-zinc-300 transition-colors hover:border-white/25 hover:text-white"
            >
              <Command size={12} className="text-zinc-400" />
              <span className="hidden sm:inline">{t.cmdPaletteHint}</span>
              <kbd className="rounded border border-white/15 bg-white/[0.05] px-1.5 py-0.5 font-mono text-[10px] text-zinc-300">
                {isMacPlatform ? '⌘K' : 'Ctrl K'}
              </kbd>
            </motion.button>

            <motion.button
              type="button"
              whileTap={{ scale: 0.98 }}
              onClick={() => setFolderModalOpen(true)}
              className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-[#0A0A0D] px-3.5 py-1.5 text-xs font-medium text-zinc-300 transition-colors hover:border-white/20 hover:text-white"
            >
              <FolderSearch size={13} className="text-zinc-400" />
              <span className="hidden sm:inline text-zinc-500">
                {t.chooseFolder}:
              </span>
              <span className="max-w-[140px] truncate font-mono text-[11px] text-zinc-200">
                {activeScanRoot}
              </span>
            </motion.button>

            <motion.button
              type="button"
              whileTap={{ scale: 0.96 }}
              onClick={handleExportMarkdownReport}
              className="hidden sm:inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-[#0A0A0D] px-3 py-1.5 text-xs font-medium text-zinc-300 transition-colors hover:border-white/20 hover:text-white"
              title={t.exportMdBtn}
            >
              <Download size={13} className="text-zinc-400" />
              <span>{t.exportMdBtn}</span>
            </motion.button>

            <motion.button
              type="button"
              whileTap={{ scale: 0.96 }}
              onClick={() => handleChangeLang(lang === 'en' ? 'ru' : 'en')}
              title={
                lang === 'en'
                  ? 'Switch language to Russian (Русский)'
                  : 'Переключить язык на английский (English)'
              }
              className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-[#0A0A0D] px-3 py-1.5 font-mono text-xs font-medium text-zinc-300 transition-colors hover:border-white/20 hover:text-white"
            >
              <Globe size={13} className="text-zinc-400" />
              <span
                className={
                  lang === 'en' ? 'text-white font-semibold' : 'text-zinc-500'
                }
              >
                EN
              </span>
              <span className="text-zinc-600">/</span>
              <span
                className={
                  lang === 'ru' ? 'text-white font-semibold' : 'text-zinc-500'
                }
              >
                RU
              </span>
            </motion.button>

            <motion.button
              type="button"
              whileTap={{ scale: 0.96 }}
              onClick={() => setSettingsModalOpen(true)}
              className="inline-flex items-center justify-center rounded-full border border-white/10 bg-[#0A0A0D] p-2 text-zinc-300 transition-colors hover:border-white/20 hover:text-white"
              aria-label={t.settings}
            >
              <SlidersHorizontal size={14} />
            </motion.button>

            <motion.button
              type="button"
              disabled={isScanning}
              whileHover={{ scale: 1.02 }}
              whileTap={{ scale: 0.97 }}
              onClick={() => runFullScan(customRoot, minLargeSizeMb)}
              className="inline-flex items-center gap-2 rounded-full bg-white px-4 py-1.5 text-xs font-semibold text-[#050505] shadow-[0_0_24px_rgba(255,255,255,0.16)] transition-colors hover:bg-zinc-200 disabled:opacity-60"
            >
              <RefreshCw
                size={13}
                className={cn(isScanning && 'animate-spin')}
              />
              <span>{isScanning ? t.scanning : t.scanAll}</span>
            </motion.button>
          </div>
        </header>

        {/* Sub-Header View Switcher Bar */}
        <nav className="mb-4 flex items-center justify-between gap-3 border-b border-white/[0.08] pb-3">
          <div className="flex items-center gap-1 overflow-x-auto rounded-full border border-white/[0.09] bg-[#09090C] p-1">
            {navItems.map((nav) => {
              const Icon = nav.icon;
              const selected = activeView === nav.id;
              return (
                <button
                  key={nav.id}
                  type="button"
                  onClick={() => setActiveView(nav.id)}
                  className={cn(
                    'relative inline-flex items-center gap-2 whitespace-nowrap rounded-full px-3.5 py-1.5 text-xs font-medium transition-colors',
                    selected
                      ? 'text-zinc-950'
                      : 'text-zinc-400 hover:text-zinc-200'
                  )}
                >
                  {selected && (
                    <motion.div
                      layoutId="onyxPrimaryNavPill"
                      transition={{
                        type: 'spring',
                        stiffness: 460,
                        damping: 34,
                      }}
                      className="absolute inset-0 rounded-full bg-white shadow-[0_0_20px_rgba(255,255,255,0.2)]"
                    />
                  )}
                  <Icon size={13} className="relative z-10" />
                  <span className="relative z-10 font-semibold">
                    {nav.label}
                  </span>
                </button>
              );
            })}
          </div>

          {overview && (
            <div className="hidden xl:flex items-center gap-3 font-mono text-[11px] text-zinc-500">
              <span>{overview.hostName}</span>
              <span>·</span>
              <span>
                {overview.osName} {overview.osVersion}
              </span>
            </div>
          )}
        </nav>

        {/* Live Cancellable Scan Progress Banner (Active across ALL views!) */}
        <ScanProgressBar active={isScanning} viewKey={activeView} t={t} />

        {/* Engine Connection Error Banner */}
        {engineError && (
          <div className="mb-5 flex items-center justify-between gap-4 rounded-2xl border border-rose-400/30 bg-rose-500/10 px-5 py-3.5 text-xs text-rose-200">
            <div className="flex items-center gap-3">
              <AlertTriangle size={18} className="shrink-0 text-rose-400" />
              <div>
                <div className="font-semibold text-white">
                  System Engine Error
                </div>
                <div className="mt-0.5 text-rose-200/80">{engineError}</div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => runFullScan(customRoot, minLargeSizeMb)}
              className="shrink-0 rounded-full bg-white px-3.5 py-1.5 font-semibold text-zinc-950 hover:bg-zinc-200"
            >
              {t.scanAll}
            </button>
          </div>
        )}

        {/* Active View Workspace */}
        {activeView === 'dashboard' && (
          <main className="grid grid-cols-12 gap-4">
            <SmartHealthBanner
              primaryDisk={primaryDisk}
              devItems={devReport?.items ?? []}
              cacheItems={cacheReport?.items ?? []}
              aiItems={aiReport?.items ?? []}
              protectedSet={protectedSet}
              isScanning={isScanning}
              onNavigate={setActiveView}
              onExecuteAutopilot={handleExecuteAutopilot}
              t={t}
            />

            <StorageGaugeCard
              disks={overview?.disks ?? []}
              selectedDiskId={selectedDiskId || overview?.disks[0]?.id || ''}
              onSelectDisk={handleSelectDisk}
              onOpenInSpaceLens={handleOpenInSpaceLens}
              memory={
                overview?.memory ?? {
                  totalBytes: 1,
                  usedBytes: 0,
                  availableBytes: 1,
                  usagePercent: 0,
                  swapTotalBytes: 0,
                  swapUsedBytes: 0,
                }
              }
              cpuUsagePercent={overview?.cpuUsagePercent ?? 0}
              uptimeSeconds={overview?.uptimeSeconds ?? 0}
              devJunkBytes={
                (devReport?.totalBytes ?? 0) +
                (aiReport?.totalReclaimableBytes ?? 0)
              }
              cacheBytes={cacheReport?.totalBytes ?? 0}
              largeFilesBytes={largeReport?.totalBytes ?? 0}
              lang={lang}
              t={t}
            />

            <DevJunkCard
              items={devReport?.items ?? []}
              durationMs={devReport?.durationMs ?? 0}
              isScanning={isScanningDev}
              isCleaning={isCleaningDev}
              protectedSet={protectedSet}
              onToggleProtect={handleToggleProtectPath}
              onCleanItems={handleCleanDevItems}
              onRevealPath={handleRevealPath}
              onOpenContextMenu={handleOpenContextMenu}
              t={t}
            />

            <SystemCacheCard
              items={cacheReport?.items ?? []}
              isPurging={isPurgingCache}
              sessionCacheFreedBytes={sessionCacheFreedBytes}
              onPurgeItems={handlePurgeCaches}
              onRescanCache={async () => {
                setIsScanningCache(true);
                try {
                  const c = await runSystemCacheScan();
                  setCacheReport(c);
                } finally {
                  setIsScanningCache(false);
                }
              }}
              t={t}
            />

            <LargeFilesCard
              items={largeReport?.items ?? []}
              minSizeMb={minLargeSizeMb}
              isScanning={isScanningLarge}
              protectedSet={protectedSet}
              onToggleProtect={handleToggleProtectPath}
              onChangeThresholdMb={handleChangeLargeThreshold}
              onTrashFile={handleTrashLargeFile}
              onRevealPath={handleRevealPath}
              onCopyCompactCmd={(cmd) =>
                handleCopyText(cmd, `${t.copiedCompactToast}: ${cmd}`)
              }
              onOpenContextMenu={handleOpenContextMenu}
              t={t}
            />
          </main>
        )}

        {activeView === 'spacelens' && (
          <SpaceLensView
            initialPath={
              spaceLensStartPath || customRoot || overview?.homeDir || ''
            }
            disks={overview?.disks ?? []}
            homeDir={overview?.homeDir ?? ''}
            protectedSet={protectedSet}
            onToggleProtect={handleToggleProtectPath}
            onRevealPath={handleRevealPath}
            onTrashNode={handleTrashSpaceLensNode}
            onBatchTrashNodes={handleBatchTrashSpaceLens}
            onOpenContextMenu={handleOpenContextMenu}
            onSnapshotSaved={() => notify(t.snapshotSavedToast, 'emerald')}
            t={t}
          />
        )}

        {activeView === 'ai' && (
          <AiAndHygieneView
            customRoot={customRoot}
            initialAiReport={aiReport}
            protectedSet={protectedSet}
            onToggleProtect={handleToggleProtectPath}
            onInspectSpaceLens={(path) => {
              setSpaceLensStartPath(path);
              setActiveView('spacelens');
            }}
            onRevealPath={handleRevealPath}
            onCopyCompactCmd={(cmd) =>
              handleCopyText(cmd, `${t.copiedCompactToast}: ${cmd}`)
            }
            onCleanTargets={handleCleanGenericTargets}
            onOpenContextMenu={handleOpenContextMenu}
            onAiReportUpdated={(rep) => setAiReport(rep)}
            t={t}
          />
        )}

        {activeView === 'duplicates' && (
          <DuplicatesView
            customRoot={customRoot}
            protectedSet={protectedSet}
            onToggleProtect={handleToggleProtectPath}
            onRevealPath={handleRevealPath}
            onCleanPaths={handleTrashDuplicates}
            onOpenContextMenu={handleOpenContextMenu}
            t={t}
          />
        )}

        {activeView === 'apps' && (
          <AppsAndLeftoversView
            customRoot={customRoot}
            protectedSet={protectedSet}
            onToggleProtect={handleToggleProtectPath}
            onInspectSpaceLens={(path) => {
              setSpaceLensStartPath(path);
              setActiveView('spacelens');
            }}
            onRevealPath={handleRevealPath}
            onCleanTargets={handleCleanGenericTargets}
            onOpenContextMenu={handleOpenContextMenu}
            onNotify={notify}
            t={t}
          />
        )}

        {activeView === 'analytics' && (
          <AnalyticsAndHistoryView
            customRoot={customRoot}
            onExportMarkdown={handleExportMarkdownReport}
            onExportJson={handleExportJsonReport}
            lang={lang}
            t={t}
          />
        )}

        {/* Minimal Hardware & Safety Status Bar */}
        <footer className="mt-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/[0.07] bg-[#09090B]/70 px-4 py-2.5 text-[11px] text-zinc-500">
          <div className="flex flex-wrap items-center gap-3">
            <span className="inline-flex items-center gap-1.5 text-zinc-300">
              <ShieldCheck size={13} className="text-emerald-400" />
              {t.safeRecycleBadge}
            </span>
          </div>

          {overview && (
            <div className="flex flex-wrap items-center gap-3 font-mono">
              <span className="inline-flex items-center gap-1 text-zinc-400">
                <Cpu size={12} />
                {overview.cpuCores} {t.threadsSuffix} ·{' '}
                {overview.cpuUsagePercent.toFixed(1)}%
              </span>
              <span>·</span>
              <span className="text-zinc-400">{overview.osName}</span>
            </div>
          )}
        </footer>
      </div>

      {/* Modals */}
      <CommandPaletteModal
        open={paletteOpen}
        onOpenChange={setPaletteOpen}
        onNavigate={(view) => setActiveView(view)}
        onRescan={() => runFullScan(customRoot, minLargeSizeMb)}
        onPurgeCache={
          cacheReport && cacheReport.items.length > 0
            ? () => handlePurgeCaches(cacheReport.items)
            : undefined
        }
        onOpenFolderPicker={() => setFolderModalOpen(true)}
        onExportReport={handleExportMarkdownReport}
        onRevealPath={handleRevealPath}
        devItems={devReport?.items ?? []}
        largeFiles={largeReport?.items ?? []}
        aiItems={aiReport?.items ?? []}
        t={t}
      />

      <FolderPickerModal
        open={folderModalOpen}
        onOpenChange={setFolderModalOpen}
        currentRoot={customRoot}
        defaultHomeDir={overview?.homeDir ?? '/home/user'}
        disks={overview?.disks ?? []}
        onApplyRoot={(root) => setCustomRoot(root)}
        t={t}
      />

      <SettingsModal
        open={settingsModalOpen}
        onOpenChange={setSettingsModalOpen}
        lang={lang}
        onChangeLang={handleChangeLang}
        protectedEntries={protectedEntries}
        onAddProtectedPath={handleAddProtectedPath}
        onRemoveProtectedPath={handleRemoveProtectedPath}
        cpuBrand={overview?.cpuBrand ?? 'x86_64'}
        cpuCores={overview?.cpuCores ?? 4}
        osName={overview?.osName ?? 'Desktop OS'}
        t={t}
      />
    </div>
  );
};

export default App;
