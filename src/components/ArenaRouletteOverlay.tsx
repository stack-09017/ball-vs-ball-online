import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Droplets,
  Flame,
  Orbit,
  ShieldAlert,
  Snowflake,
  Sparkles,
  Trophy,
  Wind,
  Zap,
} from 'lucide-react';
import { ARENAS, type ArenaConfig, type ArenaId } from '../engine/arenas';

interface ArenaRouletteOverlayProps {
  targetArena?: ArenaConfig;
  cancelLabel?: string;
  onTickSound?: (progress01: number) => void;
  onLockSound?: () => void;
  onCancel?: () => void;
  onComplete: (arena: ArenaConfig) => void;
}

const TARGET_INDEX = 23;
const TOTAL_STRIP_CARDS = 29;
const SPIN_DURATION_MS = 2400;
const LOCK_REVEAL_MS = 1200;

function getCardMetrics(viewportWidth: number): { cardWidth: number; cardGap: number; stride: number } {
  const cardWidth =
    viewportWidth < 640
      ? Math.min(308, Math.max(256, Math.round(viewportWidth * 0.76)))
      : viewportWidth < 768
      ? 320
      : 348;
  const cardGap = viewportWidth < 640 ? 14 : 22;
  return { cardWidth, cardGap, stride: cardWidth + cardGap };
}

function getArenaIcon(arenaId: ArenaId) {
  switch (arenaId) {
    case 'cyber_grid':
      return Zap;
    case 'volcanic_core':
      return Flame;
    case 'cryo_vault':
      return Snowflake;
    case 'abyssal_tide':
      return Droplets;
    case 'neon_pinball':
      return Sparkles;
    case 'gravity_well':
      return Orbit;
    case 'solar_foundry':
      return ShieldAlert;
    case 'toxic_reactor':
      return Sparkles;
    case 'zero_g_void':
      return Wind;
    case 'hyper_arena':
      return Trophy;
  }
}

