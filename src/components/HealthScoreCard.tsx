import React from 'react';
import { motion } from 'framer-motion';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  HeartPulse,
  ShieldAlert,
  Sparkles,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import { HealthScoreReport } from '../types/onyx';
import { TranslationSet } from '../lib/i18n';
import { cn, formatBytes } from '../lib/format';
import { BentoCard } from './BentoCard';
import { SquircleIcon } from './SquircleIcon';

interface HealthScoreCardProps {
  report: HealthScoreReport | null;
  loading?: boolean;
  t: TranslationSet;
  lang: 'ru' | 'en';
  onAction: (targetPath?: string | null, action?: string) => void;
}

function scoreColor(score: number): string {
  if (score >= 90) return '#10b981';
  if (score >= 75) return '#14b8a6';
  if (score >= 50) return '#f59e0b';
  if (score >= 25) return '#f97316';
  return '#fb7185';
}

function severityColor(sev: string): string {
  switch (sev) {
    case 'critical': return 'border-rose-500/30 bg-rose-500/10 text-rose-300';
    case 'high': return 'border-amber-500/30 bg-amber-500/10 text-amber-300';
    case 'medium': return 'border-sky-500/30 bg-sky-500/10 text-sky-300';
    default: return 'border-white/10 bg-white/[0.03] text-zinc-300';
  }
}

