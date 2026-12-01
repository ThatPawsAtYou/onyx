import React, { useCallback, useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import {
  Rocket,
  AlertTriangle,
  Cpu,
  Settings,
  RefreshCw,
  Search,
  CheckCircle2,
} from 'lucide-react';
import { StartupReport } from '../types/onyx';
import { cn } from '../lib/format';
import { runStartupAppsScan } from '../lib/bridge';
import { BentoCard } from './BentoCard';
import { SquircleIcon } from './SquircleIcon';

interface StartupAppsViewProps {
  t: any;
  lang: 'ru' | 'en';
  onNotify: (msg: string, tone?: 'emerald' | 'rose' | 'indigo') => void;
}

export const StartupAppsView: React.FC<StartupAppsViewProps> = ({ t, lang, onNotify }) => {
  const [report, setReport] = useState<StartupReport | null>(null);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const r = await runStartupAppsScan();
      setReport(r);
    } catch (e) {
      onNotify(e instanceof Error ? e.message : String(e), 'rose');
    } finally {
      setLoading(false);
    }
  }, [onNotify]);

  useEffect(() => { load(); }, [load]);

  const filtered = report
    ? report.items.filter((i) => !filter.trim() || i.name.toLowerCase().includes(filter.toLowerCase()) || i.publisher.toLowerCase().includes(filter.toLowerCase()))
    : [];

  return (
    <div className="space-y-4">
      <BentoCard className="p-6" delay={0.02}>
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <SquircleIcon icon={Rocket} tone="obsidian" size="md" />
            <div>
              <h2 className="text-[16px] font-semibold tracking-[-0.02em] text-white">
                {lang === 'ru' ? 'Автозагрузка и Фоновые приложения' : 'Startup & Background Apps'}
              </h2>
              <p className="text-xs text-zinc-400">
                {lang === 'ru'
                  ? 'Влияние на старт системы и потребление RAM (autostart, systemd, реестр)'
                  : 'Boot impact & RAM usage (autostart, systemd, registry)'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={load}
            disabled={loading}
            className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.04] px-3 py-1.5 text-xs font-medium text-zinc-300 hover:text-white disabled:opacity-50"
          >
            <RefreshCw size={12} className={loading ? 'animate-spin' : ''} />
            {t.rescanCache}
          </button>
        </div>

        {report && (
          <div className="mt-4 grid grid-cols-3 gap-2">
            <div className="rounded-xl border border-white/[0.06] bg-white/[0.02] px-3 py-2">
              <div className="text-[11px] text-zinc-400">{lang === 'ru' ? 'Всего записей' : 'Total Entries'}</div>
              <div className="font-mono text-sm font-semibold text-white">{report.totalCount}</div>
            </div>
            <div className="rounded-xl border border-emerald-500/20 bg-emerald-500/10 px-3 py-2">
              <div className="text-[11px] text-emerald-300">{lang === 'ru' ? 'Включено' : 'Enabled'}</div>
              <div className="font-mono text-sm font-semibold text-white">{report.enabledCount}</div>
            </div>
            <div className="rounded-xl border border-amber-500/20 bg-amber-500/10 px-3 py-2">
              <div className="text-[11px] text-amber-300">{lang === 'ru' ? 'Высокая нагрузка' : 'High Impact'}</div>
              <div className="font-mono text-sm font-semibold text-white">{report.highImpactCount}</div>
            </div>
          </div>
        )}

        <div className="mt-4 flex items-center gap-2">
          <div className="relative flex-1">
            <Search size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-zinc-500" />
            <input
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
              placeholder={lang === 'ru' ? 'Поиск по имени или издателю...' : 'Search by name or publisher...'}
              className="w-full rounded-full border border-white/10 bg-[#0A0A0D] py-2 pl-9 pr-4 text-xs text-white placeholder-zinc-500 focus:border-white/20 focus:outline-none"
            />
          </div>
        </div>

        {loading ? (
          <div className="mt-6 space-y-2">{Array.from({ length: 6 }).map((_, i) => <div key={i} className="h-16 animate-pulse rounded-xl bg-white/5" />)}</div>
        ) : filtered.length === 0 ? (
          <div className="mt-8 flex flex-col items-center gap-2 rounded-xl border border-dashed border-white/10 bg-white/[0.02] px-6 py-10 text-center">
            <CheckCircle2 size={20} className="text-emerald-400" />
            <div className="text-sm font-medium text-white">{lang === 'ru' ? 'Автозагрузка чиста' : 'No heavy startup entries'}</div>
            <div className="text-xs text-zinc-400">{lang === 'ru' ? 'Нет записей с высоким влиянием на загрузку.' : 'No high-impact startup entries detected.'}</div>
          </div>
        ) : (
          <div className="mt-4 space-y-1.5">
            {filtered.map((item) => (
              <motion.div
                key={item.id}
                layout
                className={cn(
                  'flex items-start gap-3 rounded-xl border px-3 py-3',
                  item.impactLabel === 'high' ? 'border-amber-500/25 bg-amber-500/10' : item.impactLabel === 'medium' ? 'border-white/10 bg-white/[0.03]' : 'border-white/[0.06] bg-white/[0.02]'
                )}
              >
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-white/10 bg-zinc-900 text-zinc-200">
                  <Rocket size={14} />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="truncate text-sm font-medium text-white">{item.name}</span>
                    <span
                      className={cn(
                        'shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide',
                        item.impactLabel === 'high'
                          ? 'bg-amber-500 text-black'
                          : item.impactLabel === 'medium'
                            ? 'bg-zinc-700 text-white'
                            : 'bg-zinc-800 text-zinc-300'
                      )}
                    >
                      {item.impactLabel} · {item.impactScore}
                    </span>
                    {!item.enabled && (
                      <span className="rounded-full border border-white/15 bg-white/5 px-2 py-0.5 text-[10px] text-zinc-400">
                        disabled
                      </span>
                    )}
                  </div>
                  <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[11px] text-zinc-500">
                    <span className="inline-flex items-center gap-1">
                      <Cpu size={11} />
                      {item.publisher}
                    </span>
                    <span>·</span>
                    <span className="truncate font-mono text-[11px] text-zinc-400">{item.source}</span>
                  </div>
                  {item.command && <div className="mt-1 truncate font-mono text-[11px] text-zinc-500">{item.command}</div>}
                  <div className="mt-1 font-mono text-[11px] text-zinc-600">{item.location}</div>
                </div>
                <span
                  className={cn(
                    'hidden sm:inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-medium',
                    item.enabled ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300' : 'border-white/15 bg-white/5 text-zinc-400'
                  )}
                >
                  {item.enabled ? <CheckCircle2 size={11} /> : <Settings size={11} />} {item.enabled ? (lang === 'ru' ? 'Вкл' : 'On') : 'Off'}
                </span>
              </motion.div>
            ))}
          </div>
        )}

        {report && <div className="mt-3 text-[11px] text-zinc-500">{report.durationMs} ms · {report.totalCount} entries</div>}
      </BentoCard>

      <BentoCard className="p-4" delay={0.05}>
        <div className="flex items-start gap-2 text-xs text-zinc-400">
          <AlertTriangle size={14} className="mt-0.5 shrink-0 text-amber-400" />
          <p>
            {lang === 'ru'
              ? 'Отключение автозагрузки требует осторожности — Onyx показывает влияние, но не отключает элементы напрямую в v1.2.0. Используйте настройки ОС для отключения.'
              : 'Disabling startup entries requires caution — Onyx surfaces impact in v1.2.0 without direct toggling. Use OS settings to disable entries.'}
          </p>
        </div>
      </BentoCard>
    </div>
  );
};
