import React, {
  useCallback,
  useDeferredValue,
  useEffect,
  useMemo,
  useState,
} from 'react';
import { motion } from 'framer-motion';
import {
  Bot,
  Boxes,
  Check,
  ClipboardCopy,
  Container,
  FileWarning,
  FolderOpen,
  FolderX,
  Globe,
  Layers,
  Link2Off,
  Loader2,
  RefreshCw,
  Search,
  Shield,
  Sparkles,
  Trash2,
  Wand2,
  Zap,
} from 'lucide-react';
import {
  AiStorageItem,
  AiStorageReport,
  ContextMenuTarget,
  HygieneReport,
  TrashTarget,
} from '../types/onyx';
import { TranslationSet } from '../lib/i18n';
import { cn, formatBytes, formatCompactCount } from '../lib/format';
import { runAiStorageScan, runWorkspaceHygieneScan } from '../lib/bridge';
import { BentoCard } from './BentoCard';
import { SquircleIcon, SquircleTone } from './SquircleIcon';

interface AiAndHygieneViewProps {
  customRoot: string;
  initialAiReport?: AiStorageReport | null;
  protectedSet: Set<string>;
  onToggleProtect: (path: string, currentlyProtected: boolean) => Promise<void>;
  onInspectSpaceLens: (path: string) => void;
  onRevealPath: (path: string) => void;
  onCopyCompactCmd: (cmd: string) => void;
  onCleanTargets: (targets: TrashTarget[], category: string) => Promise<void>;
  onOpenContextMenu: (
    e: React.MouseEvent,
    item: Omit<ContextMenuTarget, 'x' | 'y'>
  ) => void;
  onAiReportUpdated?: (report: AiStorageReport) => void;
  t: TranslationSet;
}

