import React, { useMemo, useState } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { motion } from 'framer-motion';
import {
  Bot,
  Check,
  Flame,
  Loader2,
  ShieldCheck,
  Sparkles,
  Terminal,
  Wand2,
  X,
} from 'lucide-react';
import {
  ActiveView,
  AiStorageItem,
  DevJunkItem,
  DiskTelemetry,
  SystemCacheItem,
  TrashTarget,
} from '../types/onyx';
import { TranslationSet } from '../lib/i18n';
import { cn, formatBytes } from '../lib/format';

interface SmartHealthBannerProps {
  primaryDisk?: DiskTelemetry;
  devItems: DevJunkItem[];
  cacheItems: SystemCacheItem[];
  aiItems: AiStorageItem[];
  protectedSet: Set<string>;
  isScanning: boolean;
  onNavigate: (view: ActiveView) => void;
  onExecuteAutopilot: (targets: TrashTarget[]) => Promise<void>;
  t: TranslationSet;
}

export const SmartHealthBanner: React.FC<SmartHealthBannerProps> = ({
  primaryDisk,
  devItems,
  cacheItems,
  aiItems,
  protectedSet,
  isScanning,
  onNavigate,
  onExecuteAutopilot,
  t,
}) => {
  const [modalOpen, setModalOpen] = useState(false);
  const [includeCache, setIncludeCache] = useState(true);
  const [includeStaleDev, setIncludeStaleDev] = useState(true);
  const [includeAiSdk, setIncludeAiSdk] = useState(true);
  const [running, setRunning] = useState(false);

  const safeCaches = useMemo(
    () =>
      cacheItems.filter(
        (c) => !c.isProtected && !protectedSet.has(c.path.toLowerCase())
      ),
    [cacheItems, protectedSet]
  );

  const staleDevItems = useMemo(
    () =>
      devItems.filter(
        (d) =>
          d.modifiedDaysAgo >= 7 &&
          !d.isProtected &&
          !protectedSet.has(d.path.toLowerCase())
      ),
    [devItems, protectedSet]
  );

  const safeAiSdkItems = useMemo(
    () =>
      aiItems.filter(
        (a) =>
          a.safeAutoSelect &&
          !a.isVirtualDisk &&
          !a.isProtected &&
          !protectedSet.has(a.path.toLowerCase())
      ),
    [aiItems, protectedSet]
  );

  const cacheBytes = useMemo(
    () => safeCaches.reduce((s, i) => s + i.sizeBytes, 0),
    [safeCaches]
  );
  const staleDevBytes = useMemo(
    () => staleDevItems.reduce((s, i) => s + i.sizeBytes, 0),
    [staleDevItems]
  );
  const safeAiSdkBytes = useMemo(
    () => safeAiSdkItems.reduce((s, i) => s + i.sizeBytes, 0),
    [safeAiSdkItems]
  );
  const totalAiBytes = useMemo(
    () =>
      aiItems
        .filter((a) => !a.isVirtualDisk && !a.isProtected)
        .reduce((s, i) => s + i.sizeBytes, 0),
    [aiItems]
  );

  const selectedAutopilotBytes =
    (includeCache ? cacheBytes : 0) +
    (includeStaleDev ? staleDevBytes : 0) +
    (includeAiSdk ? safeAiSdkBytes : 0);

  const totalSweepable = cacheBytes + staleDevBytes + safeAiSdkBytes;

  // Compute Storage Health Score (0 - 100)
  const { score, grade, statusLabel, toneClass } = useMemo(() => {
    let s = 100;
    const diskPct = primaryDisk?.usagePercent ?? 45;
    if (diskPct > 92) s -= 28;
    else if (diskPct > 85) s -= 18;
    else if (diskPct > 75) s -= 8;

    const reclaimGb =
      (cacheBytes + staleDevBytes + safeAiSdkBytes) / (1024 * 1024 * 1024);
    if (reclaimGb > 25) s -= 24;
    else if (reclaimGb > 10) s -= 16;
    else if (reclaimGb > 3) s -= 9;
    else if (reclaimGb > 0.5) s -= 4;

    const clamped = Math.max(38, Math.min(100, Math.round(s)));
    if (clamped >= 92) {
      return {
        score: clamped,
        grade: 'A+',
        statusLabel: t.healthOptimal,
        toneClass: 'border-emerald-400/30 bg-emerald-500/12 text-emerald-300',
      };
    }
    if (clamped >= 80) {
      return {
        score: clamped,
        grade: 'A',
        statusLabel: t.healthOptimal,
        toneClass: 'border-emerald-400/25 bg-emerald-500/10 text-emerald-300',
      };
    }
    if (clamped >= 65) {
      return {
        score: clamped,
        grade: 'B',
        statusLabel: t.healthAttention,
        toneClass: 'border-amber-400/30 bg-amber-500/12 text-amber-200',
      };
    }
    return {
      score: clamped,
      grade: 'C',
      statusLabel: t.healthCritical,
      toneClass: 'border-rose-400/35 bg-rose-500/12 text-rose-200',
    };
  }, [primaryDisk, cacheBytes, staleDevBytes, safeAiSdkBytes, t]);

  const handleConfirmSweep = async () => {
    const seen = new Set<string>();
    const targets: TrashTarget[] = [];

    const pushUnique = (tItem: TrashTarget) => {
      const k = tItem.path.toLowerCase();
      if (!seen.has(k)) {
        seen.add(k);
        targets.push(tItem);
      }
    };

    if (includeCache) {
      for (const c of safeCaches) {
        pushUnique({
          path: c.path,
          contentsOnly: c.cleanContentsOnly,
          expectedBytes: c.sizeBytes,
        });
      }
    }
    if (includeStaleDev) {
      for (const d of staleDevItems) {
        pushUnique({
          path: d.path,
          contentsOnly: false,
          expectedBytes: d.sizeBytes,
        });
      }
    }
    if (includeAiSdk) {
      for (const a of safeAiSdkItems) {
        pushUnique({
          path: a.path,
          contentsOnly: a.cleanContentsOnly,
          expectedBytes: a.sizeBytes,
        });
      }
    }

    if (targets.length === 0) {
      setModalOpen(false);
      return;
    }

    setRunning(true);
    try {
      await onExecuteAutopilot(targets);
      setModalOpen(false);
    } finally {
      setRunning(false);
    }
  };

  return (
    <>
      <motion.div
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ type: 'spring', stiffness: 380, damping: 32 }}
        className="col-span-12 flex flex-wrap items-center justify-between gap-4 rounded-[20px] border border-white/10 bg-gradient-to-r from-[#0C0C12] via-[#09090D] to-[#0B0B10] px-5 py-3.5 shadow-bento"
      >
        {/* Left: Health Grade + Score */}
        <div className="flex items-center gap-3.5">
          <div
            className={cn(
              'flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border font-mono text-base font-bold',
              toneClass
            )}
          >
            {grade}
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="text-xs font-semibold text-white">
                {t.healthScoreLabel}:{' '}
                <span className="font-mono text-zinc-200">{score}/100</span>
              </span>
              <span className="rounded-full border border-white/10 bg-white/[0.04] px-2 py-0.5 text-[10px] font-medium text-zinc-300">
                {statusLabel}
              </span>
            </div>
            <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-zinc-400">
              <span className="inline-flex items-center gap-1">
                <Flame size={11} className="text-amber-400" />
                {t.segCache}:{' '}
                <strong className="font-mono font-medium text-zinc-200">
                  {formatBytes(cacheBytes, 1)}
                </strong>
              </span>
              <span className="text-zinc-700">·</span>
              <span className="inline-flex items-center gap-1">
                <Terminal size={11} className="text-indigo-400" />
                {t.segDev} (&gt;7d):{' '}
                <strong className="font-mono font-medium text-zinc-200">
                  {formatBytes(staleDevBytes, 1)}
                </strong>
              </span>
              <span className="text-zinc-700">·</span>
              <button
                type="button"
                onClick={() => onNavigate('ai')}
                className="inline-flex items-center gap-1 text-cyan-300 transition-colors hover:text-cyan-200"
              >
                <Bot size={11} />
                <span>{t.navAiHygiene}:</span>
                <strong className="font-mono font-medium">
                  {formatBytes(totalAiBytes, 1)}
                </strong>
              </button>
            </div>
          </div>
        </div>

        {/* Right: 1-Click Smart Autopilot Sweep */}
        <div className="flex items-center gap-2.5">
          <motion.button
            type="button"
            whileHover={{ scale: 1.015 }}
            whileTap={{ scale: 0.97 }}
            disabled={isScanning || running}
            onClick={() => setModalOpen(true)}
            className="inline-flex items-center gap-2 rounded-full border border-indigo-400/35 bg-gradient-to-r from-indigo-500/20 via-cyan-500/15 to-emerald-500/15 px-4 py-2 text-xs font-semibold text-white shadow-[0_0_24px_rgba(99,102,241,0.18)] transition-all hover:border-indigo-300/60 disabled:opacity-50"
          >
            <Wand2 size={13} className="text-cyan-300" />
            <span>{running ? t.autopilotRunning : t.autopilotBtn}</span>
            {totalSweepable > 0 && (
              <span className="rounded-full bg-white/10 px-2 py-0.5 font-mono text-[10.5px] text-emerald-300 tabular-nums">
                +{formatBytes(totalSweepable, 1)}
              </span>
            )}
          </motion.button>
        </div>
      </motion.div>

      {/* Autopilot Confirmation Modal */}
      <Dialog.Root open={modalOpen} onOpenChange={setModalOpen}>
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm" />
          <Dialog.Content className="fixed left-1/2 top-1/2 z-50 w-[92vw] max-w-lg -translate-x-1/2 -translate-y-1/2 rounded-[22px] border border-white/15 bg-[#0B0B0F] p-6 shadow-2xl focus:outline-none">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-indigo-400/30 bg-indigo-500/15 text-indigo-200">
                  <Wand2 size={17} />
                </div>
                <div>
                  <Dialog.Title className="text-base font-semibold text-white">
                    {t.autopilotModalTitle}
                  </Dialog.Title>
                  <Dialog.Description className="mt-0.5 text-xs text-zinc-400">
                    {t.autopilotModalDesc}
                  </Dialog.Description>
                </div>
              </div>
              <Dialog.Close className="rounded-lg p-1.5 text-zinc-400 hover:bg-white/10 hover:text-white">
                <X size={16} />
              </Dialog.Close>
            </div>

            {totalSweepable === 0 ? (
              <div className="mt-5 flex flex-col items-center justify-center rounded-2xl border border-dashed border-white/10 bg-[#050507] p-6 text-center">
                <Sparkles size={24} className="text-emerald-400" />
                <p className="mt-2.5 text-sm font-medium text-white">
                  {t.autopilotNothingTitle}
                </p>
                <p className="mt-1 text-xs text-zinc-400">
                  {t.autopilotNothingDesc}
                </p>
              </div>
            ) : (
              <div className="mt-5 space-y-2.5">
                {[
                  {
                    key: 'cache',
                    checked: includeCache,
                    toggle: () => setIncludeCache((v) => !v),
                    label: t.autopilotBucketCache,
                    count: safeCaches.length,
                    bytes: cacheBytes,
                  },
                  {
                    key: 'dev',
                    checked: includeStaleDev,
                    toggle: () => setIncludeStaleDev((v) => !v),
                    label: t.autopilotBucketDev,
                    count: staleDevItems.length,
                    bytes: staleDevBytes,
                  },
                  {
                    key: 'ai',
                    checked: includeAiSdk,
                    toggle: () => setIncludeAiSdk((v) => !v),
                    label: t.autopilotBucketAiSdk,
                    count: safeAiSdkItems.length,
                    bytes: safeAiSdkBytes,
                  },
                ].map((bucket) => (
                  <button
                    key={bucket.key}
                    type="button"
                    disabled={bucket.count === 0}
                    onClick={bucket.toggle}
                    className={cn(
                      'flex w-full items-center justify-between gap-3 rounded-2xl border px-4 py-3 text-left transition-colors',
                      bucket.count === 0
                        ? 'cursor-not-allowed border-white/[0.05] bg-[#050507]/50 opacity-45'
                        : bucket.checked
                          ? 'border-white/20 bg-white/[0.04]'
                          : 'border-white/[0.08] bg-[#050507] opacity-65 hover:opacity-100'
                    )}
                  >
                    <div className="flex items-center gap-3">
                      <div
                        className={cn(
                          'flex h-4 w-4 shrink-0 items-center justify-center rounded-[5px] border',
                          bucket.checked && bucket.count > 0
                            ? 'border-white bg-white text-black'
                            : 'border-zinc-700 bg-zinc-950'
                        )}
                      >
                        {bucket.checked && bucket.count > 0 && (
                          <Check size={11} strokeWidth={3} />
                        )}
                      </div>
                      <div>
                        <div className="text-xs font-medium text-white">
                          {bucket.label}
                        </div>
                        <div className="font-mono text-[11px] text-zinc-500">
                          {bucket.count} {t.itemsCountSuffix}
                        </div>
                      </div>
                    </div>
                    <span className="font-mono text-xs font-semibold text-emerald-300 tabular-nums">
                      {formatBytes(bucket.bytes, 2)}
                    </span>
                  </button>
                ))}
              </div>
            )}

            <div className="mt-5 flex items-center justify-between gap-3 border-t border-white/[0.08] pt-4">
              <span className="inline-flex items-center gap-1.5 text-[11px] text-zinc-400">
                <ShieldCheck size={13} className="text-emerald-400" />
                {t.safeRecycleBadge}
              </span>

              <div className="flex items-center gap-2">
                <Dialog.Close className="rounded-full border border-white/10 px-4 py-2 text-xs text-zinc-300 hover:border-white/25 hover:text-white">
                  {t.close}
                </Dialog.Close>
                {totalSweepable > 0 && (
                  <button
                    type="button"
                    disabled={selectedAutopilotBytes === 0 || running}
                    onClick={handleConfirmSweep}
                    className="inline-flex items-center gap-2 rounded-full bg-white px-4 py-2 text-xs font-semibold text-zinc-950 hover:bg-zinc-200 disabled:opacity-50"
                  >
                    {running && <Loader2 size={13} className="animate-spin" />}
                    <span>
                      {t.autopilotConfirmBtn} (
                      {formatBytes(selectedAutopilotBytes, 1)})
                    </span>
                  </button>
                )}
              </div>
            </div>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </>
  );
};
