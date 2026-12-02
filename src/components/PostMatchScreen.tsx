import React, { useEffect, useRef, useState } from 'react';
import {
  Camera,
  Check,
  Coins,
  LogOut,
  Play,
  RotateCcw,
  Share2,
  Users,
} from 'lucide-react';
import { useModalAccessibility } from '../engine/useModalAccessibility';
import type { LocalRivalryRecord } from '../engine/tournamentBracket';

export type SnapshotAspectRatio = '16:9' | '1:1' | '9:16';

export interface PlayerEloSummary {
  oldElo: number;
  newElo: number;
  delta: number;
  wins: number;
  losses: number;
  coinsEarned?: number;
}

export interface PostMatchOutcome {
  headline: 'VICTORY' | 'DEFEAT' | 'MATCH OVER';
  isLocalWinner: boolean;
  winnerPlayerLabel: string;
  winnerName: string;
  winnerSubClass: string;
  winnerEmoji: string;
  winnerColor: string;
  winnerBallColor: string;
  p1Name: string;
  p2Name: string;
  p1ArchetypeName?: string;
  p2ArchetypeName?: string;
  p1ArchetypeEmoji?: string;
  p2ArchetypeEmoji?: string;
  p1Score: number;
  p2Score: number;
  p1Hearts: number;
  p2Hearts: number;
  p1DamageDealt: number;
  p2DamageDealt: number;
  collisions: number;
  durationSeconds: number;
  coinsEarned: number;
  isOnlineMatch: boolean;
  reason?: string;
  eloSummary?: PlayerEloSummary | null;
  peakSpeedKmh?: number;
  bestBankChain?: number;
  totalClashes?: number;
  bestHitStreak?: number;
  newBestFlags?: {
    peakSpeed?: boolean;
    bankChain?: boolean;
    hitStreak?: boolean;
  };
  targetHearts?: number | null;
  matchFormatLabel?: string;
  perfectLaunches?: number;
  usedCurve?: boolean;
  isCpuVsCpu?: boolean;
  isVsBot?: boolean;
  gauntletResult?: {
    boutsWon: number;
    isNewBest: boolean;
    bestStreak: number;
  };
  roundBreakdownLog?: string[];
}

export interface QuickSwapBallOption {
  id: string;
  name: string;
  emoji: string;
  color: string;
  glowColor: string;
}

export interface PostMatchScreenProps {
  outcome: PostMatchOutcome;
  currentElo: number;
  currentWins: number;
  currentLosses: number;
  onlineRematchRequested?: boolean;
  opponentRematchReady?: boolean;
  hasReplayFrames?: boolean;
  onReplayLastClash?: () => void;
  hasMatchPeakReplay?: boolean;
  onReplayMatchPeak?: () => void;
  onSaveSnapshot?: () => void;
  snapshotSaved?: boolean;
  onCopySnapshot?: () => void;
  snapshotCopied?: boolean;
  snapshotAspect?: SnapshotAspectRatio;
  onChangeSnapshotAspect?: (aspect: SnapshotAspectRatio) => void;
  currentP1BallId?: string;
  currentP2BallId?: string;
  playerArchetypeWins?: number;
  isLocal2P?: boolean;
  quickSwapOptions?: QuickSwapBallOption[];
  onQuickSwapBall?: (slot: 'p1' | 'p2', ballId: string) => void;
  tournamentStageLabel?: string | null;
  onAdvanceTournament?: () => void;
  localRivalryRecord?: LocalRivalryRecord | null;
  onResetLocalRivalry?: () => void;
  onSwapSidesRematch?: () => void;
  onPlayAgain: () => void;
  onRematch?: () => void;
  onChangeBalls?: () => void;
  onMainMenu: () => void;
  onCoinTick?: (progress01: number) => void;
  onCoinLockChime?: () => void;
  onDefeatStinger?: () => void;
}

const SHARE_GAME_URL = 'https://stack-09017.github.io/ball-vs-ball-online/';

