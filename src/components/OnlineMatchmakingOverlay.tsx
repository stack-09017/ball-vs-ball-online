import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, Loader2, Shield, Swords } from 'lucide-react';
import {
  FEATURED_CHARACTER_CONFIGS,
  getFeaturedCharacterConfig,
  type FeaturedCharacterId,
} from '../lib/characterConfig';
import { getArchetypePhysicsProfile } from '../physics/physicsConfig';
import { getLegacyBallSpec } from '../physics/legacyBallSpecs';
import { ArchetypePreviewCanvas } from './ArchetypePreviewCanvas';

export interface MatchedOpponentSnapshot {
  name: string;
  ballId: string;
  avatarUrl?: string | null;
}

interface OnlineMatchmakingOverlayProps {
  playerName: string;
  playerAvatarUrl?: string | null;
  playerBallId?: FeaturedCharacterId | null;
  statusLabel: string;
  matchedOpponent: MatchedOpponentSnapshot | null;
  onTickSound?: (progress01: number) => void;
  onLockSound?: () => void;
  onCancel: () => void;
  onLockBeatComplete: () => void;
}

interface ContenderSlotItem {
  key: string;
  name: string;
  ballName: string;
  ballColor: string;
  avatarSeed: number;
  avatarUrl?: string | null;
  isMatched?: boolean;
  matchedBallId?: string;
}

const PLACEHOLDER_CONTENDERS: Omit<ContenderSlotItem, 'key'>[] = [
  { name: 'APEX_VORTEX', ballName: 'Void Phantom', ballColor: '#A855F7', avatarSeed: 0 },
  { name: 'SOLAR_DRIFT', ballName: 'Molten Brawler', ballColor: '#F97316', avatarSeed: 1 },
  { name: 'KINETIC_99', ballName: 'Cyber-Striker', ballColor: '#38BDF8', avatarSeed: 2 },
  { name: 'IRON_VECTOR', ballName: 'Titan Shield', ballColor: '#94A3B8', avatarSeed: 3 },
  { name: 'STORM_PULSE', ballName: 'Tesla Spark', ballColor: '#FACC15', avatarSeed: 4 },
  { name: 'CRYO_BLITZ', ballName: 'Frost Lancer', ballColor: '#7DD3FC', avatarSeed: 5 },
  { name: 'CRIMSON_ARC', ballName: 'Crimson Saw', ballColor: '#F43F5E', avatarSeed: 6 },
  { name: 'NEON_PHANTOM', ballName: 'Phantom Dash', ballColor: '#22D3EE', avatarSeed: 7 },
];

const REEL_VIEWPORT_HEIGHT = 204;
const REEL_ITEM_HEIGHT = 98;
const REEL_ITEM_GAP = 8;
const REEL_STRIDE = REEL_ITEM_HEIGHT + REEL_ITEM_GAP; // 106px
const REEL_CENTER_OFFSET = (REEL_VIEWPORT_HEIGHT - REEL_ITEM_HEIGHT) * 0.5; // 53px
const DECEL_DURATION_MS = 520;
const LOCK_BEAT_MS = 900;

