import React, { useEffect, useRef, useState } from 'react';
import {
  Award,
  BarChart3,
  Check,
  Copy,
  Download,
  Flame,
  Gauge,
  RotateCcw,
  Swords,
  Trash2,
  Trophy,
  Upload,
  X,
} from 'lucide-react';
import {
  computeCareerSummary,
  exportLocalProfileSave,
  importLocalProfileSave,
  loadCareerStats,
  resetAllLocalProgression,
  type LocalCareerStats,
  type ProfileImportResult,
} from '../engine/careerStats';
import type { RecentMatchHistoryState } from '../engine/matchHistory';
import { loadPersonalBests } from '../physics/personalBests';
import { useModalAccessibility } from '../engine/useModalAccessibility';

interface CareerStatsModalProps {
  isOpen: boolean;
  onClose: () => void;
  careerStats: LocalCareerStats;
  recentMatchHistory: RecentMatchHistoryState;
  resolveBallInfo: (ballId: string) => { name: string; emoji: string };
  onResetComplete: (resetState: ReturnType<typeof resetAllLocalProgression>) => void;
  onImportComplete: (imported: NonNullable<ProfileImportResult['state']>) => void;
  onUiClick?: (variant?: 'click' | 'confirm') => void;
}

export const CareerStatsModal: React.FC<CareerStatsModalProps> = ({
  isOpen,
  onClose,
  careerStats,
  recentMatchHistory,
  resolveBallInfo,
  onResetComplete,
  onImportComplete,
  onUiClick,
}) => {
  const [confirmResetStep, setConfirmResetStep] = useState<boolean>(false);
  const [exportStatus, setExportStatus] = useState<'idle' | 'copied'>('idle');
  const [exportedFallbackText, setExportedFallbackText] = useState<string | null>(null);
  const [showImportBox, setShowImportBox] = useState<boolean>(false);
  const [importText, setImportText] = useState<string>('');
  const [importFeedback, setImportFeedback] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);
  const exportTimerRef = useRef<number | null>(null);
  const modalRef = useModalAccessibility(isOpen, onClose);

  useEffect(() => {
    if (!isOpen) {
      setConfirmResetStep(false);
      setShowImportBox(false);
      setImportText('');
      setImportFeedback(null);
      setExportedFallbackText(null);
      setExportStatus('idle');
    }
  }, [isOpen]);

  useEffect(() => {
    return () => {
      if (exportTimerRef.current !== null) {
        window.clearTimeout(exportTimerRef.current);
      }
    };
  }, []);

  if (!isOpen) return null;

  const personalBests = loadPersonalBests();
  const effectiveStats = careerStats ?? loadCareerStats();
  const summary = computeCareerSummary(
    effectiveStats,
    recentMatchHistory,
    personalBests,
    resolveBallInfo
  );

  const handleExportSave = async () => {
    onUiClick?.('confirm');
    const encoded = exportLocalProfileSave();
    let copied = false;
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      try {
        await navigator.clipboard.writeText(encoded);
        copied = true;
      } catch {
        copied = false;
      }
    }
    if (!copied && typeof document !== 'undefined') {
      try {
        const ta = document.createElement('textarea');
        ta.value = encoded;
        ta.setAttribute('readonly', 'true');
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        copied = document.execCommand('copy');
        document.body.removeChild(ta);
      } catch {
        copied = false;
      }
    }
    if (copied) {
      setExportedFallbackText(null);
      setExportStatus('copied');
      if (exportTimerRef.current !== null) {
        window.clearTimeout(exportTimerRef.current);
      }
      exportTimerRef.current = window.setTimeout(() => {
        setExportStatus('idle');
        exportTimerRef.current = null;
      }, 2000);
    } else {
      setExportedFallbackText(encoded);
    }
  };

  const handleApplyImport = () => {
    const res = importLocalProfileSave(importText);
    if (!res.ok || !res.state) {
      onUiClick?.('click');
      setImportFeedback({
        type: 'error',
        message: res.error || 'Invalid save string.',
      });
      return;
    }
    onUiClick?.('confirm');
    onImportComplete(res.state);
    setImportText('');
    setImportFeedback({
      type: 'success',
      message: 'Local profile restored cleanly!',
    });
    setShowImportBox(false);
  };

  const handleConfirmReset = () => {
    onUiClick?.('confirm');
    const resetData = resetAllLocalProgression();
    onResetComplete(resetData);
    setConfirmResetStep(false);
    setImportFeedback(null);
  };

  return (
    <div
      id="career-stats-modal"
      role="dialog"
      aria-modal="true"
      aria-labelledby="career-stats-title"
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/78 backdrop-blur-sm p-3 sm:p-5 select-none overflow-y-auto"
    >
      <div
        ref={modalRef}
        tabIndex={-1}
        onClick={(e) => e.stopPropagation()}
        className="esports-shadow-wrap w-full max-w-lg my-auto focus:outline-none"
      >
        <div className="esports-frame esports-frame-slab w-full">
          <div className="esports-cut esports-surface w-full max-h-[90dvh] overflow-y-auto p-5 sm:p-6 space-y-4">
            {/* Header */}
            <div className="flex items-center justify-between gap-3 border-b border-white/10 pb-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="esports-frame-sm esports-frame-primary shrink-0">
                  <div className="esports-cut-sm w-10 h-10 bg-[#0E131F] flex items-center justify-center text-[#38BDF8] shrink-0">
                    <BarChart3 className="w-4.5 h-4.5 shrink-0" />
                  </div>
                </div>
                <div className="min-w-0">
                  <h2
                    id="career-stats-title"
                    className="fighting-header font-esports text-xl sm:text-2xl text-white tracking-wide leading-none truncate"
                  >
                    Local Career Stats
                  </h2>
                  <p className="text-[11px] font-mono text-slate-400 mt-0.5 truncate">
                    Stored locally on this device · Press [Esc] to close
                  </p>
                </div>
              </div>

              <div className="esports-frame-sm esports-frame-slab shrink-0">
                <button
                  type="button"
                  data-nav-default="true"
                  onClick={onClose}
                  aria-label="Close Career Stats"
                  className="btn-arena-utility esports-btn-sm w-11 h-11 min-h-[44px] text-[#94A3B8] hover:text-[#F8FAFC] flex items-center justify-center cursor-pointer transition shrink-0"
                >
                  <X className="w-4 h-4 shrink-0" />
                </button>
              </div>
            </div>

        {/* Career Summary Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          <div className="rounded-xl bg-slate-900/80 border border-white/10 p-3 flex flex-col justify-between gap-1">
            <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-slate-400">
              Matches &amp; Win Rate
            </span>
            <div className="flex items-baseline gap-2">
              <span className="font-mono text-2xl font-black text-white tabular-nums">
                {summary.winRatePct}%
              </span>
              <span className="font-mono text-xs text-slate-400 tabular-nums">
                {summary.totalWins}W / {summary.totalMatches}M
              </span>
            </div>
          </div>

          <div className="rounded-xl bg-slate-900/80 border border-white/10 p-3 flex flex-col justify-between gap-1 min-w-0">
            <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-slate-400">
              Most-Played Ball
            </span>
            {summary.mostPlayedBall ? (
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 min-w-0">
                  <span className="text-base leading-none shrink-0">
                    {summary.mostPlayedBall.emoji}
                  </span>
                  <span className="text-sm font-black text-sky-300 truncate">
                    {summary.mostPlayedBall.name}
                  </span>
                </div>
                <span className="font-mono text-[10px] text-slate-400 tabular-nums block mt-0.5">
                  {summary.mostPlayedBall.matches} matches · {summary.mostPlayedBall.wins} wins
                </span>
              </div>
            ) : (
              <span className="text-xs text-slate-500 font-mono">No matches yet</span>
            )}
          </div>

          <div className="rounded-xl bg-slate-900/80 border border-white/10 p-3 flex flex-col justify-between gap-1 min-w-0">
            <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-slate-400">
              Best Win-Rate Ball
            </span>
            {summary.highestWinRateBall ? (
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 min-w-0">
                  <span className="text-base leading-none shrink-0">
                    {summary.highestWinRateBall.emoji}
                  </span>
                  <span className="text-sm font-black text-emerald-300 truncate">
                    {summary.highestWinRateBall.name}
                  </span>
                </div>
                <span className="font-mono text-[10px] text-slate-400 tabular-nums block mt-0.5">
                  {summary.highestWinRateBall.winRatePct}% ({summary.highestWinRateBall.wins}/
                  {summary.highestWinRateBall.matches})
                </span>
              </div>
            ) : (
              <span className="text-xs text-slate-500 font-mono">No wins yet</span>
            )}
          </div>
        </div>

        {/* All-Time Records Strip */}
        <div className="rounded-xl bg-slate-900/85 border border-sky-500/25 p-3 space-y-2">
          <div className="flex items-center gap-1.5 text-[10px] font-mono font-bold uppercase tracking-wider text-sky-300">
            <Trophy className="w-3.5 h-3.5 text-amber-300" />
            <span>All-Time Records</span>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 text-center">
            <div className="rounded-lg bg-slate-950/80 border border-white/8 px-2 py-2">
              <Gauge className="w-3.5 h-3.5 text-cyan-400 mx-auto mb-1" />
              <span className="block text-[9px] font-mono uppercase tracking-wider text-slate-400">
                Peak Speed
              </span>
              <span className="font-mono text-sm font-black text-cyan-300 tabular-nums">
                {summary.peakSpeedKmh} KM/H
              </span>
            </div>

            <div className="rounded-lg bg-slate-950/80 border border-white/8 px-2 py-2">
              <Award className="w-3.5 h-3.5 text-amber-400 mx-auto mb-1" />
              <span className="block text-[9px] font-mono uppercase tracking-wider text-slate-400">
                Bank Chain
              </span>
              <span className="font-mono text-sm font-black text-amber-300 tabular-nums">
                {summary.bestBankChain}×
              </span>
            </div>

            <div className="rounded-lg bg-slate-950/80 border border-white/8 px-2 py-2">
              <Swords className="w-3.5 h-3.5 text-rose-400 mx-auto mb-1" />
              <span className="block text-[9px] font-mono uppercase tracking-wider text-slate-400">
                Deadlocks Won
              </span>
              <span className="font-mono text-sm font-black text-rose-300 tabular-nums">
                {summary.deadlockClashesWon}
              </span>
            </div>

            <div className="rounded-lg bg-slate-950/80 border border-white/8 px-2 py-2">
              <Flame className="w-3.5 h-3.5 text-emerald-400 mx-auto mb-1" />
              <span className="block text-[9px] font-mono uppercase tracking-wider text-slate-400">
                Best Streak
              </span>
              <span className="font-mono text-sm font-black text-emerald-300 tabular-nums">
                {summary.bestWinStreak}
              </span>
            </div>

            <div className="col-span-2 sm:col-span-1 rounded-lg bg-slate-950/80 border border-violet-500/25 px-2 py-2">
              <Trophy className="w-3.5 h-3.5 text-violet-300 mx-auto mb-1" />
              <span className="block text-[9px] font-mono uppercase tracking-wider text-slate-400">
                Best Gauntlet
              </span>
              <span className="font-mono text-sm font-black text-violet-300 tabular-nums block">
                {summary.bestGauntletStreak} Bouts
              </span>
              {summary.bestGauntletBall && (
                <span className="block text-[9px] text-slate-400 truncate mt-0.5">
                  {summary.bestGauntletBall.emoji} {summary.bestGauntletBall.name}
                </span>
              )}
            </div>
          </div>
        </div>

        {/* Import Feedback Toast */}
        {importFeedback && (
          <div
            role="status"
            className={`esports-cut-sm px-3.5 py-2.5 border text-xs font-semibold flex items-center justify-between gap-2 ${
              importFeedback.type === 'success'
                ? 'bg-emerald-950/80 border-emerald-400/50 text-emerald-200'
                : 'bg-rose-950/80 border-rose-400/50 text-rose-200'
            }`}
          >
            <span>{importFeedback.message}</span>
            <button
              type="button"
              onClick={() => setImportFeedback(null)}
              className="w-8 h-8 flex items-center justify-center text-xs opacity-75 hover:opacity-100 cursor-pointer"
              aria-label="Dismiss status"
            >
              <X className="w-3.5 h-3.5 shrink-0" />
            </button>
          </div>
        )}

        {/* Fallback Copy Box if Clipboard API blocked */}
        {exportedFallbackText && (
          <div className="esports-cut-sm bg-[#0E131F] border border-[#38BDF8]/40 p-3 space-y-2">
            <div className="flex items-center justify-between text-[10px] font-mono text-[#38BDF8] uppercase font-bold">
              <span>Copy Your Save String</span>
              <div className="esports-frame-sm esports-frame-slab shrink-0">
                <button
                  type="button"
                  onClick={() => setExportedFallbackText(null)}
                  className="btn-arena-utility esports-btn-sm min-h-[36px] px-3 py-1 text-[10px] text-[#F8FAFC] cursor-pointer"
                >
                  Close
                </button>
              </div>
            </div>
            <textarea
              readOnly
              value={exportedFallbackText}
              rows={2}
              onFocus={(e) => e.currentTarget.select()}
              className="esports-cut-sm w-full bg-[#07090E] border border-white/15 p-2 font-mono text-[10px] text-slate-200 focus:outline-none select-text"
            />
          </div>
        )}

        {/* Import Paste Drawer */}
        {showImportBox && (
          <div className="esports-cut-sm bg-[#0E131F] border border-[#38BDF8]/40 p-3.5 space-y-2.5">
            <label
              htmlFor="import-save-textarea"
              className="block text-[10px] font-mono font-bold uppercase tracking-wider text-[#38BDF8]"
            >
              Paste Exported Save String (bvb1:...)
            </label>
            <textarea
              id="import-save-textarea"
              value={importText}
              onChange={(e) => {
                setImportText(e.target.value);
                if (importFeedback) setImportFeedback(null);
              }}
              rows={3}
              placeholder="Paste save code here..."
              className="esports-cut-sm w-full bg-[#07090E] border border-white/15 focus:border-[#38BDF8] p-2 font-mono text-[11px] text-white placeholder:text-slate-500 focus:outline-none select-text"
            />
            <div className="flex items-center justify-end gap-2">
              <div className="esports-frame-sm esports-frame-slab shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    setShowImportBox(false);
                    setImportText('');
                  }}
                  className="btn-arena-utility esports-btn-sm min-h-[44px] px-5 py-2 text-xs text-[#F8FAFC] cursor-pointer whitespace-nowrap leading-none"
                >
                  Cancel
                </button>
              </div>
              <div className="esports-frame-sm esports-frame-primary shrink-0">
                <button
                  type="button"
                  onClick={handleApplyImport}
                  className="btn-arena-primary esports-btn-sm min-h-[44px] px-6 py-2 text-xs cursor-pointer whitespace-nowrap leading-none"
                >
                  <span className="relative z-10">Restore Save</span>
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Portability & Reset Footer */}
        <div className="flex flex-wrap items-center justify-between gap-2.5 pt-2 border-t border-white/10">
          <div className="flex flex-wrap items-center gap-2">
            <div className={`esports-frame-sm ${exportStatus === 'copied' ? 'esports-frame-emerald' : 'esports-frame-slab'}`}>
              <button
                type="button"
                onClick={handleExportSave}
                className="btn-arena-utility esports-btn-sm min-h-[44px] px-5 py-2 text-xs text-[#F8FAFC] flex items-center gap-1.5 cursor-pointer whitespace-nowrap leading-none"
                title="Copy your local stats, mastery, favorites, and preferences as a backup code"
              >
                {exportStatus === 'copied' ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-[#10B981] shrink-0" />
                    <span className="text-[#10B981]">Copied!</span>
                  </>
                ) : (
                  <>
                    <Download className="w-3.5 h-3.5 text-[#38BDF8] shrink-0" />
                    <span>Export Save</span>
                  </>
                )}
              </button>
            </div>

            <div className={`esports-frame-sm ${showImportBox ? 'esports-frame-primary' : 'esports-frame-slab'}`}>
              <button
                type="button"
                onClick={() => {
                  onUiClick?.('click');
                  setImportFeedback(null);
                  setShowImportBox((prev) => !prev);
                }}
                className="btn-arena-utility esports-btn-sm min-h-[44px] px-5 py-2 text-xs text-[#F8FAFC] flex items-center gap-1.5 cursor-pointer whitespace-nowrap leading-none"
                title="Restore local profile stats and preferences from a save code"
              >
                <Upload className="w-3.5 h-3.5 text-[#38BDF8] shrink-0" />
                <span>Import Save</span>
              </button>
            </div>
          </div>

          {confirmResetStep ? (
            <div className="flex items-center gap-2">
              <div className="esports-frame-sm esports-frame-crimson shrink-0">
                <button
                  type="button"
                  onClick={handleConfirmReset}
                  className="btn-arena-danger esports-btn-sm min-h-[44px] px-5 py-2 text-xs flex items-center gap-1.5 cursor-pointer whitespace-nowrap leading-none"
                >
                  <Trash2 className="w-3.5 h-3.5 shrink-0" />
                  <span>Confirm Reset?</span>
                </button>
              </div>
              <div className="esports-frame-sm esports-frame-slab shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    onUiClick?.('click');
                    setConfirmResetStep(false);
                  }}
                  className="btn-arena-utility esports-btn-sm min-h-[44px] px-5 py-2 text-xs text-[#F8FAFC] cursor-pointer whitespace-nowrap leading-none"
                >
                  Cancel
                </button>
              </div>
            </div>
          ) : (
            <div className="esports-frame-sm esports-frame-crimson shrink-0">
              <button
                type="button"
                onClick={() => {
                  onUiClick?.('click');
                  setConfirmResetStep(true);
                }}
                className="btn-arena-danger esports-btn-sm min-h-[44px] px-5 py-2 text-xs flex items-center gap-1.5 cursor-pointer whitespace-nowrap leading-none"
                title="Clear all local match stats, personal bests, and favorites"
              >
                <RotateCcw className="w-3.5 h-3.5 shrink-0" />
                <span>Reset Local Stats</span>
              </button>
            </div>
          )}
        </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default CareerStatsModal;
