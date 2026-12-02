import React, { useCallback, useEffect, useState } from 'react';
import { RefreshCw, Trophy, X } from 'lucide-react';

export interface LeaderboardEntry {
  rank: number;
  id: string;
  username: string;
  wins: number;
  losses: number;
  eloRating: number;
  isGuest?: boolean;
}

export interface LeaderboardModalProps {
  isOpen: boolean;
  onClose: () => void;
  workerHttpUrl: string;
  currentUsername?: string;
}

export const LeaderboardModal: React.FC<LeaderboardModalProps> = ({
  isOpen,
  onClose,
  workerHttpUrl,
  currentUsername,
}) => {
  const [entries, setEntries] = useState<LeaderboardEntry[]>([]);
  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [updatedAt, setUpdatedAt] = useState<string | null>(null);

  const fetchLeaderboard = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`${workerHttpUrl}/api/leaderboard`, {
        method: 'GET',
        cache: 'no-store',
      });
      if (!res.ok) {
        throw new Error(`Server responded with ${res.status}`);
      }
      const data = (await res.json()) as {
        leaderboard?: LeaderboardEntry[];
        updatedAt?: string;
      };
      setEntries(Array.isArray(data.leaderboard) ? data.leaderboard : []);
      setUpdatedAt(data.updatedAt || null);
    } catch {
      setError('Unable to load global rankings right now. Please try again.');
    } finally {
      setLoading(false);
    }
  }, [workerHttpUrl]);

  useEffect(() => {
    if (!isOpen) return;
    void fetchLeaderboard();
  }, [isOpen, fetchLeaderboard]);

  if (!isOpen) return null;

  const cleanLocalName = (currentUsername || '').trim().toLowerCase();

  return (
    <div
      id="leaderboard-modal"
      role="dialog"
      aria-modal="true"
      aria-labelledby="leaderboard-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/85 backdrop-blur-md p-3 sm:p-6"
      onClick={onClose}
    >
      <div
        className="esports-shadow-wrap w-full max-w-3xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="esports-frame esports-frame-slab w-full">
          <div className="esports-cut esports-surface w-full flex flex-col max-h-[90dvh] overflow-hidden">
            {/* Header */}
            <header className="flex items-center justify-between gap-3 px-5 py-4 sm:px-6 border-b border-white/10 shrink-0">
              <div className="flex items-center gap-3 min-w-0">
                <div className="esports-frame-sm esports-frame-gold shrink-0">
                  <div className="esports-cut-sm w-10 h-10 bg-[#1B1408] flex items-center justify-center text-[#FBBF24] shrink-0">
                    <Trophy className="w-5 h-5 shrink-0" />
                  </div>
                </div>
                <div className="min-w-0">
                  <h2
                    id="leaderboard-modal-title"
                    className="fighting-header font-esports text-xl sm:text-2xl text-white tracking-wide truncate"
                  >
                    Global Leaderboard
                  </h2>
                  <p className="text-xs text-slate-400 truncate">
                    Top 50 Arena Fighters sorted by ELO Rating
                    {updatedAt ? ` · Updated ${new Date(updatedAt).toLocaleTimeString()}` : ''}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <div className="esports-frame-sm esports-frame-slab shrink-0">
                  <button
                    type="button"
                    onClick={() => void fetchLeaderboard()}
                    disabled={loading}
                    className="btn-arena-utility esports-btn-sm min-h-[44px] px-5 py-2 text-xs text-[#F8FAFC] flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap leading-none"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 shrink-0 ${loading ? 'animate-spin text-[#38BDF8]' : 'text-[#38BDF8]'}`} />
                    <span>{loading ? 'Refreshing...' : 'Refresh'}</span>
                  </button>
                </div>
                <div className="esports-frame-sm esports-frame-slab shrink-0">
                  <button
                    type="button"
                    onClick={onClose}
                    aria-label="Close Leaderboard"
                    className="btn-arena-utility esports-btn-sm w-11 h-11 min-h-[44px] text-[#94A3B8] hover:text-[#F8FAFC] flex items-center justify-center transition cursor-pointer shrink-0"
                  >
                    <X className="w-4 h-4 shrink-0" />
                  </button>
                </div>
              </div>
            </header>

            {/* Body */}
            <div className="flex-1 overflow-y-auto p-5 sm:p-6">
              {loading && entries.length === 0 ? (
                <div className="py-14 flex flex-col items-center justify-center gap-3 text-center">
                  <div className="w-9 h-9 rounded-full border-3 border-sky-400/25 border-t-sky-400 animate-spin" />
                  <p className="text-xs font-mono uppercase tracking-wider text-slate-400">
                    Loading Global Standings...
                  </p>
                </div>
              ) : error ? (
                <div className="esports-cut-sm py-12 px-4 bg-rose-950/35 border border-rose-500/35 flex flex-col items-center justify-center gap-3 text-center">
                  <p className="text-sm font-semibold text-rose-300">{error}</p>
                  <div className="esports-frame-sm esports-frame-crimson shrink-0">
                    <button
                      type="button"
                      onClick={() => void fetchLeaderboard()}
                      className="btn-arena-danger esports-btn-sm min-h-[44px] px-5 py-2 text-xs cursor-pointer whitespace-nowrap leading-none"
                    >
                      Retry
                    </button>
                  </div>
                </div>
              ) : entries.length === 0 ? (
            <div className="py-12 px-4 rounded-xl bg-slate-900/60 border border-white/10 text-center space-y-1.5">
              <p className="text-sm font-bold text-slate-200">No players ranked yet</p>
              <p className="text-xs text-slate-400">
                Complete an online match to claim the #1 spot on the global ladder.
              </p>
            </div>
          ) : (
            <div className="rounded-xl border border-white/10 overflow-x-auto bg-slate-900/50">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-white/10 bg-slate-950/70 text-[11px] font-mono uppercase tracking-wider text-slate-400">
                    <th className="py-3 px-3 sm:px-4 w-16">Rank</th>
                    <th className="py-3 px-3 sm:px-4">Player Name</th>
                    <th className="py-3 px-3 sm:px-4 text-right">Wins</th>
                    <th className="py-3 px-3 sm:px-4 text-right">Losses</th>
                    <th className="py-3 px-3 sm:px-4 text-right">ELO Rating</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/10 text-xs sm:text-sm">
                  {entries.map((entry) => {
                    const isCurrentUser =
                      Boolean(cleanLocalName) &&
                      entry.username.trim().toLowerCase() === cleanLocalName;

                    const rankColor =
                      entry.rank === 1
                        ? 'text-amber-300'
                        : entry.rank === 2
                        ? 'text-slate-200'
                        : entry.rank === 3
                        ? 'text-orange-300'
                        : 'text-slate-400';

                    return (
                      <tr
                        key={entry.id}
                        className={`transition-colors ${
                          isCurrentUser
                            ? 'bg-sky-500/15'
                            : 'hover:bg-slate-800/45'
                        }`}
                      >
                        <td className={`py-3 px-3 sm:px-4 font-mono font-black tabular-nums ${rankColor}`}>
                          #{entry.rank}
                        </td>
                        <td className="py-3 px-3 sm:px-4 font-bold text-white">
                          <div className="flex items-center gap-2 min-w-0">
                            <span className="truncate max-w-[160px] sm:max-w-[260px]">
                              {entry.username}
                            </span>
                            {isCurrentUser && (
                              <span className="text-[10px] font-mono uppercase tracking-wider text-sky-300 shrink-0">
                                (You)
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="py-3 px-3 sm:px-4 text-right font-mono font-bold tabular-nums text-emerald-300">
                          {entry.wins}
                        </td>
                        <td className="py-3 px-3 sm:px-4 text-right font-mono font-bold tabular-nums text-rose-300">
                          {entry.losses}
                        </td>
                        <td className="py-3 px-3 sm:px-4 text-right font-mono font-black tabular-nums text-sky-300">
                          {entry.eloRating}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default LeaderboardModal;