const GeometricAvatarSvg: React.FC<{
  seed: number;
  accent?: string;
  secondary?: string;
}> = ({ seed, accent = '#38BDF8', secondary = '#2563EB' }) => {
  const variant = Math.abs(seed) % 4;
  return (
    <svg viewBox="0 0 48 48" className="w-full h-full block" aria-hidden="true">
      <rect width="48" height="48" fill="#07090E" />
      <polygon points="0,0 48,0 48,48 0,48" fill={accent} fillOpacity="0.12" />
      {variant === 0 && (
        <>
          <polygon points="24,6 40,16 36,36 24,42 12,36 8,16" fill={secondary} fillOpacity="0.32" stroke={accent} strokeWidth="1.6" />
          <polygon points="24,14 33,22 24,33 15,22" fill={accent} fillOpacity="0.82" />
          <line x1="12" y1="22" x2="36" y2="22" stroke="#F8FAFC" strokeOpacity="0.7" strokeWidth="1.2" />
        </>
      )}
      {variant === 1 && (
        <>
          <circle cx="24" cy="24" r="15" fill={secondary} fillOpacity="0.28" stroke={accent} strokeWidth="1.6" />
          <polygon points="24,11 35,28 13,28" fill={accent} fillOpacity="0.85" />
          <rect x="17" y="31" width="14" height="4" fill="#F8FAFC" fillOpacity="0.75" />
        </>
      )}
      {variant === 2 && (
        <>
          <polygon points="24,7 41,24 24,41 7,24" fill={secondary} fillOpacity="0.3" stroke={accent} strokeWidth="1.6" />
          <polygon points="24,15 32,24 24,33 16,24" fill="#F8FAFC" fillOpacity="0.85" />
        </>
      )}
      {variant === 3 && (
        <>
          <rect x="10" y="10" width="28" height="28" rx="4" fill={secondary} fillOpacity="0.28" stroke={accent} strokeWidth="1.6" />
          <path d="M15 24 L24 14 L33 24 L24 34 Z" fill={accent} fillOpacity="0.85" />
          <circle cx="24" cy="24" r="3.5" fill="#F8FAFC" />
        </>
      )}
    </svg>
  );
};

function resolveBallSummary(ballId: string): {
  name: string;
  color: string;
  glowColor: string;
  emoji: string;
  tag: string;
} {
  const featured = getFeaturedCharacterConfig(ballId);
  if (featured) {
    return {
      name: featured.name,
      color: featured.visuals.primaryColor,
      glowColor: featured.visuals.glowColor,
      emoji: featured.emoji,
      tag: getArchetypePhysicsProfile(featured.id).shortTag,
    };
  }
  const spec = getLegacyBallSpec(ballId);
  const phys = getArchetypePhysicsProfile(ballId);
  const formattedName = ballId
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/[_-]+/g, ' ')
    .replace(/\b\w/g, (ch) => ch.toUpperCase());
  return {
    name: formattedName || 'Contender',
    color: spec?.visual.accentColor || '#F43F5E',
    glowColor: spec?.visual.secondaryColor || '#FB7185',
    emoji: '⚔️',
    tag: phys.shortTag,
  };
}