export const AiAndHygieneView: React.FC<AiAndHygieneViewProps> = ({
  customRoot,
  initialAiReport = null,
  protectedSet,
  onToggleProtect,
  onInspectSpaceLens,
  onRevealPath,
  onCopyCompactCmd,
  onCleanTargets,
  onOpenContextMenu,
  onAiReportUpdated,
  t,
}) => {
  const [subTab, setSubTab] = useState<'ai' | 'hygiene'>('ai');
  const [aiReport, setAiReport] = useState<AiStorageReport | null>(
    initialAiReport
  );
  const [hygieneReport, setHygieneReport] = useState<HygieneReport | null>(
    null
  );
  const [isScanningAi, setIsScanningAi] = useState<boolean>(!initialAiReport);
  const [isScanningHygiene, setIsScanningHygiene] = useState<boolean>(false);
  const [isCleaning, setIsCleaning] = useState<boolean>(false);

  const [aiCategory, setAiCategory] = useState<string>('all');
  const [hygieneCategory, setHygieneCategory] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const deferredSearch = useDeferredValue(searchQuery);

  const [selectedAiPaths, setSelectedAiPaths] = useState<Set<string>>(() => {
    const init = new Set<string>();
    for (const item of initialAiReport?.items ?? []) {
      if (item.safeAutoSelect && !item.isVirtualDisk && !item.isProtected) {
        init.add(item.path);
      }
    }
    return init;
  });
  const [selectedHygienePaths, setSelectedHygienePaths] = useState<Set<string>>(
    new Set()
  );

  const loadAi = useCallback(async () => {
    setIsScanningAi(true);
    try {
      const rep = await runAiStorageScan();
      setAiReport(rep);
      onAiReportUpdated?.(rep);
      const next = new Set<string>();
      for (const item of rep.items) {
        if (
          item.safeAutoSelect &&
          !item.isVirtualDisk &&
          !item.isProtected &&
          !protectedSet.has(item.path.toLowerCase())
        ) {
          next.add(item.path);
        }
      }
      setSelectedAiPaths(next);
    } finally {
      setIsScanningAi(false);
    }
  }, [onAiReportUpdated, protectedSet]);

  const loadHygiene = useCallback(async () => {
    setIsScanningHygiene(true);
    try {
      const rep = await runWorkspaceHygieneScan(customRoot || undefined);
      setHygieneReport(rep);
      const next = new Set<string>();
      for (const item of rep.items) {
        if (!item.isProtected && !protectedSet.has(item.path.toLowerCase())) {
          next.add(item.path);
        }
      }
      setSelectedHygienePaths(next);
    } finally {
      setIsScanningHygiene(false);
    }
  }, [customRoot, protectedSet]);

  useEffect(() => {
    if (!initialAiReport) {
      loadAi();
    }
  }, []);

  useEffect(() => {
    if (subTab === 'hygiene' && !hygieneReport) {
      loadHygiene();
    }
  }, [subTab, customRoot]);

  const filteredAiItems = useMemo(() => {
    const q = deferredSearch.trim().toLowerCase();
    return (aiReport?.items ?? []).filter((item) => {
      if (aiCategory !== 'all' && item.category !== aiCategory) return false;
      if (
        q &&
        !item.title.toLowerCase().includes(q) &&
        !item.ecosystem.toLowerCase().includes(q) &&
        !item.path.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [aiReport, aiCategory, deferredSearch]);

  const filteredHygieneItems = useMemo(() => {
    const q = deferredSearch.trim().toLowerCase();
    return (hygieneReport?.items ?? []).filter((item) => {
      if (hygieneCategory !== 'all' && item.category !== hygieneCategory) {
        return false;
      }
      if (
        q &&
        !item.name.toLowerCase().includes(q) &&
        !item.path.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [hygieneReport, hygieneCategory, deferredSearch]);

  const selectedAiBytes = useMemo(() => {
    let sum = 0;
    for (const item of aiReport?.items ?? []) {
      const prot = item.isProtected || protectedSet.has(item.path.toLowerCase());
      if (!prot && !item.isVirtualDisk && selectedAiPaths.has(item.path)) {
        sum += item.sizeBytes;
      }
    }
    return sum;
  }, [aiReport, selectedAiPaths, protectedSet]);

  const selectedHygieneCount = useMemo(() => {
    let cnt = 0;
    for (const item of hygieneReport?.items ?? []) {
      const prot = item.isProtected || protectedSet.has(item.path.toLowerCase());
      if (!prot && selectedHygienePaths.has(item.path)) {
        cnt += 1;
      }
    }
    return cnt;
  }, [hygieneReport, selectedHygienePaths, protectedSet]);

  const toggleAiItem = (item: AiStorageItem, isProt: boolean) => {
    if (isProt || item.isVirtualDisk) return;
    setSelectedAiPaths((prev) => {
      const next = new Set(prev);
      if (next.has(item.path)) next.delete(item.path);
      else next.add(item.path);
      return next;
    });
  };

  const toggleHygieneItem = (path: string, isProt: boolean) => {
    if (isProt) return;
    setSelectedHygienePaths((prev) => {
      const next = new Set(prev);
      if (next.has(path)) next.delete(path);
      else next.add(path);
      return next;
    });
  };

  const handleCleanAi = async () => {
    const targets: TrashTarget[] = (aiReport?.items ?? [])
      .filter(
        (i) =>
          !i.isVirtualDisk &&
          !i.isProtected &&
          !protectedSet.has(i.path.toLowerCase()) &&
          selectedAiPaths.has(i.path)
      )
      .map((i) => ({
        path: i.path,
        contentsOnly: i.cleanContentsOnly,
        expectedBytes: i.sizeBytes,
      }));
    if (targets.length === 0) return;

    setIsCleaning(true);
    try {
      await onCleanTargets(targets, 'ai_toolchains');
      await loadAi();
    } finally {
      setIsCleaning(false);
    }
  };

  const handleCleanHygiene = async () => {
    const targets: TrashTarget[] = (hygieneReport?.items ?? [])
      .filter(
        (i) =>
          !i.isProtected &&
          !protectedSet.has(i.path.toLowerCase()) &&
          selectedHygienePaths.has(i.path)
      )
      .map((i) => ({
        path: i.path,
        contentsOnly: false,
        expectedBytes: i.sizeBytes,
      }));
    if (targets.length === 0) return;

    setIsCleaning(true);
    try {
      await onCleanTargets(targets, 'workspace_hygiene');
      await loadHygiene();
    } finally {
      setIsCleaning(false);
    }
  };

  const getAiVisual = (
    cat: string
  ): { icon: typeof Bot; tone: SquircleTone } => {
    switch (cat) {
      case 'ai_models':
        return { icon: Bot, tone: 'indigo' };
      case 'headless_browsers':
        return { icon: Globe, tone: 'cyan' };
      case 'sdk_toolchains':
        return { icon: Boxes, tone: 'amber' };
      default:
        return { icon: Container, tone: 'emerald' };
    }
  };

  const aiCatTabs = [
    { id: 'all', label: t.aiCatAll },
    { id: 'ai_models', label: t.aiCatModels },
    { id: 'headless_browsers', label: t.aiCatBrowsers },
    { id: 'sdk_toolchains', label: t.aiCatSdk },
    { id: 'containers_vms', label: t.aiCatContainers },
  ];

  const isCurrentScanning =
    subTab === 'ai' ? isScanningAi : isScanningHygiene;

  return (
    <div className="grid grid-cols-12 gap-4">
      {/* Header Bento Card */}
      <BentoCard className="col-span-12 p-6" delay={0.02}>
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <SquircleIcon icon={Bot} tone="cyan" size="lg" />
            <div>
              <h2 className="text-[17px] font-semibold tracking-[-0.02em] text-white">
                {t.aiTitle}
              </h2>
              <p className="text-xs text-zinc-400">{t.aiSubtitle}</p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1 rounded-full border border-white/10 bg-[#050507] p-1">
              <button
                type="button"
                onClick={() => setSubTab('ai')}
                className={cn(
                  'inline-flex items-center gap-1.5 rounded-full px-3.5 py-1 text-xs font-medium transition-colors',
                  subTab === 'ai'
                    ? 'bg-white text-black'
                    : 'text-zinc-400 hover:text-white'
                )}
              >
                <Bot size={12} />
                <span>{t.tabAiModels}</span>
                <span className="font-mono text-[10px] opacity-75">
                  ({aiReport?.items.length ?? 0})
                </span>
              </button>
              <button
                type="button"
                onClick={() => setSubTab('hygiene')}
                className={cn(
                  'inline-flex items-center gap-1.5 rounded-full px-3.5 py-1 text-xs font-medium transition-colors',
                  subTab === 'hygiene'
                    ? 'bg-white text-black'
                    : 'text-zinc-400 hover:text-white'
                )}
              >
                <Sparkles size={12} />
                <span>{t.tabHygiene}</span>
                {hygieneReport && (
                  <span className="font-mono text-[10px] opacity-75">
                    ({hygieneReport.totalCount})
                  </span>
                )}
              </button>
            </div>

            <span className="inline-flex items-center gap-1 rounded-full border border-white/10 bg-white/[0.03] px-2.5 py-1 font-mono text-[11px] text-zinc-400">
              <Zap size={11} className="text-cyan-300" />
              {subTab === 'ai'
                ? aiReport?.durationMs ?? 0
                : hygieneReport?.durationMs ?? 0}{' '}
              ms
            </span>

            <motion.button
              type="button"
              whileTap={{ scale: 0.95 }}
              onClick={() => (subTab === 'ai' ? loadAi() : loadHygiene())}
              className="rounded-full border border-white/10 bg-white/[0.03] p-2 text-zinc-400 hover:border-white/25 hover:text-white"
            >
              <RefreshCw
                size={13}
                className={cn(isCurrentScanning && 'animate-spin')}
              />
            </motion.button>
          </div>
        </div>

        {/* KPI Cards */}
        {subTab === 'ai' ? (
          <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="rounded-[15px] border border-white/[0.08] bg-[#050507]/85 p-3.5">
              <span className="text-[11px] text-zinc-500">
                {t.aiReclaimableLabel}
              </span>
              <p className="mt-1 font-mono text-[22px] font-semibold text-white tabular-nums">
                {formatBytes(aiReport?.totalReclaimableBytes ?? 0, 2)}
              </p>
            </div>
            <div className="rounded-[15px] border border-white/[0.08] bg-[#050507]/85 p-3.5">
              <span className="text-[11px] text-zinc-500">
                {t.aiVirtualDisksLabel}
              </span>
              <p className="mt-1 font-mono text-[22px] font-semibold text-indigo-300 tabular-nums">
                {formatBytes(aiReport?.totalVirtualDiskBytes ?? 0, 2)}
              </p>
            </div>
            <div className="flex items-center justify-between rounded-[15px] border border-white/10 bg-[#050507]/85 p-3.5">
              <div>
                <span className="text-[11px] text-zinc-500">
                  {t.selectedLabel}
                </span>
                <p className="mt-1 font-mono text-[20px] font-semibold text-emerald-400 tabular-nums">
                  {formatBytes(selectedAiBytes, 2)}
                </p>
              </div>
              <motion.button
                type="button"
                whileTap={{ scale: 0.97 }}
                disabled={isCleaning || selectedAiBytes === 0}
                onClick={handleCleanAi}
                className={cn(
                  'inline-flex items-center gap-2 rounded-full px-4 py-2.5 text-xs font-semibold transition-all',
                  selectedAiBytes > 0 && !isCleaning
                    ? 'bg-white text-black hover:bg-zinc-200'
                    : 'cursor-not-allowed border border-white/10 bg-zinc-900 text-zinc-500'
                )}
              >
                {isCleaning ? (
                  <Loader2 size={13} className="animate-spin" />
                ) : (
                  <Trash2 size={13} />
                )}
                <span>{t.cleanSelected}</span>
              </motion.button>
            </div>
          </div>
        ) : (
          <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-5">
            {[
              {
                id: 'empty_dir',
                label: t.hygieneEmptyDirs,
                count: hygieneReport?.emptyDirsCount ?? 0,
                icon: FolderX,
              },
              {
                id: 'broken_symlink',
                label: t.hygieneBrokenLinks,
                count: hygieneReport?.brokenLinksCount ?? 0,
                icon: Link2Off,
              },
              {
                id: 'os_clutter',
                label: t.hygieneOsClutter,
                count: hygieneReport?.osClutterCount ?? 0,
                icon: Boxes,
              },
              {
                id: 'temp_logs',
                label: t.hygieneTempLogs,
                count: hygieneReport?.tempLogsCount ?? 0,
                icon: FileWarning,
              },
            ].map((card) => {
              const Icon = card.icon;
              const active = hygieneCategory === card.id;
              return (
                <button
                  key={card.id}
                  type="button"
                  onClick={() =>
                    setHygieneCategory((prev) =>
                      prev === card.id ? 'all' : card.id
                    )
                  }
                  className={cn(
                    'rounded-[15px] border p-3 text-left transition-colors',
                    active
                      ? 'border-cyan-400/40 bg-cyan-500/10'
                      : 'border-white/[0.08] bg-[#050507]/85 hover:border-white/20'
                  )}
                >
                  <div className="flex items-center justify-between text-[11px] text-zinc-400">
                    <span className="truncate">{card.label}</span>
                    <Icon size={12} className="shrink-0 text-zinc-500" />
                  </div>
                  <div className="mt-1 font-mono text-xl font-semibold text-white tabular-nums">
                    {card.count}
                  </div>
                </button>
              );
            })}

            <div className="col-span-2 sm:col-span-1 flex items-center justify-between rounded-[15px] border border-white/10 bg-[#050507]/85 p-3">
              <div>
                <span className="text-[11px] text-zinc-500">
                  {t.selectedLabel}
                </span>
                <p className="mt-0.5 font-mono text-lg font-semibold text-emerald-400 tabular-nums">
                  {selectedHygieneCount}
                </p>
              </div>
              <button
                type="button"
                disabled={isCleaning || selectedHygieneCount === 0}
                onClick={handleCleanHygiene}
                className={cn(
                  'inline-flex items-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-semibold transition-all',
                  selectedHygieneCount > 0 && !isCleaning
                    ? 'bg-white text-black hover:bg-zinc-200'
                    : 'cursor-not-allowed border border-white/10 bg-zinc-900 text-zinc-500'
                )}
              >
                {isCleaning ? (
                  <Loader2 size={12} className="animate-spin" />
                ) : (
                  <Trash2 size={12} />
                )}
                <span>{t.cleanHygieneBtn}</span>
              </button>
            </div>
          </div>
        )}
      </BentoCard>

      {/* Main List Card */}
      <BentoCard className="col-span-12 p-6" delay={0.05}>
        <div className="mb-3.5 flex flex-wrap items-center justify-between gap-2">
          {subTab === 'ai' ? (
            <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
              {aiCatTabs.map((tab) => {
                const active = aiCategory === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setAiCategory(tab.id)}
                    className={cn(
                      'whitespace-nowrap rounded-full px-3 py-1 text-xs font-medium transition-colors',
                      active
                        ? 'bg-white text-black'
                        : 'border border-white/10 bg-[#050507] text-zinc-400 hover:text-white'
                    )}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>
          ) : (
            <div className="flex items-center gap-2 text-xs text-zinc-400">
              <span className="font-mono text-[11px] text-zinc-500">
                {hygieneReport?.scannedRoot}
              </span>
              {hygieneReport && hygieneReport.items.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    if (selectedHygieneCount === hygieneReport.items.length) {
                      setSelectedHygienePaths(new Set());
                    } else {
                      setSelectedHygienePaths(
                        new Set(
                          hygieneReport.items
                            .filter((i) => !i.isProtected)
                            .map((i) => i.path)
                        )
                      );
                    }
                  }}
                  className="text-xs font-medium text-cyan-300 hover:text-cyan-200"
                >
                  {selectedHygieneCount === hygieneReport.items.length
                    ? t.deselectAll
                    : t.selectAll}
                </button>
              )}
            </div>
          )}

          <div className="flex items-center gap-2">
            {subTab === 'ai' && (
              <button
                type="button"
                onClick={() => {
                  const safe = new Set<string>();
                  for (const item of aiReport?.items ?? []) {
                    if (
                      item.safeAutoSelect &&
                      !item.isVirtualDisk &&
                      !item.isProtected &&
                      !protectedSet.has(item.path.toLowerCase())
                    ) {
                      safe.add(item.path);
                    }
                  }
                  setSelectedAiPaths(safe);
                }}
                className="inline-flex items-center gap-1.5 rounded-full border border-indigo-400/30 bg-indigo-500/10 px-3 py-1.5 text-xs font-medium text-indigo-200 hover:border-indigo-300/50 hover:text-white"
              >
                <Wand2 size={12} />
                <span>{t.aiAutoSelectSafe}</span>
              </button>
            )}

            <div className="relative w-56">
              <Search
                size={13}
                className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-zinc-500"
              />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={t.searchFilesPlaceholder}
                className="w-full rounded-[12px] border border-white/10 bg-[#050507] py-1.5 pl-8 pr-3 text-xs text-zinc-200 placeholder-zinc-600 focus:border-white/25 focus:outline-none"
              />
            </div>
          </div>
        </div>

        {isCurrentScanning ? (
          <div className="flex h-64 items-center justify-center gap-2 text-xs text-zinc-400">
            <Loader2 size={16} className="animate-spin text-cyan-400" />
            <span>{t.scanning}</span>
          </div>
        ) : subTab === 'ai' ? (
          filteredAiItems.length === 0 ? (
            <div className="flex h-60 flex-col items-center justify-center text-center">
              <SquircleIcon icon={Sparkles} tone="emerald" size="lg" />
              <p className="mt-3 text-sm font-medium text-zinc-200">
                {t.aiEmptyTitle}
              </p>
              <p className="mt-1 max-w-md text-xs text-zinc-500">
                {t.aiEmptyDesc}
              </p>
            </div>
          ) : (
            <div className="max-h-[450px] space-y-2 overflow-y-auto pr-1">
              {filteredAiItems.map((item) => {
                const isProt =
                  item.isProtected || protectedSet.has(item.path.toLowerCase());
                const checked =
                  !isProt &&
                  !item.isVirtualDisk &&
                  selectedAiPaths.has(item.path);
                const visual = getAiVisual(item.category);

                return (
                  <div
                    key={item.id}
                    onClick={() => toggleAiItem(item, isProt)}
                    onContextMenu={(e) => {
                      e.preventDefault();
                      onOpenContextMenu(e, {
                        name: item.title,
                        path: item.path,
                        isDir: !item.isVirtualDisk,
                        sizeBytes: item.sizeBytes,
                        isProtected: isProt || item.isVirtualDisk,
                      });
                    }}
                    className={cn(
                      'group/ai flex cursor-pointer items-center justify-between gap-3 rounded-[14px] border p-3.5 transition-all',
                      item.isVirtualDisk
                        ? 'border-indigo-400/20 bg-indigo-500/[0.04]'
                        : isProt
                          ? 'border-emerald-500/20 bg-emerald-500/[0.03] opacity-75'
                          : checked
                            ? 'border-white/[0.16] bg-white/[0.035]'
                            : 'border-white/[0.06] bg-[#050507]/65 hover:border-white/15'
                    )}
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      {!item.isVirtualDisk && (
                        <div
                          className={cn(
                            'flex h-4 w-4 shrink-0 items-center justify-center rounded-[5px] border transition-colors',
                            isProt
                              ? 'border-emerald-400/40 bg-emerald-500/15 text-emerald-300'
                              : checked
                                ? 'border-white bg-white text-black'
                                : 'border-zinc-700 bg-transparent'
                          )}
                        >
                          {isProt ? (
                            <Shield size={10} />
                          ) : (
                            checked && <Check size={11} strokeWidth={3} />
                          )}
                        </div>
                      )}

                      <SquircleIcon
                        icon={visual.icon}
                        tone={visual.tone}
                        size="sm"
                      />

                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="truncate text-[13px] font-medium text-zinc-100">
                            {item.title}
                          </span>
                          <span className="rounded-md border border-white/10 bg-white/[0.04] px-1.5 py-0.5 text-[10px] text-zinc-300">
                            {item.ecosystem}
                          </span>
                          {item.isVirtualDisk && (
                            <span className="rounded-md border border-indigo-400/30 bg-indigo-500/15 px-1.5 py-0.5 text-[10px] font-medium text-indigo-200">
                              {t.virtualDiskBadge}
                            </span>
                          )}
                          {isProt && (
                            <span className="rounded-md border border-emerald-400/30 bg-emerald-500/10 px-1.5 py-0.5 text-[10px] text-emerald-300">
                              {t.protectedBadge}
                            </span>
                          )}
                        </div>
                        <div className="mt-0.5 flex items-center gap-2 text-[11px] text-zinc-500">
                          <span className="max-w-[320px] truncate font-mono">
                            {item.path}
                          </span>
                          <span>·</span>
                          <span>
                            {formatCompactCount(item.fileCount)} {t.filesUnit}
                          </span>
                          <span>·</span>
                          <span>
                            {item.modifiedDaysAgo === 0
                              ? t.today
                              : `${item.modifiedDaysAgo} ${t.daysAgo}`}
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-1.5">
                      {item.isVirtualDisk && item.compactHint && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onCopyCompactCmd(item.compactHint!);
                          }}
                          className="inline-flex items-center gap-1 rounded-lg border border-indigo-400/30 bg-indigo-500/15 px-2.5 py-1 text-[11px] font-medium text-indigo-200 hover:bg-indigo-500/25"
                        >
                          <ClipboardCopy size={11} />
                          <span>{t.copyCompactCmd}</span>
                        </button>
                      )}

                      {!item.isVirtualDisk && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onInspectSpaceLens(item.path);
                          }}
                          className="rounded-lg border border-white/10 bg-zinc-900/90 p-1.5 text-zinc-400 opacity-0 transition-all group-hover/ai:opacity-100 hover:border-cyan-400/35 hover:text-cyan-200"
                          title={t.ctxOpenSpaceLens}
                        >
                          <Layers size={12} />
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onToggleProtect(item.path, isProt);
                        }}
                        className={cn(
                          'rounded-lg border p-1.5 transition-all',
                          isProt
                            ? 'border-emerald-400/35 bg-emerald-500/15 text-emerald-300'
                            : 'border-white/10 bg-zinc-900/90 text-zinc-400 opacity-0 group-hover/ai:opacity-100 hover:border-emerald-400/35 hover:text-emerald-300'
                        )}
                      >
                        <Shield size={12} />
                      </button>

                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onRevealPath(item.path);
                        }}
                        className="rounded-lg border border-white/10 bg-zinc-900/90 p-1.5 text-zinc-400 opacity-0 transition-all group-hover/ai:opacity-100 hover:border-white/25 hover:text-white"
                      >
                        <FolderOpen size={12} />
                      </button>

                      <span className="min-w-[74px] text-right font-mono text-[13px] font-semibold text-white tabular-nums">
                        {formatBytes(item.sizeBytes, 2)}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          )
        ) : filteredHygieneItems.length === 0 ? (
          <div className="flex h-60 flex-col items-center justify-center text-center">
            <SquircleIcon icon={Sparkles} tone="emerald" size="lg" />
            <p className="mt-3 text-sm font-medium text-zinc-200">
              {t.hygieneEmptyStateTitle}
            </p>
            <p className="mt-1 max-w-md text-xs text-zinc-500">
              {t.hygieneEmptyStateDesc}
            </p>
          </div>
        ) : (
          <div className="max-h-[450px] space-y-1.5 overflow-y-auto pr-1">
            {filteredHygieneItems.map((item) => {
              const isProt =
                item.isProtected || protectedSet.has(item.path.toLowerCase());
              const checked = !isProt && selectedHygienePaths.has(item.path);
              return (
                <div
                  key={item.id}
                  onClick={() => toggleHygieneItem(item.path, isProt)}
                  className={cn(
                    'group/hyg flex cursor-pointer items-center justify-between gap-3 rounded-xl border px-3.5 py-2.5 transition-colors',
                    checked
                      ? 'border-white/15 bg-white/[0.03]'
                      : 'border-white/[0.06] bg-[#050507]/65 opacity-70 hover:opacity-100'
                  )}
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <div
                      className={cn(
                        'flex h-4 w-4 shrink-0 items-center justify-center rounded-[5px] border',
                        checked
                          ? 'border-white bg-white text-black'
                          : 'border-zinc-700 bg-transparent'
                      )}
                    >
                      {checked && <Check size={11} strokeWidth={3} />}
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="truncate font-mono text-xs font-medium text-zinc-100">
                          {item.name}
                        </span>
                        <span className="rounded border border-white/10 bg-white/[0.04] px-1.5 py-0.5 text-[10px] text-zinc-400">
                          {item.category}
                        </span>
                      </div>
                      <div className="truncate font-mono text-[11px] text-zinc-500 max-w-[460px]">
                        {item.parentDir}
                      </div>
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onRevealPath(item.parentDir || item.path);
                      }}
                      className="rounded-lg p-1.5 text-zinc-500 opacity-0 group-hover/hyg:opacity-100 hover:bg-white/10 hover:text-white"
                    >
                      <FolderOpen size={13} />
                    </button>
                    <span className="min-w-[60px] text-right font-mono text-xs text-zinc-300 tabular-nums">
                      {item.sizeBytes > 0
                        ? formatBytes(item.sizeBytes, 1)
                        : '0 B'}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </BentoCard>
    </div>
  );
};