const ArenaThumbnailSvg: React.FC<{ arena: ArenaConfig }> = ({ arena }) => {
  const gradId = `arena-bg-${arena.id}`;
  const glowId = `arena-glow-${arena.id}`;

  return (
    <svg
      viewBox="0 0 240 128"
      className="w-full h-full block"
      preserveAspectRatio="xMidYMid slice"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={gradId} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor={arena.outerBg} />
          <stop offset="55%" stopColor={arena.floorBg} />
          <stop offset="100%" stopColor={arena.floorBgAlt} />
        </linearGradient>
        <radialGradient id={glowId} cx="50%" cy="50%" r="55%">
          <stop offset="0%" stopColor={arena.primaryColor} stopOpacity="0.34" />
          <stop offset="55%" stopColor={arena.secondaryColor} stopOpacity="0.12" />
          <stop offset="100%" stopColor={arena.outerBg} stopOpacity="0" />
        </radialGradient>
      </defs>

      <rect width="240" height="128" fill={`url(#${gradId})`} />
      <rect width="240" height="128" fill={`url(#${glowId})`} />

      {/* Crisp Stadium Rim Frame */}
      <rect
        x="8"
        y="8"
        width="224"
        height="112"
        rx="8"
        fill="none"
        stroke={arena.borderInner}
        strokeOpacity="0.45"
        strokeWidth="1.5"
      />
      <rect
        x="14"
        y="13"
        width="212"
        height="102"
        rx="5"
        fill="none"
        stroke={arena.borderHighlight}
        strokeOpacity="0.16"
        strokeWidth="1"
      />

      <g transform="translate(0, 12)">
      {arena.id === 'cyber_grid' && (
        <g stroke="#38BDF8" strokeLinecap="round" fill="none">
          <g strokeOpacity="0.22" strokeWidth="1">
            <path d="M24 26 H216 M24 52 H216 M24 78 H216" />
            <path d="M54 14 V90 M98 14 V90 M142 14 V90 M186 14 V90" />
          </g>
          <path d="M24 44 H216" stroke="#38BDF8" strokeOpacity="0.45" strokeWidth="2.4" />
          <path d="M24 38 V18 H46 M194 18 H216 V38 M24 66 V86 H46 M194 86 H216 V66" strokeWidth="2" strokeOpacity="0.88" />
          <circle cx="38" cy="52" r="5" fill="#38BDF8" fillOpacity="0.25" strokeOpacity="0.85" />
          <circle cx="202" cy="52" r="5" fill="#0EA5E9" fillOpacity="0.25" strokeOpacity="0.85" />
        </g>
      )}

      {arena.id === 'volcanic_core' && (
        <g fill="none" strokeLinecap="round" strokeLinejoin="round">
          <rect x="14" y="13" width="212" height="102" rx="5" stroke="#F43F5E" strokeOpacity="0.34" strokeWidth="4" />
          <path d="M20 78 L58 60 L78 72" stroke="#F43F5E" strokeWidth="2.8" strokeOpacity="0.85" />
          <path d="M220 26 L182 44 L162 32" stroke="#F43F5E" strokeWidth="2.8" strokeOpacity="0.85" />
          <path d="M36 20 L64 38 M178 84 L204 66" stroke="#F97316" strokeWidth="2.2" strokeOpacity="0.78" />
          <circle cx="62" cy="30" r="2.1" fill="#FB923C" />
          <circle cx="152" cy="28" r="1.9" fill="#FB923C" />
          <circle cx="178" cy="72" r="2.4" fill="#F97316" />
          <circle cx="48" cy="74" r="1.8" fill="#FB923C" />
        </g>
      )}

      {arena.id === 'cryo_vault' && (
        <g stroke="#93C5FD" fill="none" strokeLinecap="round">
          <rect x="16" y="15" width="208" height="74" rx="5" stroke="#BAE6FD" strokeOpacity="0.45" strokeWidth="2.4" />
          <path d="M26 42 L48 22 M38 32 L44 44 M192 22 L214 42 M202 32 L196 44 M26 62 L48 82 M192 82 L214 62" stroke="#E0F2FE" strokeOpacity="0.48" strokeWidth="1.4" />
          <circle cx="56" cy="32" r="2.2" fill="#F0F9FF" fillOpacity="0.85" stroke="none" />
          <circle cx="96" cy="64" r="1.8" fill="#E0F2FE" fillOpacity="0.75" stroke="none" />
          <circle cx="138" cy="28" r="2" fill="#F0F9FF" fillOpacity="0.8" stroke="none" />
          <circle cx="168" cy="72" r="2.3" fill="#E0F2FE" fillOpacity="0.85" stroke="none" />
          <circle cx="188" cy="40" r="1.6" fill="#F0F9FF" fillOpacity="0.7" stroke="none" />
          <circle cx="72" cy="74" r="1.7" fill="#BAE6FD" fillOpacity="0.75" stroke="none" />
        </g>
      )}

      {arena.id === 'abyssal_tide' && (
        <g fill="none" strokeLinecap="round">
          <path d="M22 30 Q68 20 120 30 T218 30" stroke="#22D3EE" strokeOpacity="0.28" strokeWidth="1.4" />
          <path d="M22 52 Q68 62 120 52 T218 52" stroke="#2DD4BF" strokeOpacity="0.22" strokeWidth="1.4" />
          <path d="M22 74 Q68 64 120 74 T218 74" stroke="#22D3EE" strokeOpacity="0.26" strokeWidth="1.4" />
          <circle cx="62" cy="42" r="13" stroke="#67E8F9" strokeOpacity="0.55" strokeWidth="1.3" />
          <circle cx="62" cy="42" r="7" stroke="#2DD4BF" strokeOpacity="0.38" strokeWidth="1" />
          <circle cx="176" cy="64" r="15" stroke="#67E8F9" strokeOpacity="0.52" strokeWidth="1.3" />
          <circle cx="176" cy="64" r="8" stroke="#2DD4BF" strokeOpacity="0.35" strokeWidth="1" />
        </g>
      )}

      {arena.id === 'neon_pinball' && (
        <g>
          <path d="M24 52 H216" stroke="#C084FC" strokeOpacity="0.22" strokeDasharray="5 5" />
          {[
            [72, 33, '#C084FC'],
            [168, 33, '#22D3EE'],
            [72, 71, '#22D3EE'],
            [168, 71, '#C084FC'],
          ].map(([cx, cy, color], idx) => (
            <g key={idx}>
              <circle cx={Number(cx)} cy={Number(cy)} r="12" fill={String(color)} fillOpacity="0.2" stroke={String(color)} strokeWidth="1.8" />
              <circle cx={Number(cx)} cy={Number(cy)} r="5" fill="#F8FAFC" fillOpacity="0.88" />
            </g>
          ))}
        </g>
      )}

      {arena.id === 'gravity_well' && (
        <g fill="none">
          <circle cx="120" cy="52" r="38" stroke="#818CF8" strokeOpacity="0.28" strokeWidth="1.2" strokeDasharray="5 4" />
          <circle cx="120" cy="52" r="27" stroke="#818CF8" strokeOpacity="0.6" strokeWidth="1.6" />
          <circle cx="120" cy="52" r="16" stroke="#FACC15" strokeOpacity="0.75" strokeWidth="1.5" strokeDasharray="8 4" />
          <circle cx="120" cy="52" r="7" fill="#050610" stroke="#FDE047" strokeWidth="2" />
          <circle cx="95" cy="34" r="3.5" fill="#FACC15" />
          <circle cx="149" cy="68" r="3" fill="#818CF8" />
          <circle cx="154" cy="38" r="2.2" fill="#FDE047" />
        </g>
      )}

      {arena.id === 'solar_foundry' && (
        <g>
          <path d="M24 22 L40 22 L24 38 Z" fill="#F59E0B" fillOpacity="0.38" />
          <path d="M216 22 L200 22 L216 38 Z" fill="#F59E0B" fillOpacity="0.38" />
          <path d="M24 82 L40 82 L24 66 Z" fill="#D97706" fillOpacity="0.38" />
          <path d="M216 82 L200 82 L216 66 Z" fill="#D97706" fillOpacity="0.38" />
          <path d="M44 82 H74 M86 82 H116 M124 82 H154 M166 82 H196" stroke="#F59E0B" strokeWidth="3.2" strokeOpacity="0.72" />
          <path d="M44 22 H74 M86 22 H116 M124 22 H154 M166 22 H196" stroke="#D97706" strokeWidth="3.2" strokeOpacity="0.72" />
          <path d="M26 42 V62 M214 42 V62" stroke="#FB923C" strokeWidth="3.2" strokeOpacity="0.72" />
        </g>
      )}

      {arena.id === 'toxic_reactor' && (
        <g>
          <rect x="20" y="18" width="200" height="68" rx="4" fill="none" stroke="#10B981" strokeOpacity="0.22" strokeWidth="1.4" strokeDasharray="6 4" />
          <circle cx="38" cy="32" r="5" fill="#10B981" fillOpacity="0.28" stroke="#6EE7B7" strokeOpacity="0.7" />
          <circle cx="34" cy="70" r="3.5" fill="#34D399" fillOpacity="0.35" stroke="#6EE7B7" strokeOpacity="0.65" />
          <circle cx="202" cy="34" r="4" fill="#34D399" fillOpacity="0.32" stroke="#6EE7B7" strokeOpacity="0.65" />
          <circle cx="198" cy="72" r="5.5" fill="#10B981" fillOpacity="0.28" stroke="#6EE7B7" strokeOpacity="0.7" />
          <circle cx="120" cy="20" r="3.5" fill="#6EE7B7" fillOpacity="0.55" />
          <circle cx="120" cy="84" r="3.5" fill="#6EE7B7" fillOpacity="0.55" />
        </g>
      )}

      {arena.id === 'zero_g_void' && (
        <g>
          <rect x="24" y="18" width="192" height="68" rx="3" fill="none" stroke="#94A3B8" strokeOpacity="0.25" strokeWidth="1" />
          <circle cx="42" cy="28" r="1.6" fill="#FFFFFF" fillOpacity="0.85" />
          <circle cx="76" cy="72" r="1.3" fill="#94A3B8" />
          <circle cx="122" cy="32" r="1.4" fill="#FFFFFF" fillOpacity="0.8" />
          <circle cx="164" cy="24" r="1.6" fill="#E2E8F0" />
          <circle cx="198" cy="66" r="1.8" fill="#FFFFFF" fillOpacity="0.85" />
          <circle cx="56" cy="64" r="1.2" fill="#E2E8F0" />
          <circle cx="184" cy="40" r="1.3" fill="#94A3B8" />
          <path
            d="M36 72 C82 26, 158 78, 204 32"
            fill="none"
            stroke="#E2E8F0"
            strokeOpacity="0.62"
            strokeWidth="1.6"
            strokeDasharray="6 4"
          />
        </g>
      )}

      {arena.id === 'hyper_arena' && (
        <g>
          <path d="M14 12 H120 V92 H14 Z" fill="#00E5FF" fillOpacity="0.12" />
          <path d="M120 12 H226 V92 H120 Z" fill="#FF3D5A" fillOpacity="0.12" />
          <line x1="120" y1="12" x2="120" y2="26" stroke="#F8FAFC" strokeOpacity="0.65" strokeWidth="1.8" />
          <line x1="120" y1="78" x2="120" y2="92" stroke="#F8FAFC" strokeOpacity="0.65" strokeWidth="1.8" />
          <circle cx="120" cy="52" r="18" fill="none" stroke="#F8FAFC" strokeOpacity="0.28" strokeWidth="1.4" />
          <circle cx="54" cy="52" r="11" fill="#00E5FF" fillOpacity="0.2" stroke="#00E5FF" strokeWidth="1.8" />
          <circle cx="186" cy="52" r="11" fill="#FF3D5A" fillOpacity="0.2" stroke="#FF3D5A" strokeWidth="1.8" />
        </g>
      )}

      </g>

      {/* Corner Tag Badge inside SVG visual */}
      <rect
        x="16"
        y="15"
        width="64"
        height="17"
        rx="3"
        fill="#07090E"
        fillOpacity="0.82"
        stroke={arena.primaryColor}
        strokeOpacity="0.65"
        strokeWidth="1"
      />
      <text
        x="48"
        y="26.5"
        textAnchor="middle"
        fill={arena.primaryColor}
        fontSize="8.5"
        fontWeight="700"
        fontFamily="Chakra Petch, sans-serif"
        letterSpacing="1.2"
      >
        {arena.shortTag}
      </text>
    </svg>
  );
};