export const OnlineMatchmakingOverlay: React.FC<OnlineMatchmakingOverlayProps> = ({
  playerName,
  playerAvatarUrl,
  playerBallId,
  statusLabel,
  matchedOpponent,
  onTickSound,
  onLockSound,
  onCancel,
  onLockBeatComplete,
}) => {
  const isPreDraftQueue = !playerBallId;
  const p1Cfg = useMemo(
    () => (playerBallId ? getFeaturedCharacterConfig(playerBallId) || FEATURED_CHARACTER_CONFIGS.cyberstriker : null),
    [playerBallId]
  );
  const p1Physics = useMemo(
    () => (p1Cfg ? getArchetypePhysicsProfile(p1Cfg.id) : null),
    [p1Cfg]
  );

  const [p1AvatarFailed, setP1AvatarFailed] = useState(false);
  const [oppAvatarFailed, setOppAvatarFailed] = useState(false);
  const [isOpponentLocked, setIsOpponentLocked] = useState(false);
  const [lockedSlotIndex, setLockedSlotIndex] = useState<number | null>(null);

  useEffect(() => {
    setP1AvatarFailed(false);
  }, [playerAvatarUrl]);

  useEffect(() => {
    setOppAvatarFailed(false);
  }, [matchedOpponent?.avatarUrl]);

  // Build repeating vertical reel track with enough headroom for seamless scrolling + lock-in deceleration
  const baseTrack = useMemo<ContenderSlotItem[]>(() => {
    const repeated: ContenderSlotItem[] = [];
    for (let cycle = 0; cycle < 8; cycle++) {
      for (let i = 0; i < PLACEHOLDER_CONTENDERS.length; i++) {
        const p = PLACEHOLDER_CONTENDERS[i];
        repeated.push({
          ...p,
          ballName: isPreDraftQueue ? 'ONLINE CONTENDER' : p.ballName,
          key: `slot_${cycle}_${i}`,
        });
      }
    }
    return repeated;
  }, [isPreDraftQueue]);

  const reelItems = useMemo<ContenderSlotItem[]>(() => {
    if (!matchedOpponent || lockedSlotIndex === null) return baseTrack;
    const hasOppBall = Boolean(matchedOpponent.ballId && matchedOpponent.ballId.trim().length > 0);
    const oppSummary = hasOppBall ? resolveBallSummary(matchedOpponent.ballId) : null;
    const next = [...baseTrack];
    if (lockedSlotIndex >= 0 && lockedSlotIndex < next.length) {
      next[lockedSlotIndex] = {
        key: `matched_${matchedOpponent.name}_${lockedSlotIndex}`,
        name: matchedOpponent.name,
        ballName: oppSummary ? oppSummary.name : 'OPPONENT MATCHED · DRAFT NEXT',
        ballColor: oppSummary ? oppSummary.color : '#F43F5E',
        avatarSeed: 1,
        avatarUrl: matchedOpponent.avatarUrl ?? null,
        isMatched: true,
        matchedBallId: hasOppBall ? matchedOpponent.ballId : undefined,
      };
    }
    return next;
  }, [baseTrack, matchedOpponent, lockedSlotIndex]);

  const reelTrackRef = useRef<HTMLDivElement | null>(null);
  const scrollOffsetRef = useRef<number>(0); // Positive pixels scrolled down through list
  const rafRef = useRef<number>(0);
  const lockTimerRef = useRef<number>(0);
  const cancelledRef = useRef<boolean>(false);
  const lastSoundIndexRef = useRef<number>(-1);
  const decelStartedForOpponentRef = useRef<boolean>(false);

  const onTickRef = useRef(onTickSound);
  const onLockRef = useRef(onLockSound);
  const onCancelRef = useRef(onCancel);
  const onLockBeatCompleteRef = useRef(onLockBeatComplete);
  onTickRef.current = onTickSound;
  onLockRef.current = onLockSound;
  onCancelRef.current = onCancel;
  onLockBeatCompleteRef.current = onLockBeatComplete;

  const clearTimers = useCallback(() => {
    if (rafRef.current) {
      window.cancelAnimationFrame(rafRef.current);
      rafRef.current = 0;
    }
    if (lockTimerRef.current) {
      window.clearTimeout(lockTimerRef.current);
      lockTimerRef.current = 0;
    }
  }, []);

  const handleAbort = useCallback(() => {
    if (cancelledRef.current) return;
    cancelledRef.current = true;
    clearTimers();
    onCancelRef.current();
  }, [clearTimers]);

  // Escape key cancels matchmaking & timers cleanly
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        handleAbort();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleAbort]);

  // Continuous free-spinning vertical slot loop while searching
  useEffect(() => {
    cancelledRef.current = false;
    decelStartedForOpponentRef.current = false;
    setIsOpponentLocked(false);
    setLockedSlotIndex(null);

    const reducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    if (reducedMotion) {
      const staticOffset = 2 * REEL_STRIDE;
      scrollOffsetRef.current = staticOffset;
      if (reelTrackRef.current) {
        const y = REEL_CENTER_OFFSET - staticOffset;
        reelTrackRef.current.style.transform = `translate3d(0, ${y.toFixed(2)}px, 0)`;
      }
      return () => {
        cancelledRef.current = true;
        clearTimers();
      };
    }

    const loopCycleHeight = PLACEHOLDER_CONTENDERS.length * REEL_STRIDE;
    let prevTime = performance.now();

    const tickLoop = (now: number) => {
      if (cancelledRef.current || decelStartedForOpponentRef.current) return;
      const dt = Math.min(0.05, Math.max(0.001, (now - prevTime) / 1000));
      prevTime = now;

      const speedPxPerSec = 680;
      let nextOffset = scrollOffsetRef.current + speedPxPerSec * dt;
      if (nextOffset >= loopCycleHeight * 3) {
        nextOffset -= loopCycleHeight * 2;
      }
      scrollOffsetRef.current = nextOffset;

      if (reelTrackRef.current) {
        const y = REEL_CENTER_OFFSET - nextOffset;
        reelTrackRef.current.style.transform = `translate3d(0, ${y.toFixed(2)}px, 0)`;
      }

      rafRef.current = window.requestAnimationFrame(tickLoop);
    };

    rafRef.current = window.requestAnimationFrame(tickLoop);

    return () => {
      cancelledRef.current = true;
      clearTimers();
    };
  }, [clearTimers]);

  // Smoothly decelerate onto matched opponent when match_found fires
  useEffect(() => {
    if (!matchedOpponent || decelStartedForOpponentRef.current || cancelledRef.current) return;
    decelStartedForOpponentRef.current = true;
    if (rafRef.current) {
      window.cancelAnimationFrame(rafRef.current);
      rafRef.current = 0;
    }

    const reducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const currentIdx = Math.floor(scrollOffsetRef.current / REEL_STRIDE);
    const targetIdx = Math.min(baseTrack.length - 3, Math.max(4, currentIdx + 5));
    setLockedSlotIndex(targetIdx);

    const startOffset = scrollOffsetRef.current;
    const targetOffset = targetIdx * REEL_STRIDE;

    if (reducedMotion) {
      scrollOffsetRef.current = targetOffset;
      if (reelTrackRef.current) {
        const y = REEL_CENTER_OFFSET - targetOffset;
        reelTrackRef.current.style.transform = `translate3d(0, ${y.toFixed(2)}px, 0)`;
      }
      setIsOpponentLocked(true);
      onLockRef.current?.();
      lockTimerRef.current = window.setTimeout(() => {
        if (cancelledRef.current) return;
        onLockBeatCompleteRef.current();
      }, 750);
      return;
    }

    const startTime = performance.now();
    lastSoundIndexRef.current = -1;

    const stepDecel = (now: number) => {
      if (cancelledRef.current) return;
      const elapsed = now - startTime;
      const t = Math.min(1, elapsed / DECEL_DURATION_MS);
      const eased = 1 - Math.pow(1 - t, 3.2);
      const offsetNow = startOffset + (targetOffset - startOffset) * eased;
      scrollOffsetRef.current = offsetNow;

      if (reelTrackRef.current) {
        const y = REEL_CENTER_OFFSET - offsetNow;
        reelTrackRef.current.style.transform = `translate3d(0, ${y.toFixed(2)}px, 0)`;
      }

      const idxNow = Math.round(offsetNow / REEL_STRIDE);
      if (idxNow !== lastSoundIndexRef.current) {
        lastSoundIndexRef.current = idxNow;
        onTickRef.current?.(0.5 + 0.5 * t);
      }

      if (t < 1) {
        rafRef.current = window.requestAnimationFrame(stepDecel);
      } else {
        rafRef.current = 0;
        scrollOffsetRef.current = targetOffset;
        if (reelTrackRef.current) {
          const finalY = REEL_CENTER_OFFSET - targetOffset;
          reelTrackRef.current.style.transform = `translate3d(0, ${finalY.toFixed(2)}px, 0)`;
        }
        setIsOpponentLocked(true);
        onLockRef.current?.();
        lockTimerRef.current = window.setTimeout(() => {
          if (cancelledRef.current) return;
          onLockBeatCompleteRef.current();
        }, LOCK_BEAT_MS);
      }
    };

    rafRef.current = window.requestAnimationFrame(stepDecel);
  }, [matchedOpponent, baseTrack.length]);

  const oppSummary = useMemo(
    () =>
      matchedOpponent && matchedOpponent.ballId && matchedOpponent.ballId.trim().length > 0
        ? resolveBallSummary(matchedOpponent.ballId)
        : null,
    [matchedOpponent]
  );

  return (
    <div
      aria-label="Online 1v1 Matchmaking"
      className="fixed inset-0 z-40 overflow-y-auto bg-[#07090E]/78 backdrop-blur-[4px] select-none arena-step-enter app-safe-area-root"
    >
      <div className="w-full max-w-5xl mx-auto min-h-[100dvh] px-4 sm:px-8 py-5 sm:py-8 flex flex-col justify-between gap-5">
        {/* Top Bar: Back Button + Matchmaking Status Header */}
        <div className="flex items-center justify-between gap-3">
          <div className="esports-frame-sm esports-frame-slab shrink-0">
            <button
              type="button"
              onClick={handleAbort}
              className="btn-arena-utility esports-btn-sm min-h-[44px] px-5 py-2 text-xs text-[#F8FAFC] flex items-center gap-1.5 cursor-pointer whitespace-nowrap leading-none"
            >
              <ArrowLeft className="w-4 h-4 text-[#38BDF8] shrink-0" />
              <span>Back</span>
            </button>
          </div>

          <div className="flex items-center gap-2.5 min-w-0 text-center">
            {!isOpponentLocked ? (
              <Loader2 className="w-4 h-4 sm:w-5 sm:h-5 text-[#38BDF8] animate-spin shrink-0" />
            ) : (
              <Swords className="w-4 h-4 sm:w-5 sm:h-5 text-[#F43F5E] shrink-0" />
            )}
            <h1 className="fighting-header font-esports text-xl sm:text-3xl text-[#F8FAFC] truncate">
              {isOpponentLocked
                ? 'Opponent Locked'
                : matchedOpponent
                ? 'Locking Opponent...'
                : 'Searching for Opponent'}
            </h1>
          </div>

          <div className="w-[82px] shrink-0 hidden sm:block" aria-hidden="true" />
        </div>

        {/* Center 1v1 Matchup Confrontation: Left P1 — Center VS — Right Vertical Reel */}
        <div className="my-auto w-full flex flex-col md:flex-row items-center justify-center gap-4 sm:gap-6 md:gap-8">
          {/* LEFT CARD: PLAYER 1 */}
          <div
            className="esports-shadow-wrap w-full max-w-[330px] flex-1"
            style={{
              filter: 'drop-shadow(0 16px 28px rgba(0,0,0,0.8)) drop-shadow(0 0 22px rgba(56,189,248,0.28))',
            }}
          >
            <div
              className="esports-cut esports-surface w-full p-4 sm:p-5 flex flex-col gap-4"
              style={{
                boxShadow:
                  'inset 0 1px 0 rgba(255,255,255,0.24), inset 0 0 0 1.5px rgba(56,189,248,0.72)',
              }}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-esports text-[11px] font-bold tracking-[0.2em] text-[#38BDF8]">
                  Player 1 · You
                </span>
                <span className="inline-flex items-center gap-1 text-[10px] font-mono font-bold uppercase text-[#38BDF8]">
                  <Shield className="w-3 h-3" />
                  READY
                </span>
              </div>

              {/* P1 Profile Picture + Name */}
              <div className="flex items-center gap-3.5 min-w-0">
                <div className="relative w-16 h-16 sm:w-[70px] sm:h-[70px] rounded-full p-[2px] bg-gradient-to-br from-[#38BDF8] to-[#2563EB] shadow-[0_0_20px_rgba(56,189,248,0.45)] shrink-0">
                  <div className="w-full h-full rounded-full overflow-hidden bg-[#07090E]">
                    {playerAvatarUrl && !p1AvatarFailed ? (
                      <img
                        src={playerAvatarUrl}
                        alt={playerName}
                        referrerPolicy="no-referrer"
                        onError={() => setP1AvatarFailed(true)}
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <GeometricAvatarSvg seed={0} accent="#38BDF8" secondary="#2563EB" />
                    )}
                  </div>
                </div>
                <div className="min-w-0 flex-1">
                  <div className="font-esports text-xl sm:text-2xl font-bold text-[#F8FAFC] truncate">
                    {playerName || 'Fighter'}
                  </div>
                  <div className="text-xs text-[#94A3B8] truncate">
                    {statusLabel}
                  </div>
                </div>
              </div>

              {/* Selected Ball Badge or Pre-Draft Next Step Indicator */}
              {p1Cfg && p1Physics ? (
                <div className="esports-cut-sm esports-slab px-3 py-2.5 flex items-center gap-3">
                  <ArchetypePreviewCanvas
                    archetypeId={p1Cfg.id}
                    primaryColor={p1Cfg.visuals.primaryColor}
                    glowColor={p1Cfg.visuals.glowColor}
                    emoji={p1Cfg.emoji}
                    size={44}
                    isSelected={true}
                    animate={true}
                  />
                  <div className="min-w-0 flex-1">
                    <div className="font-esports text-sm font-bold text-[#F8FAFC] truncate">
                      {p1Cfg.name}
                    </div>
                    <div className="text-[11px] font-medium text-[#38BDF8] truncate">
                      {p1Physics.shortTag}
                    </div>
                  </div>
                </div>
              ) : (
                <div className="esports-cut-sm esports-slab px-3 py-2.5 flex items-center gap-3">
                  <div className="w-11 h-11 rounded-sm bg-[#07090E]/90 border border-[#38BDF8]/35 flex items-center justify-center shrink-0">
                    <Swords className="w-5 h-5 text-[#38BDF8]" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="font-esports text-xs sm:text-sm font-bold tracking-wide text-[#F8FAFC] truncate">
                      3-BALL DRAFT NEXT
                    </div>
                    <div className="text-[11px] font-medium text-[#94A3B8] truncate">
                      Select ball after opponent lock
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* CENTER: PULSING SKEWED VS EMBLEM */}
          <div className="relative flex items-center justify-center shrink-0 py-1 md:py-0">
            <div
              aria-hidden="true"
              className="arena-vs-glow absolute w-24 h-24 sm:w-28 sm:h-28 rounded-full pointer-events-none"
              style={{
                background: isOpponentLocked
                  ? 'radial-gradient(circle, rgba(244,63,94,0.62) 0%, rgba(251,191,36,0.28) 45%, transparent 72%)'
                  : 'radial-gradient(circle, rgba(56,189,248,0.34) 0%, rgba(244,63,94,0.28) 48%, transparent 74%)',
              }}
            />
            <div
              className={`relative px-4 py-2 transition-transform duration-200 ${
                isOpponentLocked ? 'scale-115' : 'scale-100'
              }`}
              style={{ transform: 'skewX(-12deg)' }}
            >
              <span
                className="font-esports font-bold italic text-4xl sm:text-5xl tracking-wider bg-clip-text text-transparent select-none block"
                style={{
                  backgroundImage: isOpponentLocked
                    ? 'linear-gradient(135deg, #FBBF24 0%, #F43F5E 100%)'
                    : 'linear-gradient(135deg, #38BDF8 0%, #F8FAFC 48%, #F43F5E 100%)',
                  filter: 'drop-shadow(0 6px 16px rgba(0,0,0,0.85))',
                }}
              >
                VS
              </span>
            </div>
          </div>

          {/* RIGHT CARD: VERTICAL SLOT-MACHINE OPPONENT REEL */}
          <div
            className="esports-shadow-wrap w-full max-w-[330px] flex-1"
            style={{
              filter: isOpponentLocked
                ? 'drop-shadow(0 16px 32px rgba(0,0,0,0.85)) drop-shadow(0 0 28px rgba(244,63,94,0.55))'
                : 'drop-shadow(0 16px 28px rgba(0,0,0,0.8)) drop-shadow(0 0 18px rgba(244,63,94,0.2))',
            }}
          >
            <div
              className={`esports-cut esports-surface w-full p-4 sm:p-5 flex flex-col gap-3 transition-all duration-200 ${
                isOpponentLocked ? 'arena-crimson-lock-flash !bg-[#1D283D]' : ''
              }`}
              style={{
                boxShadow: !isOpponentLocked
                  ? 'inset 0 1px 0 rgba(255,255,255,0.2), inset 0 0 0 1.5px rgba(244,63,94,0.5)'
                  : undefined,
              }}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-esports text-[11px] font-bold tracking-[0.2em] text-[#F43F5E]">
                  {isOpponentLocked ? 'Opponent Found' : 'Matching Contender'}
                </span>
                <span className="text-[10px] font-mono font-bold uppercase text-[#94A3B8]">
                  {isOpponentLocked ? 'LOCKED' : 'SCANNING'}
                </span>
              </div>

              {/* Vertical Slot-Machine Reel Viewport */}
              <div className="relative w-full overflow-hidden rounded-sm bg-[#07090E]/75 border border-white/10" style={{ height: `${REEL_VIEWPORT_HEIGHT}px` }}>
                {/* Subtle Center Selection Bracket */}
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-x-1.5 top-1/2 -translate-y-1/2 z-20 transition-colors duration-200"
                  style={{
                    height: `${REEL_ITEM_HEIGHT}px`,
                    border: isOpponentLocked
                      ? '1.5px solid #F43F5E'
                      : '1px solid rgba(244, 63, 94, 0.35)',
                    boxShadow: isOpponentLocked
                      ? '0 0 20px rgba(244, 63, 94, 0.45), inset 0 0 14px rgba(244, 63, 94, 0.2)'
                      : undefined,
                  }}
                />

                <div className="esports-vertical-reel-mask w-full h-full overflow-hidden relative">
                  <div
                    ref={reelTrackRef}
                    className="flex flex-col px-2.5 will-change-transform"
                    style={{ gap: `${REEL_ITEM_GAP}px` }}
                  >
                    {reelItems.map((item) => {
                      const isLockedItem = Boolean(item.isMatched && isOpponentLocked);
                      return (
                        <div
                          key={item.key}
                          style={{ height: `${REEL_ITEM_HEIGHT}px` }}
                          className={`esports-cut-sm px-3 flex items-center gap-3 shrink-0 transition-colors duration-150 ${
                            isLockedItem
                              ? 'bg-[#241625] border border-[#F43F5E]/60'
                              : 'bg-[#121826]/90 border border-white/8'
                          }`}
                        >
                          <div
                            className="w-12 h-12 rounded-full p-[2px] shrink-0"
                            style={{
                              background: isLockedItem
                                ? 'linear-gradient(135deg, #F43F5E, #FBBF24)'
                                : `linear-gradient(135deg, ${item.ballColor}, #F43F5E)`,
                            }}
                          >
                            <div className="w-full h-full rounded-full overflow-hidden bg-[#07090E]">
                              {item.avatarUrl && !oppAvatarFailed ? (
                                <img
                                  src={item.avatarUrl}
                                  alt={item.name}
                                  referrerPolicy="no-referrer"
                                  onError={() => setOppAvatarFailed(true)}
                                  className="w-full h-full object-cover"
                                />
                              ) : (
                                <GeometricAvatarSvg
                                  seed={item.avatarSeed}
                                  accent={isLockedItem ? '#F43F5E' : item.ballColor}
                                  secondary="#F97316"
                                />
                              )}
                            </div>
                          </div>

                          <div className="min-w-0 flex-1">
                            <div className="font-esports text-base font-bold text-[#F8FAFC] truncate">
                              {item.name}
                            </div>
                            <div
                              className="text-[11px] font-semibold truncate mt-0.5"
                              style={{ color: isLockedItem && oppSummary ? oppSummary.color : item.ballColor }}
                            >
                              {item.ballName}
                            </div>
                          </div>

                          {item.matchedBallId && (
                            <div className="shrink-0">
                              <ArchetypePreviewCanvas
                                archetypeId={item.matchedBallId}
                                primaryColor={oppSummary?.color || '#F43F5E'}
                                glowColor={oppSummary?.glowColor || '#FB7185'}
                                emoji={oppSummary?.emoji || '⚔️'}
                                size={36}
                                isSelected={isLockedItem}
                                animate={isLockedItem}
                              />
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Bottom Cancel Action */}
        <div className="w-full max-w-xs mx-auto pb-1">
          <div className="esports-frame-sm esports-frame-crimson w-full">
            <button
              type="button"
              onClick={handleAbort}
              className="btn-arena-danger esports-btn-sm w-full min-h-[48px] px-6 text-xs cursor-pointer whitespace-nowrap leading-none flex items-center justify-center"
            >
              Cancel Search
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

export default OnlineMatchmakingOverlay;