export const PostMatchScreen: React.FC<PostMatchScreenProps> = ({
  outcome,
  onlineRematchRequested = false,
  opponentRematchReady = false,
  hasReplayFrames = false,
  onReplayLastClash,
  onSaveSnapshot,
  snapshotSaved = false,
  onCopySnapshot,
  snapshotCopied = false,
  tournamentStageLabel = null,
  onAdvanceTournament,
  onPlayAgain,
  onRematch,
  onChangeBalls,
  onMainMenu,
  onCoinTick,
  onCoinLockChime,
  onDefeatStinger,
}) => {
  const [shareToast, setShareToast] = useState<'idle' | 'copied' | 'shared'>('idle');
  const [isSharing, setIsSharing] = useState<boolean>(false);
  const shareTimerRef = useRef<number | null>(null);
  const modalRef = useModalAccessibility(true);
  const isVictory = outcome.headline === 'VICTORY';
  const isDefeat = outcome.headline === 'DEFEAT';

  const durationFormatted = `${Math.floor(outcome.durationSeconds / 60)}:${String(
    outcome.durationSeconds % 60
  ).padStart(2, '0')}`;

  const [rematchUnlocked, setRematchUnlocked] = useState<boolean>(false);
  const [displayedCoins, setDisplayedCoins] = useState<number>(() => Math.max(0, Math.round(outcome.coinsEarned || 0)));
  const [coinPopReady, setCoinPopReady] = useState<boolean>(false);
  const triggeredQuickRematchRef = useRef<boolean>(false);
  const primaryRematchBtnRef = useRef<HTMLButtonElement | null>(null);
  const defeatStingerFiredRef = useRef<boolean>(false);
  const onCoinTickRef = useRef(onCoinTick);
  const onCoinLockChimeRef = useRef(onCoinLockChime);
  const onDefeatStingerRef = useRef(onDefeatStinger);
  onCoinTickRef.current = onCoinTick;
  onCoinLockChimeRef.current = onCoinLockChime;
  onDefeatStingerRef.current = onDefeatStinger;

  useEffect(() => {
    if (isDefeat && !defeatStingerFiredRef.current) {
      defeatStingerFiredRef.current = true;
      onDefeatStingerRef.current?.();
    }
  }, [isDefeat]);

  useEffect(() => {
    const targetCoins = Math.max(0, Math.round(outcome.coinsEarned || 0));
    setCoinPopReady(false);
    if (targetCoins <= 0) {
      setDisplayedCoins(0);
      return;
    }
    const reducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reducedMotion) {
      setDisplayedCoins(targetCoins);
      setCoinPopReady(true);
      onCoinLockChimeRef.current?.();
      return;
    }
    setDisplayedCoins(0);
    let rafId = 0;
    const startAt = performance.now();
    const durationMs = 650;
    let lastTickMs = -100;
    let lastDisplayed = 0;
    const step = (now: number) => {
      const elapsed = now - startAt;
      const t = Math.min(1, elapsed / durationMs);
      const eased = 1 - Math.pow(1 - t, 3);
      const nextVal = Math.round(targetCoins * eased);
      setDisplayedCoins(nextVal);
      if (t < 1) {
        if (nextVal > lastDisplayed && elapsed - lastTickMs >= 62) {
          lastTickMs = elapsed;
          lastDisplayed = nextVal;
          onCoinTickRef.current?.(t);
        }
        rafId = window.requestAnimationFrame(step);
      } else {
        setDisplayedCoins(targetCoins);
        setCoinPopReady(true);
        onCoinLockChimeRef.current?.();
      }
    };
    rafId = window.requestAnimationFrame(step);
    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, [outcome.coinsEarned]);

  const triggerPrimaryRematch = () => {
    if (triggeredQuickRematchRef.current) return;
    triggeredQuickRematchRef.current = true;
    if (onAdvanceTournament) {
      onAdvanceTournament();
    } else if (outcome.isOnlineMatch && onRematch && outcome.reason !== 'forfeit' && !onlineRematchRequested) {
      onRematch();
    } else {
      onPlayAgain();
    }
  };

  useEffect(() => {
    triggeredQuickRematchRef.current = false;
    setRematchUnlocked(false);
    const mountAt = performance.now();
    const unlockTimer = window.setTimeout(() => {
      setRematchUnlocked(true);
      if (!outcome.isOnlineMatch && primaryRematchBtnRef.current) {
        try {
          primaryRematchBtnRef.current.focus({ preventScroll: true });
        } catch {
          primaryRematchBtnRef.current.focus();
        }
      }
    }, 350);

    const handleKeyDown = (e: KeyboardEvent) => {
      if (performance.now() - mountAt < 350) return;
      if (e.repeat) return;
      const activeEl = typeof document !== 'undefined' ? (document.activeElement as HTMLElement | null) : null;
      const target = e.target as HTMLElement | null;
      const activeTag = (activeEl?.tagName || '').toUpperCase();
      const targetTag = (target?.tagName || '').toUpperCase();
      if (
        activeTag === 'INPUT' ||
        activeTag === 'TEXTAREA' ||
        activeTag === 'SELECT' ||
        targetTag === 'INPUT' ||
        targetTag === 'TEXTAREA' ||
        targetTag === 'SELECT' ||
        Boolean(activeEl?.isContentEditable) ||
        Boolean(target?.isContentEditable)
      ) {
        return;
      }
      if (e.code === 'KeyR' || e.key === 'r' || e.key === 'R') {
        e.preventDefault();
        triggerPrimaryRematch();
        return;
      }
      if (e.code === 'Space' || e.code === 'Enter') {
        if (activeTag === 'BUTTON' && activeEl?.id !== 'post-match-play-again-btn') {
          return;
        }
        e.preventDefault();
        triggerPrimaryRematch();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.clearTimeout(unlockTimer);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [outcome.isOnlineMatch, outcome.reason, onlineRematchRequested, onRematch, onPlayAgain, onAdvanceTournament]);

  const peakSpeedVal = Math.max(0, Math.round(outcome.peakSpeedKmh ?? 0));
  const bestBankVal = Math.max(0, Math.round(outcome.bestBankChain ?? 0));
  const totalClashesVal = Math.max(0, Math.round(outcome.totalClashes ?? outcome.collisions ?? 0));
  const localDamageDealtVal = Math.max(
    0,
    Math.round(
      outcome.isCpuVsCpu
        ? Math.max(outcome.p1DamageDealt || 0, outcome.p2DamageDealt || 0)
        : outcome.p1DamageDealt || 0
    )
  );
  const coinBreakdownLabel =
    isVictory && outcome.coinsEarned >= 65
      ? '+50 Win · +15 KO'
      : isVictory && outcome.coinsEarned >= 50
      ? '+50 Win'
      : isDefeat && outcome.coinsEarned > 0
      ? 'Consolation'
      : null;

  useEffect(() => {
    return () => {
      if (shareTimerRef.current !== null) {
        window.clearTimeout(shareTimerRef.current);
      }
    };
  }, []);

  const showShareToast = (kind: 'copied' | 'shared') => {
    setShareToast(kind);
    if (shareTimerRef.current !== null) {
      window.clearTimeout(shareTimerRef.current);
    }
    shareTimerRef.current = window.setTimeout(() => {
      setShareToast('idle');
      shareTimerRef.current = null;
    }, 1800);
  };

  const handleShareResult = async () => {
    if (isSharing) return;
    setIsSharing(true);
    try {
      if (onCopySnapshot) {
        onCopySnapshot();
        showShareToast('copied');
        return;
      }
      if (onSaveSnapshot) {
        onSaveSnapshot();
        showShareToast('copied');
        return;
      }
      const shareSummary = [
        `Ball VS Ball — ${outcome.headline}!`,
        `${outcome.winnerName} (${outcome.p1Score} – ${outcome.p2Score})`,
        `Damage: ${localDamageDealtVal} · Peak Speed: ${peakSpeedVal} km/h · Clashes: ${totalClashesVal} · Best Bank: ×${bestBankVal}`,
        SHARE_GAME_URL,
      ].join('\n');

      if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        try {
          await navigator.clipboard.writeText(shareSummary);
          showShareToast('copied');
        } catch {
          // Ignore clipboard failure
        }
      }
    } finally {
      window.setTimeout(() => setIsSharing(false), 380);
    }
  };

  const winnerHeadlineText = isVictory
    ? 'VICTORY'
    : isDefeat
      ? 'DEFEAT'
      : `${(outcome.winnerName || outcome.winnerPlayerLabel || 'P1').toUpperCase()} WINS`;

  const rematchLabel = onAdvanceTournament && tournamentStageLabel
    ? tournamentStageLabel
    : outcome.isOnlineMatch
      ? onRematch && outcome.reason !== 'forfeit'
        ? onlineRematchRequested
          ? 'Waiting...'
          : opponentRematchReady
            ? 'Accept Rematch'
            : 'Rematch'
        : 'Play Again'
      : 'Rematch';

  const crestAccent = outcome.winnerBallColor || (isDefeat ? '#F43F5E' : '#38BDF8');

  return (
    <div
      id="post-round-overlay"
      role="dialog"
      aria-modal="true"
      aria-labelledby="post-match-headline"
      className="absolute inset-0 z-30 flex items-center justify-center p-3 sm:p-6 select-none app-safe-area-root"
      style={{
        background: isDefeat
          ? 'radial-gradient(ellipse 85% 78% at 50% 45%, rgba(24, 9, 16, 0.78) 0%, rgba(7, 9, 14, 0.94) 100%)'
          : 'radial-gradient(ellipse 85% 78% at 50% 45%, rgba(11, 18, 32, 0.76) 0%, rgba(7, 9, 14, 0.92) 100%)',
        backdropFilter: 'blur(5px)',
        WebkitBackdropFilter: 'blur(5px)',
      }}
    >
      <div
        ref={modalRef}
        tabIndex={-1}
        className="victory-screen-enter w-full max-w-[440px] max-h-[92dvh] overflow-y-auto px-2 sm:px-3 py-2 sm:py-3 flex flex-col items-center text-center gap-3.5 sm:gap-4 focus:outline-none"
      >
        {/* Broadcast Staging Header: Borderless Chamfered Victory / Defeat Framing */}
        <div className="relative w-full px-5 sm:px-7 py-3 sm:py-3.5 flex flex-col items-center gap-1.5">
          {/* Expanding Corner Targeting Brackets (Victory) or Fractured Crimson Brackets (Defeat) */}
          <span
            aria-hidden="true"
            className={`postmatch-bracket-tl pointer-events-none absolute top-0 left-0 w-4 h-4 border-t-2 border-l-2 ${
              isDefeat ? 'border-[#F43F5E]/85' : isVictory ? 'border-[#38BDF8]' : 'border-[#38BDF8]/75'
            }`}
          />
          <span
            aria-hidden="true"
            className={`postmatch-bracket-tr pointer-events-none absolute top-0 right-0 w-4 h-4 border-t-2 border-r-2 ${
              isDefeat ? 'border-[#F43F5E]/85' : isVictory ? 'border-[#FBBF24]' : 'border-[#38BDF8]/75'
            }`}
          />
          <span
            aria-hidden="true"
            className={`postmatch-bracket-bl pointer-events-none absolute bottom-0 left-0 w-4 h-4 border-b-2 border-l-2 ${
              isDefeat ? 'border-[#F43F5E]/70' : isVictory ? 'border-[#38BDF8]' : 'border-[#38BDF8]/75'
            }`}
          />
          <span
            aria-hidden="true"
            className={`postmatch-bracket-br pointer-events-none absolute bottom-0 right-0 w-4 h-4 border-b-2 border-r-2 ${
              isDefeat ? 'border-[#F43F5E]/70' : isVictory ? 'border-[#FBBF24]' : 'border-[#38BDF8]/75'
            }`}
          />

          {/* Glowing Chamfered Winning Ball Crest (Victory / Match Over) or Tactical KO Signal (Defeat) */}
          {!isDefeat ? (
            <div className="esports-shadow-wrap mb-0.5">
              <div
                className="esports-frame-sm"
                style={{
                  background: `linear-gradient(135deg, #38BDF8 0%, ${crestAccent} 50%, #FBBF24 100%)`,
                  filter: `drop-shadow(0 0 16px ${crestAccent}66) drop-shadow(0 4px 12px rgba(0,0,0,0.75))`,
                }}
              >
                <div
                  className="esports-cut-sm w-12 h-12 sm:w-14 sm:h-14 flex items-center justify-center relative overflow-hidden"
                  style={{
                    background: `radial-gradient(circle at 32% 28%, ${crestAccent}55 0%, #0E131F 68%, #07090E 100%)`,
                  }}
                >
                  <span
                    aria-hidden="true"
                    className="text-2xl sm:text-[26px] leading-none select-none drop-shadow-[0_2px_10px_rgba(0,0,0,0.85)]"
                  >
                    {outcome.winnerEmoji}
                  </span>
                </div>
              </div>
            </div>
          ) : (
            <div className="font-esports text-[11px] font-bold tracking-[0.32em] text-[#F43F5E] drop-shadow-[0_0_10px_rgba(244,63,94,0.6)]">
              KNOCKED OUT
            </div>
          )}

          {/* Winner Sub-Class Kicker */}
          <div className="inline-flex items-center gap-1.5 font-esports text-[11px] font-bold tracking-[0.22em] text-[#94A3B8] max-w-full">
            {isDefeat && <span aria-hidden="true">{outcome.winnerEmoji}</span>}
            <span className="truncate">
              {isDefeat
                ? `DEFEATED BY ${outcome.winnerSubClass || outcome.winnerName}`
                : `${outcome.winnerName} · ${outcome.winnerSubClass || 'CHAMPION'}`}
            </span>
          </div>

          {/* Heavy Italic Chakra Petch Headline */}
          <div className="relative overflow-hidden py-0.5 px-2">
            {isDefeat && (
              <span
                aria-hidden="true"
                className="postmatch-defeat-scanline pointer-events-none absolute inset-x-0 top-0 h-3 bg-gradient-to-b from-transparent via-[#F43F5E]/40 to-transparent"
              />
            )}
            <h2
              id="post-match-headline"
              className={`fighting-header font-esports italic font-black text-4xl sm:text-5xl leading-none tracking-[0.06em] ${
                isVictory
                  ? 'postmatch-victory-slam postmatch-metallic-sweep drop-shadow-[0_6px_22px_rgba(56,189,248,0.42)]'
                  : isDefeat
                    ? 'postmatch-defeat-glitch bg-gradient-to-b from-[#FDA4AF] via-[#F43F5E] to-[#881337] bg-clip-text text-transparent drop-shadow-[0_4px_18px_rgba(244,63,94,0.5)]'
                    : 'postmatch-victory-slam text-[#38BDF8]'
              }`}
            >
              {winnerHeadlineText}
            </h2>
          </div>

          {/* Fractured Crimson Underline Bar (Defeat) or Electric-Gold Accent Rule (Victory) */}
          {isDefeat ? (
            <svg
              aria-hidden="true"
              viewBox="0 0 220 8"
              className="w-48 sm:w-56 h-2 overflow-visible"
            >
              <polygon points="0,3 64,3 59,6 0,6" fill="#F43F5E" opacity="0.92" />
              <polygon points="71,1 136,1 131,5 66,5" fill="#FB7185" />
              <polygon points="143,3 176,3 172,7 139,7" fill="#F43F5E" opacity="0.78" />
              <polygon points="184,2 220,2 216,5 180,5" fill="#9F1239" opacity="0.88" />
            </svg>
          ) : (
            <div
              aria-hidden="true"
              className="h-[2px] w-44 sm:w-52"
              style={{
                background:
                  'linear-gradient(90deg, transparent 0%, #38BDF8 26%, #FFFFFF 50%, #FBBF24 74%, transparent 100%)',
              }}
            />
          )}

          {/* Match Score Readout */}
          <div className="pt-1 flex items-center justify-center gap-3.5 font-esports text-3xl sm:text-4xl font-bold tabular-nums text-[#F8FAFC] drop-shadow-[0_4px_14px_rgba(0,0,0,0.9)]">
            <span className="text-[#38BDF8] drop-shadow-[0_0_14px_rgba(56,189,248,0.45)]">
              {outcome.p1Score}
            </span>
            <span className="text-[#64748B] text-xl">–</span>
            <span
              className={
                outcome.isVsBot
                  ? 'text-[#F43F5E] drop-shadow-[0_0_14px_rgba(244,63,94,0.48)]'
                  : 'text-[#F97316] drop-shadow-[0_0_14px_rgba(249,115,22,0.45)]'
              }
            >
              {outcome.p2Score}
            </span>
          </div>

          {outcome.isVsBot && (
            <div className="flex flex-wrap items-center justify-center gap-x-2 gap-y-0.5 text-[11px] font-esports tracking-wide">
              <span className="text-[#38BDF8] font-bold truncate max-w-[140px]">
                {outcome.p1Name}
                {outcome.p1ArchetypeName ? ` · ${outcome.p1ArchetypeName}` : ''}
              </span>
              <span className="text-[#64748B] font-bold">VS</span>
              <span className="inline-flex items-center gap-1.5 text-[#F8FAFC] font-bold truncate max-w-[190px]">
                <svg
                  aria-hidden="true"
                  viewBox="0 0 12 12"
                  className="w-2.5 h-2.5 text-[#F43F5E] shrink-0"
                  fill="currentColor"
                >
                  <polygon points="6,0 12,6 6,12 0,6" />
                </svg>
                <span className="text-[#F43F5E] text-[10px] tracking-[0.16em]">AI CHALLENGER</span>
                {outcome.p2ArchetypeName && (
                  <span className="text-[#F8FAFC] truncate">{outcome.p2ArchetypeName}</span>
                )}
              </span>
            </div>
          )}

          {/* Animated Coin Reward Badge (650ms count-up + gold scale-pop & sheen flash) */}
          {outcome.coinsEarned > 0 && (
            <div className="pt-1.5 flex justify-center">
              <div className={`esports-frame-sm esports-frame-gold ${coinPopReady ? 'postmatch-coin-pop' : ''}`}>
                <div
                  aria-label={`Earned ${outcome.coinsEarned} Coins`}
                  className="esports-cut-sm relative overflow-hidden inline-flex items-center gap-2 px-3.5 py-1.5 bg-[#1B1408]/95 font-esports text-xs font-bold text-[#FBBF24] tabular-nums"
                >
                  {coinPopReady && (
                    <span
                      aria-hidden="true"
                      className="postmatch-coin-sheen pointer-events-none absolute inset-y-0 left-0 w-10 bg-gradient-to-r from-transparent via-white/75 to-transparent"
                    />
                  )}
                  <Coins className="w-3.5 h-3.5 text-[#FBBF24] drop-shadow-[0_0_6px_rgba(251,191,36,0.75)] shrink-0 relative z-10" />
                  <span className="font-mono font-extrabold relative z-10">+{displayedCoins} Coins</span>
                  {coinBreakdownLabel && (
                    <>
                      <span aria-hidden="true" className="text-[#FBBF24]/45 relative z-10">·</span>
                      <span className="text-[10px] tracking-[0.12em] text-[#FEF3C7]/85 relative z-10">
                        {coinBreakdownLabel}
                      </span>
                    </>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Staggered Chamfered Combat Stat Slabs (45ms intervals, Tabular JetBrains Mono) */}
        <div className="w-full max-w-sm grid grid-cols-3 gap-2">
          <div
            className="postmatch-stat-stagger esports-shadow-wrap"
            style={{ animationDelay: '60ms' }}
          >
            <div className="esports-frame-sm esports-frame-slab w-full">
              <div className="esports-cut-sm esports-surface w-full py-2.5 px-2 flex flex-col items-center">
                <span className="font-esports text-[10px] font-bold tracking-[0.1em] text-[#94A3B8] whitespace-nowrap">
                  Damage Dealt
                </span>
                <span className="text-sm sm:text-base font-mono font-bold text-[#F8FAFC] tabular-nums mt-0.5 whitespace-nowrap">
                  {localDamageDealtVal}
                </span>
              </div>
            </div>
          </div>

          <div
            className="postmatch-stat-stagger esports-shadow-wrap"
            style={{ animationDelay: '105ms' }}
          >
            <div className="esports-frame-sm esports-frame-slab w-full">
              <div className="esports-cut-sm esports-surface w-full py-2.5 px-2 flex flex-col items-center">
                <span className="font-esports text-[10px] font-bold tracking-[0.1em] text-[#94A3B8] whitespace-nowrap">
                  Peak Speed
                </span>
                <span className="text-sm sm:text-base font-mono font-bold text-[#38BDF8] tabular-nums mt-0.5 whitespace-nowrap">
                  {peakSpeedVal} <span className="text-[10px] text-[#94A3B8]">km/h</span>
                </span>
              </div>
            </div>
          </div>

          <div
            className="postmatch-stat-stagger esports-shadow-wrap"
            style={{ animationDelay: '150ms' }}
          >
            <div className="esports-frame-sm esports-frame-slab w-full">
              <div className="esports-cut-sm esports-surface w-full py-2.5 px-2 flex flex-col items-center">
                <span className="font-esports text-[10px] font-bold tracking-[0.1em] text-[#94A3B8] whitespace-nowrap">
                  Clashes
                </span>
                <span className="text-sm sm:text-base font-mono font-bold text-[#FBBF24] tabular-nums mt-0.5 whitespace-nowrap">
                  {totalClashesVal}
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Quiet inline secondary telemetry line (Duration · Best Bank) */}
        <div className="flex items-center justify-center gap-2 text-[11px] font-mono text-[#94A3B8] tabular-nums">
          <span>Duration {durationFormatted}</span>
          <span aria-hidden="true" className="text-[#64748B]">·</span>
          <span>Best Bank ×{bestBankVal}</span>
        </div>

        {/* 2 Clear Primary Buttons: Rematch (Tier 1) & Change Ball (Tier 4 Utility) */}
        <div className="w-full max-w-sm grid grid-cols-2 gap-3">
          <div
            className={`esports-frame-sm ${
              rematchUnlocked
                ? `esports-frame-primary ${isDefeat ? 'postmatch-rematch-ready-pulse' : ''}`
                : 'esports-frame-muted'
            }`}
          >
            <button
              ref={primaryRematchBtnRef}
              id="post-match-play-again-btn"
              type="button"
              disabled={!rematchUnlocked}
              onClick={triggerPrimaryRematch}
              className="btn-arena-primary esports-btn-sm w-full min-h-[48px] py-3 px-7 text-xs sm:text-sm flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap leading-none"
            >
              <RotateCcw className="w-4 h-4 shrink-0 relative z-10" />
              <span className="truncate relative z-10">{rematchLabel}</span>
            </button>
          </div>

          <div className="esports-frame-sm esports-frame-slab">
            <button
              type="button"
              onClick={onChangeBalls || onMainMenu}
              className="btn-arena-utility esports-btn-sm w-full min-h-[48px] py-3 px-5 text-xs sm:text-sm text-[#F8FAFC] flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap leading-none"
            >
              <Users className="w-4 h-4 text-[#38BDF8] shrink-0 relative z-10" />
              <span className="truncate relative z-10">Change Ball</span>
            </button>
          </div>
        </div>

        {/* Clean Flex-Wrap Row of Secondary Actions */}
        <div className="w-full max-w-sm flex flex-wrap items-center justify-center gap-2 pt-0.5">
          {onReplayLastClash && hasReplayFrames && (
            <div className="esports-frame-sm esports-frame-slab shrink-0">
              <button
                id="post-match-instant-replay-btn"
                type="button"
                onClick={onReplayLastClash}
                className="btn-arena-utility esports-btn-sm min-h-[44px] py-2 px-5 text-xs text-[#F8FAFC] inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap leading-none"
              >
                <Play className="w-3.5 h-3.5 text-[#38BDF8] shrink-0" />
                <span>Replay</span>
              </button>
            </div>
          )}

          <div className="esports-frame-sm esports-frame-slab shrink-0">
            <button
              id="post-match-share-result-btn"
              type="button"
              disabled={isSharing}
              onClick={handleShareResult}
              className="btn-arena-utility esports-btn-sm min-h-[44px] py-2 px-5 text-xs text-[#F8FAFC] inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap leading-none"
            >
              {snapshotCopied || snapshotSaved || shareToast !== 'idle' ? (
                <>
                  <Check className="w-3.5 h-3.5 text-[#10B981] shrink-0" />
                  <span className="text-[#10B981]">Copied</span>
                </>
              ) : onCopySnapshot || onSaveSnapshot ? (
                <>
                  <Camera className="w-3.5 h-3.5 text-[#38BDF8] shrink-0" />
                  <span>{isSharing ? 'Saving...' : 'Snapshot'}</span>
                </>
              ) : (
                <>
                  <Share2 className="w-3.5 h-3.5 text-[#38BDF8] shrink-0" />
                  <span>{isSharing ? 'Copying...' : 'Share'}</span>
                </>
              )}
            </button>
          </div>

          <div className="esports-frame-sm esports-frame-crimson shrink-0">
            <button
              type="button"
              onClick={onMainMenu}
              className="btn-arena-danger esports-btn-sm min-h-[44px] py-2 px-5 text-xs inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap leading-none"
            >
              <LogOut className="w-3.5 h-3.5 text-[#F43F5E] shrink-0" />
              <span>Menu</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

export default PostMatchScreen;
