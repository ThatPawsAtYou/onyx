import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import {
  FolderX,
  FileX2,
  Trash2,
  ShieldCheck,
  RefreshCw,
  Search,
  Layers,
  AlertTriangle,
  CheckCircle2,
} from 'lucide-react';
import { EmptyFolderItem, EmptyScanReport } from '../types/onyx';
import { TranslationSet } from '../lib/i18n';
import { cn } from '../lib/format';
import { runEmptyFoldersScan, moveTargetsToTrash } from '../lib/bridge';
import { BentoCard } from './BentoCard';
import { SquircleIcon } from './SquircleIcon';

interface EmptyFoldersViewProps {
  customRoot?: string;
  t: TranslationSet;
  lang: 'ru' | 'en';
  onNotify: (msg: string, tone?: 'emerald' | 'rose' | 'indigo') => void;
  onReveal: (path: string) => void;
  onProtect: (path: string) => void;
  onContextMenu: (e: React.MouseEvent, item: { name: string; path: string; isDir: boolean }) => void;
}

export const EmptyFoldersView: React.FC<EmptyFoldersViewProps> = ({
  customRoot,
  t,
  lang,
  onNotify,
  onReveal,
  onProtect,
  onContextMenu,
}) => {
  const [report, setReport] = useState<EmptyScanReport | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [filter, setFilter] = useState<string>('');
  const [tab, setTab] = useState<'empty' | 'zero'>('empty');
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [cleaning, setCleaning] = useState<boolean>(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const r = await runEmptyFoldersScan(customRoot || undefined);
      setReport(r);
      setSelected(new Set());
    } catch (e) {
      onNotify(e instanceof Error ? e.message : String(e), 'rose');
    } finally {
      setLoading(false);
    }
  }, [customRoot, onNotify]);

  useEffect(() => {
    load();
  }, [load]);

  const list: EmptyFolderItem[] = useMemo(() => {
    if (!report) return [];
    const base = tab === 'empty' ? report.emptyFolders : report.zeroByteFiles;
    if (!filter.trim()) return base;
    const q = filter.toLowerCase();
    return base.filter((i) => i.path.toLowerCase().includes(q));
  }, [report, tab, filter]);

  const toggle = (id: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleAll = () => {
    if (selected.size === list.length) setSelected(new Set());
    else setSelected(new Set(list.filter(i => !i.isProtected).map(i => i.id)));
  };

  const handleClean = async () => {
    if (selected.size === 0 || !report) return;
    const targets = list
      .filter((i) => selected.has(i.id) && !i.isProtected)
      .map((i) => ({ path: i.path }));
    if (targets.length === 0) {
      onNotify(lang === 'ru' ? 'Нет выбранных незащищённых путей' : 'No selectable protected-checked items', 'rose');
      return;
    }
    setCleaning(true);
    try {
      const res = await moveTargetsToTrash(targets, 'empty_folders');
      onNotify(
        lang === 'ru' ? `Удалено ${res.deletedCount} объектов` : `Removed ${res.deletedCount} items`,
        'emerald'
      );
      await load();
    } catch (e) {
      onNotify(e instanceof Error ? e.message : String(e), 'rose');
    } finally {
      setCleaning(false);
    }
  };

  return (
    <div className="space-y-4">
      <BentoCard className="p-6" delay={0.02}>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <SquircleIcon icon={FolderX} tone="obsidian" size="md" />
            <div>
              <h2 className="text-[16px] font-semibold tracking-[-0.02em] text-white">
                {lang === 'ru' ? 'Пустые папки и Zero-Byte файлы' : 'Empty Folders & Zero-Byte Files'}
              </h2>
              <p className="text-xs text-zinc-400">
                {lang === 'ru'
                  ? 'Остатки от удалённых программ и прерванных загрузок'
                  : 'Leftovers from uninstalled apps & interrupted downloads'}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={load}
              disabled={loading}
              className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.04] px-3 py-1.5 text-xs font-medium text-zinc-300 hover:border-white/20 hover:text-white disabled:opacity-50"
            >
              <RefreshCw size={12} className={loading ? 'animate-spin' : ''} />
              {loading ? t.scanning : t.rescanCache}
            </button>
          </div>
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-2">
          <div className="flex rounded-full border border-white/10 bg-[#050507] p-1">
            <button
              type="button"
              onClick={() => setTab('empty')}
              className={cn(
                'rounded-full px-3 py-1 text-xs font-medium transition-colors',
                tab === 'empty' ? 'bg-white text-black' : 'text-zinc-400 hover:text-zinc-200'
              )}
            >
              <span className="inline-flex items-center gap-1">
                <FolderX size={12} /> {lang === 'ru' ? 'Пустые папки' : 'Empty Folders'} ({report?.emptyFolders.length ?? 0})
              </span>
            </button>
            <button
              type="button"
              onClick={() => setTab('zero')}
              className={cn(
                'rounded-full px-3 py-1 text-xs font-medium transition-colors',
                tab === 'zero' ? 'bg-white text-black' : 'text-zinc-400 hover:text-zinc-200'
              )}
            >
              <span className="inline-flex items-center gap-1">
                <FileX2 size={12} /> Zero-Byte ({report?.zeroByteFiles.length ?? 0})
              </span>
            </button>
          </div>

          <div className="relative ml-auto flex items-center gap-2">
            <Search size={14} className="pointer-events-none absolute left-3 text-zinc-500" />
            <input
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
              placeholder={lang === 'ru' ? 'Фильтр по пути...' : 'Filter by path...'}
              className="w-[220px] rounded-full border border-white/10 bg-[#0A0A0D] py-1.5 pl-8 pr-3 text-xs text-white placeholder-zinc-500 focus:border-white/20 focus:outline-none"
            />
          </div>

          <button
            type="button"
            onClick={toggleAll}
            className="rounded-full border border-white/10 bg-white/[0.04] px-3 py-1.5 text-xs font-medium text-zinc-300 hover:text-white"
          >
            {selected.size === list.length ? (lang === 'ru' ? 'Снять выбор' : 'Clear') : lang === 'ru' ? 'Выбрать все' : 'Select all'}
          </button>

          <button
            type="button"
            onClick={handleClean}
            disabled={selected.size === 0 || cleaning}
            className="inline-flex items-center gap-1.5 rounded-full bg-rose-500 px-4 py-1.5 text-xs font-semibold text-white hover:bg-rose-400 disabled:bg-zinc-800 disabled:text-zinc-500"
          >
            <Trash2 size={12} />
            {cleaning ? (lang === 'ru' ? 'Удаление...' : 'Removing...') : `${lang === 'ru' ? 'Удалить' : 'Remove'} (${selected.size})`}
          </button>
        </div>

        {loading ? (
          <div className="mt-6 space-y-2">
            {Array.from({ length: 5 }).map((_, i) => (
              <div key={i} className="h-12 animate-pulse rounded-xl bg-white/5" />
            ))}
          </div>
        ) : list.length === 0 ? (
          <div className="mt-8 flex flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-white/10 bg-white/[0.02] px-6 py-10 text-center">
            <CheckCircle2 size={22} className="text-emerald-400" />
            <div className="text-sm font-medium text-white">
              {lang === 'ru' ? 'Пустых объектов не найдено' : 'No empty clutter found'}
            </div>
            <div className="text-xs text-zinc-400">
              {lang === 'ru'
                ? 'В выбранной директории нет пустых папок или zero-byte файлов.'
                : 'Selected root has no empty folders or zero-byte files.'}
            </div>
          </div>
        ) : (
          <div className="mt-4 max-h-[520px] space-y-1.5 overflow-auto pr-1">
            {list.map((item) => (
              <motion.div
                key={item.id}
                layout
                onContextMenu={(e) =>
                  onContextMenu(e, { name: item.path.split('/').pop() || item.path, path: item.path, isDir: item.kind === 'empty_dir' })
                }
                className={cn(
                  'flex items-center gap-3 rounded-xl border px-3 py-2.5 transition-colors',
                  selected.has(item.id)
                    ? 'border-indigo-400/40 bg-indigo-500/10'
                    : 'border-white/[0.06] bg-white/[0.02] hover:border-white/10',
                  item.isProtected && 'opacity-60'
                )}
              >
                <input
                  type="checkbox"
                  checked={selected.has(item.id)}
                  onChange={() => toggle(item.id)}
                  disabled={item.isProtected}
                  className="h-4 w-4 rounded border-white/20 bg-black text-indigo-500 focus:ring-indigo-500"
                />
                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-white/10 bg-zinc-900 text-zinc-300">
                  {item.kind === 'empty_dir' ? <FolderX size={14} /> : <FileX2 size={14} />}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="truncate font-mono text-xs font-medium text-white">
                    {item.path}
                  </div>
                  <div className="flex items-center gap-2 text-[11px] text-zinc-500">
                    <span className="inline-flex items-center gap-1">
                      <Layers size={10} />
                      depth {item.depth}
                    </span>
                    <span>·</span>
                    <span>
                      {item.modifiedDaysAgo === 0 ? (lang === 'ru' ? 'сегодня' : 'today') : `${item.modifiedDaysAgo} ${lang === 'ru' ? 'дн. назад' : 'days ago'}`}
                    </span>
                    {item.isProtected && (
                      <span className="inline-flex items-center gap-1 rounded-full border border-amber-500/30 bg-amber-500/10 px-1.5 py-0.5 text-[10px] font-medium text-amber-300">
                        <ShieldCheck size={10} /> {lang === 'ru' ? 'Защищено' : 'Protected'}
                      </span>
                    )}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onReveal(item.path)}
                  className="hidden sm:inline-flex rounded-full border border-white/10 bg-white/[0.04] px-2.5 py-1 text-[11px] font-medium text-zinc-300 hover:text-white sm:visible"
                >
                  {lang === 'ru' ? 'Показать' : 'Reveal'}
                </button>
                <button
                  type="button"
                  onClick={() => onProtect(item.path)}
                  className="hidden sm:inline-flex rounded-full border border-white/10 bg-white/[0.04] px-2.5 py-1 text-[11px] font-medium text-zinc-300 hover:text-white"
                >
                  {lang === 'ru' ? 'Защитить' : 'Protect'}
                </button>
              </motion.div>
            ))}
          </div>
        )}

        {report && (
          <div className="mt-3 flex items-center gap-2 text-[11px] text-zinc-500">
            <span className="inline-flex items-center gap-1">
              <AlertTriangle size={11} />
              {lang === 'ru' ? 'Сканировано:' : 'Scanned:'} {report.scannedRoot}
            </span>
            <span>·</span>
            <span>{report.durationMs} ms</span>
            <span>·</span>
            <span>{report.totalEmpty} {lang === 'ru' ? 'пустых объектов' : 'empty items'}</span>
          </div>
        )}
      </BentoCard>
    </div>
  );
};