export const ArenaRouletteOverlay: React.FC<ArenaRouletteOverlayProps> = ({
  targetArena,
  cancelLabel = 'Back',
  onTickSound,
  onLockSound,
  onCancel,
  onComplete,
}) => {
  const [winningArena] = useState<ArenaConfig>(
    () => targetArena ?? ARENAS[Math.floor(Math.random() * ARENAS.length)]
  );

  // Build deterministic strip with winningArena placed precisely at TARGET_INDEX
  const stripArenas = useMemo<ArenaConfig[]>(() => {
    const items: ArenaConfig[] = [];
    const offset = Math.floor(Math.random() * ARENAS.length);
    for (let i = 0; i < TOTAL_STRIP_CARDS; i++) {
      if (i === TARGET_INDEX) {
        items.push(winningArena);
      } else {
        const candidate = ARENAS[(i + offset) % ARENAS.length];
        if (i === TARGET_INDEX - 1 || i === TARGET_INDEX + 1) {
          const alt =
            candidate.id === winningArena.id
              ? ARENAS[(i + offset + 1) % ARENAS.length]
              : candidate;
          items.push(alt);
        } else {
          items.push(candidate);
        }
      }
    }
    return items;
  }, [winningArena]);

  const viewportRef = useRef<HTMLDivElement | null>(null);
  const stripRef = useRef<HTMLDivElement | null>(null);
  const onTickRef = useRef(onTickSound);
  const onLockRef = useRef(onLockSound);
  const onCancelRef = useRef(onCancel);
  const onCompleteRef = useRef(onComplete);
  onTickRef.current = onTickSound;
  onLockRef.current = onLockSound;
  onCancelRef.current = onCancel;
  onCompleteRef.current = onComplete;

  const cancelledRef = useRef(false);
  const rafIdRef = useRef(0);
  const lockTimerRef = useRef(0);
  const isLockedRef = useRef(false);

  const [isLocked, setIsLocked] = useState(false);
  const [metrics, setMetrics] = useState(() =>
    getCardMetrics(typeof window !== 'undefined' ? window.innerWidth : 1024)
  );

  const clearPendingSpinTimers = useCallback(() => {
    if (rafIdRef.current) {
      window.cancelAnimationFrame(rafIdRef.current);
      rafIdRef.current = 0;
    }
    if (lockTimerRef.current) {
      window.clearTimeout(lockTimerRef.current);
      lockTimerRef.current = 0;
    }
  }, []);

  const handleCancelSpin = useCallback(() => {
    if (cancelledRef.current) return;
    cancelledRef.current = true;
    clearPendingSpinTimers();
    onCancelRef.current?.();
  }, [clearPendingSpinTimers]);

  useEffect(() => {
    if (!onCancel) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        handleCancelSpin();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onCancel, handleCancelSpin]);

  useEffect(() => {
    cancelledRef.current = false;
    isLockedRef.current = false;
    setIsLocked(false);
    clearPendingSpinTimers();

    const reducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const readLiveMetrics = () => {
      const vw =
        viewportRef.current?.clientWidth ||
        (typeof window !== 'undefined' ? window.innerWidth : 1024);
      const m = getCardMetrics(vw);
      return { vw, ...m };
    };

    const jitterPx = (Math.random() - 0.5) * 16;

    const handleResize = () => {
      const live = readLiveMetrics();
      setMetrics({ cardWidth: live.cardWidth, cardGap: live.cardGap, stride: live.stride });
      if (isLockedRef.current && stripRef.current) {
        const finalCenter = live.vw * 0.5 - live.cardWidth * 0.5 - TARGET_INDEX * live.stride;
        stripRef.current.style.transform = `translate3d(${finalCenter.toFixed(2)}px, 0, 0)`;
      }
    };
    window.addEventListener('resize', handleResize);

    if (reducedMotion) {
      const live = readLiveMetrics();
      const finalOffset = live.vw * 0.5 - live.cardWidth * 0.5 - TARGET_INDEX * live.stride;
      if (stripRef.current) {
        stripRef.current.style.transform = `translate3d(${finalOffset.toFixed(2)}px, 0, 0)`;
      }
      isLockedRef.current = true;
      setIsLocked(true);
      onLockRef.current?.();
      lockTimerRef.current = window.setTimeout(() => {
        if (cancelledRef.current) return;
        onCompleteRef.current(winningArena);
      }, 700);
      return () => {
        cancelledRef.current = true;
        window.removeEventListener('resize', handleResize);
        clearPendingSpinTimers();
      };
    }

    let lastPassedIdx = -1;
    const startTime = performance.now();

    const step = (now: number) => {
      if (cancelledRef.current) return;
      const elapsed = now - startTime;
      const t = Math.min(1, elapsed / SPIN_DURATION_MS);
      const eased = 1 - Math.pow(1 - t, 3.6);
      const live = readLiveMetrics();
      const centerOffsetNow = live.vw * 0.5 - live.cardWidth * 0.5;
      const startOffsetNow = centerOffsetNow - 1 * live.stride;
      const finalOffsetNow = centerOffsetNow - TARGET_INDEX * live.stride;
      const currentX =
        startOffsetNow + (finalOffsetNow + jitterPx * (1 - t) - startOffsetNow) * eased;

      if (stripRef.current) {
        stripRef.current.style.transform = `translate3d(${currentX.toFixed(2)}px, 0, 0)`;
      }

      const currentIdx = Math.round((centerOffsetNow - currentX) / live.stride);
      if (currentIdx !== lastPassedIdx) {
        lastPassedIdx = currentIdx;
        onTickRef.current?.(t);
      }

      if (t < 1) {
        rafIdRef.current = window.requestAnimationFrame(step);
      } else {
        rafIdRef.current = 0;
        if (stripRef.current) {
          stripRef.current.style.transform = `translate3d(${finalOffsetNow.toFixed(2)}px, 0, 0)`;
        }
        isLockedRef.current = true;
        setIsLocked(true);
        onLockRef.current?.();
        lockTimerRef.current = window.setTimeout(() => {
          if (cancelledRef.current) return;
          onCompleteRef.current(winningArena);
        }, LOCK_REVEAL_MS);
      }
    };

    rafIdRef.current = window.requestAnimationFrame(step);

    return () => {
      cancelledRef.current = true;
      window.removeEventListener('resize', handleResize);
      clearPendingSpinTimers();
    };
  }, [winningArena, clearPendingSpinTimers]);

  const WinIcon = getArenaIcon(winningArena.id);

  return (
    <div
      aria-label="Arena Roulette Selection"
      className="fixed inset-0 z-30 flex flex-col items-center justify-center gap-4 sm:gap-6 py-4 sm:py-6 overflow-y-auto bg-[#07090E]/80 backdrop-blur-[4px] select-none arena-step-enter app-safe-area-root"
    >
      {/* Floating Header */}
      <div className="w-full max-w-5xl px-4 sm:px-8 flex items-center justify-between gap-3 shrink-0">
        {onCancel ? (
          <div className="esports-frame-sm esports-frame-slab shrink-0">
            <button
              type="button"
              onClick={handleCancelSpin}
              aria-label="Cancel Arena Roulette"
              className="btn-arena-utility esports-btn-sm min-h-[44px] px-5 py-2 text-xs text-[#F8FAFC] flex items-center gap-1.5 cursor-pointer whitespace-nowrap leading-none"
            >
              <ArrowLeft className="w-4 h-4 text-[#38BDF8] shrink-0" />
              <span>{cancelLabel}</span>
            </button>
          </div>
        ) : (
          <div className="w-[84px] shrink-0" aria-hidden="true" />
        )}

        <div className="flex flex-col items-center gap-1 text-center min-w-0">
          <span className="font-esports text-[11px] font-semibold tracking-[0.28em] text-[#38BDF8]">
            {isLocked ? 'Arena Locked' : 'Selecting Arena'}
          </span>
          <h2 className="fighting-header font-esports text-2xl sm:text-4xl text-[#F8FAFC] truncate">
            {isLocked ? winningArena.name : 'Arena Roulette'}
          </h2>
        </div>

        <div className="w-[84px] shrink-0" aria-hidden="true" />
      </div>

      {/* Center-Stage Broadcast Horizontal Ribbon with 1.3x Larger Arena Cards */}
      <div className="relative w-screen h-[352px] sm:h-[388px] bg-[#07090E]/92 border-y border-white/10 shadow-[0_0_70px_rgba(0,0,0,0.88)] flex items-center shrink-0">
        {/* Metallic Top & Bottom Border Rails */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute top-0 inset-x-0 h-[3px] z-30"
          style={{
            background:
              'linear-gradient(90deg, rgba(148,163,184,0.18) 0%, #38BDF8 30%, #FBBF24 50%, #F43F5E 70%, rgba(148,163,184,0.18) 100%)',
            boxShadow: '0 1px 10px rgba(56, 189, 248, 0.35)',
          }}
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute bottom-0 inset-x-0 h-[3px] z-30"
          style={{
            background:
              'linear-gradient(90deg, rgba(148,163,184,0.18) 0%, #F43F5E 30%, #FBBF24 50%, #38BDF8 70%, rgba(148,163,184,0.18) 100%)',
            boxShadow: '0 -1px 10px rgba(244, 63, 94, 0.28)',
          }}
        />

        {/* Glowing Center Pointer Needle */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 left-1/2 -translate-x-1/2 z-40 flex flex-col items-center justify-between"
        >
          <div
            className="w-0 h-0 border-l-[10px] border-r-[10px] border-t-[12px] border-l-transparent border-r-transparent"
            style={{
              borderTopColor: isLocked ? winningArena.primaryColor : '#38BDF8',
              filter: `drop-shadow(0 0 12px ${isLocked ? winningArena.primaryColor : '#38BDF8'})`,
            }}
          />
          <div className="relative flex-1 flex items-center justify-center">
            <div
              className="w-[2px] h-full"
              style={{
                backgroundColor: isLocked ? winningArena.primaryColor : '#F8FAFC',
                boxShadow: `0 0 18px 2px ${isLocked ? winningArena.primaryColor : '#38BDF8'}`,
              }}
            />
          </div>
          <div
            className="w-0 h-0 border-l-[10px] border-r-[10px] border-b-[12px] border-l-transparent border-r-transparent"
            style={{
              borderBottomColor: isLocked ? winningArena.primaryColor : '#38BDF8',
              filter: `drop-shadow(0 0 12px ${isLocked ? winningArena.primaryColor : '#38BDF8'})`,
            }}
          />
        </div>

        {/* Edge-Masked Viewport Track */}
        <div
          ref={viewportRef}
          className="esports-roulette-mask relative w-full h-full overflow-hidden flex items-center"
        >
          {/* Moving Track */}
          <div
            ref={stripRef}
            className="flex items-center will-change-transform"
            style={{ gap: `${metrics.cardGap}px` }}
          >
            {stripArenas.map((arena, idx) => {
              const isWinningCard = isLocked && idx === TARGET_INDEX;
              return (
                <div
                  key={`${arena.id}_${idx}`}
                  className="esports-shadow-wrap shrink-0"
                  style={{
                    width: `${metrics.cardWidth}px`,
                    filter: isWinningCard
                      ? `drop-shadow(0 0 26px ${arena.primaryColor}85)`
                      : undefined,
                  }}
                >
                  <div
                    style={{
                      width: `${metrics.cardWidth}px`,
                      boxShadow: isWinningCard
                        ? `inset 0 1px 0 rgba(255,255,255,0.45), inset 0 0 0 2px ${arena.primaryColor}, inset 0 0 28px ${arena.primaryColor}38`
                        : undefined,
                    }}
                    className={`esports-cut esports-slab h-[304px] sm:h-[332px] overflow-hidden flex flex-col justify-between transition-transform duration-200 origin-center ${
                      isWinningCard ? 'bg-[#1D283D] scale-[1.06]' : 'bg-[#0E131F]'
                    }`}
                  >
                    {/* Upper ~60%: Tall Crisp Arena Visual Preview */}
                    <div className="relative h-[176px] sm:h-[196px] w-full border-b border-white/10 shrink-0">
                      <ArenaThumbnailSvg arena={arena} />
                    </div>

                    {/* Lower ~40%: Bold Uppercase Name + Bonus & Readable Description */}
                    <div className="flex-1 px-4 py-3 sm:px-5 sm:py-3.5 flex flex-col justify-between gap-1.5 min-w-0">
                      <div className="min-w-0">
                        <div className="font-esports text-lg sm:text-xl font-bold text-[#F8FAFC] leading-tight truncate">
                          {arena.name}
                        </div>
                        <div
                          className="font-esports text-xs font-bold tracking-wider truncate mt-0.5"
                          style={{ color: arena.primaryColor }}
                        >
                          {arena.bonusTitle}
                        </div>
                      </div>

                      <p className="text-xs sm:text-[13px] text-[#CBD5E1] leading-snug">
                        {arena.bonusDescription}
                      </p>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Chamfered Lock-in Flash Reveal Bar */}
      <div className="w-full max-w-xl px-4">
        <div
          className="esports-shadow-wrap w-full"
          style={{
            filter: isLocked ? `drop-shadow(0 0 24px ${winningArena.primaryColor}45)` : undefined,
          }}
        >
          <div
            className={`esports-cut-sm esports-surface w-full px-4 py-3.5 flex items-center justify-between gap-3 transition-all duration-200 backdrop-blur-md ${
              isLocked ? 'opacity-100 translate-y-0' : 'opacity-80'
            }`}
            style={{
              backgroundColor: isLocked ? `${winningArena.primaryColor}1c` : 'rgba(14, 19, 31, 0.88)',
              boxShadow: isLocked
                ? `inset 0 1px 0 rgba(255,255,255,0.28), inset 0 0 0 1px ${winningArena.primaryColor}`
                : undefined,
            }}
          >
            <div className="flex items-center gap-3 min-w-0">
              <div
                className="esports-cut-sm w-9 h-9 flex items-center justify-center shrink-0"
                style={{
                  backgroundColor: `${winningArena.primaryColor}28`,
                  color: winningArena.primaryColor,
                  boxShadow: `inset 0 0 0 1px ${winningArena.primaryColor}55`,
                }}
              >
                <WinIcon className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <div className="font-esports text-sm font-bold text-[#F8FAFC] truncate">
                  {isLocked ? winningArena.name : 'Rolling 10 Arenas...'}
                </div>
                <div className="text-xs text-[#94A3B8] truncate">
                  {isLocked ? winningArena.bonusDescription : 'Spinning for arena & modifier'}
                </div>
              </div>
            </div>
            {isLocked && (
              <span
                className="font-esports text-xs font-bold tracking-wider shrink-0"
                style={{ color: winningArena.primaryColor }}
              >
                {winningArena.bonusTitle}
              </span>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

export default ArenaRouletteOverlay;