export const HealthScoreCard: React.FC<HealthScoreCardProps> = ({
  report,
  loading,
  t,
  lang,
  onAction,
}) => {
  if (loading) {
    return (
      <BentoCard className="col-span-12 p-6" delay={0.03}>
        <div className="flex items-center gap-3">
          <div className="h-10 w-10 animate-pulse rounded-xl bg-white/10" />
          <div className="space-y-2">
            <div className="h-4 w-32 animate-pulse rounded bg-white/10" />
            <div className="h-3 w-48 animate-pulse rounded bg-white/10" />
          </div>
        </div>
      </BentoCard>
    );
  }

  if (!report) {
    return (
      <BentoCard className="col-span-12 p-6" delay={0.03}>
        <div className="flex items-center gap-3 text-zinc-400">
          <HeartPulse size={18} />
          <span className="text-sm">Health data unavailable</span>
        </div>
      </BentoCard>
    );
  }

  const pct = report.score;
  const radius = 52;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference - (pct / 100) * circumference;
  const color = scoreColor(pct);

  return (
    <BentoCard className="col-span-12 p-6" delay={0.03}>
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-3">
          <SquircleIcon icon={HeartPulse} tone="obsidian" size="md" />
          <div>
            <h2 className="text-[15px] font-semibold tracking-[-0.02em] text-white">
              {lang === 'ru' ? 'Индекс здоровья системы' : 'System Health Score'}
            </h2>
            <p className="text-xs text-zinc-400">
              {lang === 'ru'
                ? 'Оценка чистоты, свободного места и автозагрузки'
                : 'Cleanliness, free space & startup impact rating'}
            </p>
          </div>
        </div>
        <span
          className={cn(
            'inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-medium',
            pct >= 75
              ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
              : pct >= 50
                ? 'border-amber-500/30 bg-amber-500/10 text-amber-300'
                : 'border-rose-500/30 bg-rose-500/10 text-rose-300'
          )}
        >
          {report.trend === 'stable' ? (
            <TrendingUp size={12} />
          ) : report.trend === 'critical' ? (
            <TrendingDown size={12} />
          ) : (
            <Activity size={12} />
          )}
          {lang === 'ru' ? report.gradeRu : report.grade}
        </span>
      </div>

      <div className="mt-5 flex flex-col lg:flex-row items-stretch gap-5">
        <div className="flex shrink-0 flex-col items-center gap-3">
          <div className="relative flex h-[132px] w-[132px] items-center justify-center">
            <svg className="h-full w-full -rotate-90" viewBox="0 0 132 132">
              <circle
                cx="66"
                cy="66"
                r={radius}
                fill="none"
                stroke="rgba(255,255,255,0.07)"
                strokeWidth="10"
              />
              <motion.circle
                cx="66"
                cy="66"
                r={radius}
                fill="none"
                stroke={color}
                strokeWidth="10"
                strokeLinecap="round"
                strokeDasharray={circumference}
                initial={{ strokeDashoffset: circumference }}
                animate={{ strokeDashoffset: offset }}
                transition={{ type: 'spring', stiffness: 90, damping: 18 }}
                style={{ filter: `drop-shadow(0 0 8px ${color}55)` }}
              />
            </svg>
            <div className="absolute flex flex-col items-center">
              <span className="font-mono text-[28px] font-bold tracking-[-0.04em] text-white tabular-nums">
                {pct}
              </span>
              <span className="text-[10px] font-medium uppercase tracking-widest text-zinc-500">
                / 100
              </span>
            </div>
          </div>
          <div className="rounded-full border border-white/10 bg-white/[0.04] px-3 py-1 text-[11px] font-medium text-zinc-300">
            {report.reclaimableBytes > 0
              ? `${formatBytes(report.reclaimableBytes)} reclaimable`
              : lang === 'ru'
                ? 'Система чиста'
                : 'System clean'}
          </div>
          <div className="flex items-center gap-2 text-[11px] text-zinc-500">
            <span className="inline-flex items-center gap-1">
              <ShieldAlert size={11} />
              {report.totalRecommendations} {lang === 'ru' ? 'советов' : 'insights'}
            </span>
            <span>·</span>
            <span>{report.durationMs} ms</span>
          </div>
        </div>

        <div className="flex-1 space-y-2">
          {report.recommendations.length === 0 ? (
            <div className="flex items-center gap-2 rounded-xl border border-emerald-500/20 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-200">
              <CheckCircle2 size={16} />
              <span>
                {lang === 'ru'
                  ? 'Отлично! Система в порядке — мусора и переполнения не обнаружено.'
                  : 'Great! No major clutter or disk pressure detected.'}
              </span>
            </div>
          ) : (
            report.recommendations.slice(0, 4).map((rec) => (
              <motion.button
                key={rec.id}
                type="button"
                whileTap={{ scale: 0.98 }}
                onClick={() => onAction(rec.targetPath, rec.id)}
                className={cn(
                  'flex w-full items-start gap-3 rounded-xl border px-3.5 py-3 text-left transition-colors hover:border-white/15',
                  severityColor(rec.severity)
                )}
              >
                <div className="mt-0.5 shrink-0">
                  {rec.severity === 'critical' ? (
                    <AlertTriangle size={14} />
                  ) : rec.severity === 'high' ? (
                    <Sparkles size={14} />
                  ) : (
                    <Activity size={14} />
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-medium leading-tight text-white">
                    {lang === 'ru' ? rec.titleRu : rec.title}
                  </div>
                  <div className="mt-0.5 text-xs leading-snug opacity-80">
                    {lang === 'ru' ? rec.descriptionRu : rec.description}
                  </div>
                  {rec.reclaimableBytes > 0 && (
                    <div className="mt-1 inline-flex rounded-full bg-white/10 px-2 py-0.5 font-mono text-[11px] text-white">
                      {formatBytes(rec.reclaimableBytes)}
                    </div>
                  )}
                </div>
                <span className="shrink-0 rounded-full bg-white px-2.5 py-1 text-[11px] font-semibold text-black">
                  {lang === 'ru' ? rec.actionLabelRu : rec.actionLabel}
                </span>
              </motion.button>
            ))
          )}
          {report.recommendations.length > 4 && (
            <div className="text-center text-xs text-zinc-500">
              +{report.recommendations.length - 4} {lang === 'ru' ? 'ещё рекомендаций' : 'more insights'}
            </div>
          )}
        </div>
      </div>
    </BentoCard>
  );
};
