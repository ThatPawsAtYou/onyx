import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import {
  Download,
  Archive,
  FileVideo,
  FileBox,
  HardDrive,
  Trash2,
  RefreshCw,
  Search,
  Clock,
  ShieldCheck,
  Package,
} from 'lucide-react';
import { DownloadsReport, DownloadsItem } from '../types/onyx';
import { cn, formatBytes } from '../lib/format';
import { runDownloadsScan, moveTargetsToTrash } from '../lib/bridge';
import { BentoCard } from './BentoCard';
import { SquircleIcon } from './SquircleIcon';

interface DownloadsViewProps {
  t: any;
  lang: 'ru' | 'en';
  onNotify: (msg: string, tone?: 'emerald' | 'rose' | 'indigo') => void;
  onReveal: (path: string) => void;
}

function categoryIcon(cat: string) {
  switch (cat) {
    case 'installer': return Package;
    case 'archive': return Archive;
    case 'media': return FileVideo;
    case 'disk_image': return HardDrive;
    default: return FileBox;
  }
}

export const DownloadsView: React.FC<DownloadsViewProps> = ({ t, lang, onNotify, onReveal }) => {
  const [report, setReport] = useState<DownloadsReport | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [filter, setFilter] = useState<string>('');
  const [catFilter, setCatFilter] = useState<string>('all');
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [threshold, setThreshold] = useState<number>(30);
  const [cleaning, setCleaning] = useState<boolean>(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const r = await runDownloadsScan(threshold);
      setReport(r);
      setSelected(new Set());
    } catch (e) {
      onNotify(e instanceof Error ? e.message : String(e), 'rose');
    } finally {
      setLoading(false);
    }
  }, [threshold, onNotify]);

  useEffect(() => { load(); }, [load]);

  const filtered = useMemo(() => {
    if (!report) return [];
    let base = report.items;
    if (catFilter !== 'all') base = base.filter(i => i.category === catFilter);
    if (filter.trim()) {
      const q = filter.toLowerCase();
      base = base.filter(i => i.name.toLowerCase().includes(q) || i.path.toLowerCase().includes(q));
    }
    return base;
  }, [report, filter, catFilter]);

  const toggle = (id: string) => {
    setSelected(prev => {
      const n = new Set(prev);
      if (n.has(id)) n.delete(id); else n.add(id);
      return n;
    });
  };

  const handleClean = async () => {
    if (selected.size === 0 || !report) return;
    const targets = filtered.filter(i => selected.has(i.id) && !i.isProtected).map(i => ({ path: i.path }));
    if (targets.length === 0) {
      onNotify(lang === 'ru' ? 'Нечего удалять' : 'Nothing to remove', 'rose');
      return;
    }
    setCleaning(true);
    try {
      const res = await moveTargetsToTrash(targets, 'downloads');
      onNotify(lang === 'ru' ? `В корзину: ${res.deletedCount} файлов (${formatBytes(res.freedBytes)})` : `Trashed ${res.deletedCount} files (${formatBytes(res.freedBytes)})`, 'emerald');
      await load();
    } catch (e) {
      onNotify(e instanceof Error ? e.message : String(e), 'rose');
    } finally { setCleaning(false); }
  };

  const categories: Array<{ id: string; label: string }> = [
    { id: 'all', label: lang === 'ru' ? 'Все' : 'All' },
    { id: 'installer', label: 'Installers' },
    { id: 'archive', label: 'Archives' },
    { id: 'media', label: 'Media' },
    { id: 'disk_image', label: 'Disk Images' },
  ];

  return (
    <div className="space-y-4">
      <BentoCard className="p-6" delay={0.02}>
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <SquircleIcon icon={Download} tone="obsidian" size="md" />
            <div>
              <h2 className="text-[16px] font-semibold tracking-[-0.02em] text-white">
                {lang === 'ru' ? 'Полочка Загрузок' : 'Downloads Shelf'}
              </h2>
              <p className="text-xs text-zinc-400">
                {lang === 'ru' ? 'Устаревшие установщики и медиа из Загрузок' : 'Stale installers & media in Downloads'}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <select
              value={threshold}
              onChange={(e) => setThreshold(Number(e.target.value))}
              className="rounded-full border border-white/10 bg-[#050507] px-3 py-1.5 text-xs text-zinc-300 focus:border-white/20 focus:outline-none"
            >
              <option value={7}>7d+</option>
              <option value={30}>30d+</option>
              <option value={90}>90d+</option>
            </select>
            <button type="button" onClick={load} disabled={loading} className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.04] px-3 py-1.5 text-xs font-medium text-zinc-300 hover:text-white disabled:opacity-50">
              <RefreshCw size={12} className={loading ? 'animate-spin' : ''} /> {t.rescanCache}
            </button>
          </div>
        </div>

        {report && (
          <div className="mt-4 grid grid-cols-3 gap-2">
            <div className="rounded-xl border border-white/[0.06] bg-white/[0.02] px-3 py-2">
              <div className="text-[11px] text-zinc-400">{lang === 'ru' ? 'Всего файлов' : 'Total Files'}</div>
              <div className="font-mono text-sm font-semibold text-white">{report.totalCount}</div>
            </div>
            <div className="rounded-xl border border-amber-500/20 bg-amber-500/10 px-3 py-2">
              <div className="text-[11px] text-amber-300">{lang === 'ru' ? 'Устарело' : 'Stale'} ({threshold}d+)</div>
              <div className="font-mono text-sm font-semibold text-white">{report.staleCount} · {formatBytes(report.staleBytes)}</div>
            </div>
            <div className="rounded-xl border border-white/[0.06] bg-white/[0.02] px-3 py-2">
              <div className="text-[11px] text-zinc-400">{lang === 'ru' ? 'Размер' : 'Size'}</div>
              <div className="font-mono text-sm font-semibold text-white">{formatBytes(report.totalBytes)}</div>
            </div>
          </div>
        )}

        <div className="mt-4 flex flex-wrap items-center gap-2">
          <div className="flex gap-1 rounded-full border border-white/10 bg-[#050507] p-1">
            {categories.map(c => (
              <button key={c.id} type="button" onClick={() => setCatFilter(c.id)} className={cn('rounded-full px-3 py-1 text-xs font-medium transition-colors', catFilter===c.id ? 'bg-white text-black' : 'text-zinc-400 hover:text-zinc-200')}>
                {c.label}
              </button>
            ))}
          </div>
          <div className="relative ml-auto flex items-center gap-2">
            <Search size={14} className="pointer-events-none absolute left-3 text-zinc-500" />
            <input value={filter} onChange={e=>setFilter(e.target.value)} placeholder={lang==='ru' ? 'Поиск файлов...' : 'Search files...'} className="w-[200px] rounded-full border border-white/10 bg-[#0A0A0D] py-1.5 pl-8 pr-3 text-xs text-white placeholder-zinc-500 focus:border-white/20 focus:outline-none" />
          </div>
          <button type="button" onClick={()=>setSelected(new Set(filtered.filter(i=>!i.isProtected).map(i=>i.id)))} className="rounded-full border border-white/10 bg-white/[0.04] px-3 py-1.5 text-xs text-zinc-300 hover:text-white">{lang==='ru' ? 'Выбрать' : 'Select stale'}</button>
          <button type="button" onClick={handleClean} disabled={selected.size===0 || cleaning} className="inline-flex items-center gap-1.5 rounded-full bg-rose-500 px-4 py-1.5 text-xs font-semibold text-white hover:bg-rose-400 disabled:bg-zinc-800 disabled:text-zinc-500">
            <Trash2 size={12} />
            {cleaning ? (lang==='ru'?'Удаление...':'Removing...') : `${lang==='ru'?'В корзину':'Trash'} (${selected.size})`}
          </button>
        </div>

        {loading ? (
          <div className="mt-6 space-y-2">{Array.from({length:5}).map((_,i)=><div key={i} className="h-12 animate-pulse rounded-xl bg-white/5" />)}</div>
        ) : filtered.length===0 ? (
          <div className="mt-8 rounded-xl border border-dashed border-white/10 bg-white/[0.02] px-6 py-8 text-center text-sm text-zinc-400">
            {lang==='ru' ? 'Нет файлов по фильтру' : 'No files match the filter'}
          </div>
        ) : (
          <div className="mt-4 max-h-[520px] space-y-1.5 overflow-auto pr-1">
            {filtered.map(item => {
              const Icon = categoryIcon(item.category);
              return (
                <motion.div key={item.id} layout className={cn('flex items-center gap-3 rounded-xl border px-3 py-2.5', selected.has(item.id) ? 'border-indigo-400/40 bg-indigo-500/10' : 'border-white/[0.06] bg-white/[0.02] hover:border-white/10', item.isProtected && 'opacity-60')}>
                  <input type="checkbox" checked={selected.has(item.id)} onChange={()=>toggle(item.id)} disabled={item.isProtected} className="h-4 w-4 rounded border-white/20 bg-black text-indigo-500" />
                  <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-white/10 bg-zinc-900 text-zinc-300">
                    <Icon size={14} />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-xs font-medium text-white">{item.name}</div>
                    <div className="flex items-center gap-2 text-[11px] text-zinc-500">
                      <span className="font-mono text-white">{formatBytes(item.sizeBytes)}</span>
                      <span>·</span>
                      <span className={item.isStale ? 'text-amber-300' : 'text-zinc-400'}><Clock size={10} className="inline" /> {item.modifiedDaysAgo}d</span>
                      <span className="rounded-full bg-white/10 px-1.5 py-0.5 text-[10px] text-zinc-300">{item.categoryLabel}</span>
                      {item.isProtected && <span className="inline-flex items-center gap-1 rounded-full border border-amber-500/30 bg-amber-500/10 px-1.5 py-0.5 text-[10px] text-amber-300"><ShieldCheck size={10} /> Protected</span>}
                    </div>
                  </div>
                  <button type="button" onClick={()=>onReveal(item.path)} className="hidden sm:inline-flex rounded-full border border-white/10 bg-white/[0.04] px-3 py-1 text-[11px] text-zinc-300 hover:text-white">{lang==='ru' ? 'Показать' : 'Reveal'}</button>
                </motion.div>
              );
            })}
          </div>
        )}
        {report && <div className="mt-3 text-[11px] text-zinc-500">{report.scannedRoot} · {report.durationMs} ms · threshold {report.thresholdDays}d</div>}
      </BentoCard>
    </div>
  );
};
