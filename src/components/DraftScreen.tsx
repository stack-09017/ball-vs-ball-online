import React, { useMemo, useState, useEffect, useRef } from 'react';
import {
  ArrowLeft,
  BookOpen,
  Bot,
  Check,
  Coins,
  Dices,
  Link2,
  Lock,
  Play,
  RotateCcw,
  Search,
  Settings2,
  X,
} from 'lucide-react';
import { ArchetypePreviewCanvas } from './ArchetypePreviewCanvas';
import { ArenaLayoutSelector } from './ArenaLayoutSelector';
import { ArenaRouletteOverlay } from './ArenaRouletteOverlay';
import { ARENAS, type ArenaConfig } from '../engine/arenas';
import { getArchetypePhysicsProfile } from '../physics/physicsConfig';
import {
  getBallAutoStats,
  getBallPowerBadgeInfo,
} from '../physics/legacyBallSpecs';
import {
  sortBallsWithFavoritesFirst,
} from '../engine/archetypeProgression';
import type { RecentMatchHistoryState } from '../engine/matchHistory';
import {
  LOCAL_MATCH_FORMAT_SPECS,
  type LocalMatchFormatId,
} from '../engine/localMatchFormat';
import {
  DEFAULT_LOCAL_MUTATORS,
  hasAnyActiveLocalMutator,
  LOCAL_MUTATOR_SPECS,
  type LocalMutatorId,
  type LocalMutatorState,
} from '../engine/localMutators';
import type { ArenaVisualThemeId } from '../engine/comfortPrefs';
import { buildShareableSetupUrl } from '../engine/setupLink';
import {
  sanitizeLocalPlayerNameInput,
  type LocalRivalryRecord,
} from '../engine/tournamentBracket';

export interface DraftBallOption {
  id: string;
  name: string;
  badge: string;
  description: string;
}

export interface DraftBallMeta {
  color: string;
  glowColor: string;
  emoji: string;
  speed: string;
  mass: string;
  libraryDescription: string;
}

export interface DraftScreenProps {
  balls: DraftBallOption[];
  visualMeta: Record<string, DraftBallMeta>;
  draftPoolIds: string[];
  unlockedBalls: string[];
  coins: number;
  isOnlineMode: boolean;
  isBotMode?: boolean;
  opponentType?: 'bot' | 'online';
  playAgainstBot: boolean;
  onlineRoomId: string;
  onlineRole: 'Player 1' | 'Player 2' | null;
  username: string;
  p1Name: string;
  p2Name: string;
  onChangeP1Name: (name: string) => void;
  p1Hearts: number;
  p2Hearts: number;
  p1Drafting: string | null;
  p2Drafting: string | null;
  p1Locked: boolean;
  p2Locked: boolean;
  isDraftLockedWaiting: boolean;
  opponentDraftLocked: boolean;
  selectedArenaChoice: string;
  onChangeArena: (arena: string) => void;
  startingHealth: number;
  onChangeStartingHealth: (hp: number) => void;
  rerollErrorFlash: boolean;
  onRerollDraft: () => void;
  onSelectPreview: (side: 'p1' | 'p2', ballId: string) => void;
  onLocalLockPlayer: (side: 'p1' | 'p2', ballId: string) => void;
  onResetLocalDraft: () => void;
  onEnterArena: (arenaOverrideId?: string) => void;
  onOnlineLockStarted: (ballId: string) => void;
  emitWsEvent: (type: string, payload?: unknown) => boolean;
  onBack: () => void;
  onOpenLibrary: () => void;
  onOpenRosterGuide?: () => void;
  recentMatchHistory?: RecentMatchHistoryState;
  favoriteBallIds?: string[];
  onToggleFavorite?: (ballId: string) => void;
  archetypeWins?: Record<string, number>;
  selectedArenaLayout?: number | 'auto';
  onChangeArenaLayout?: (layout: number | 'auto') => void;
  localMatchFormat?: LocalMatchFormatId;
  onChangeLocalMatchFormat?: (fmt: LocalMatchFormatId) => void;
  localDuelMode?: 'solo' | 'cpu_vs_cpu' | 'gauntlet' | 'drills';
  arenaTheme?: ArenaVisualThemeId;
  localMutators?: LocalMutatorState;
  onToggleLocalMutator?: (id: LocalMutatorId) => void;
  onResetLocalMutators?: () => void;
  onLaunchMirrorMatch?: (ballId: string) => void;
  onLaunchMysteryDuel?: (p1Id: string, p2Id: string, layoutIdx: number) => void;
  onUiClick?: (variant: 'click' | 'confirm' | 'cancel') => void;
  onRouletteTick?: (progress01: number) => void;
  onRouletteLock?: () => void;
  localRivalryRecord?: LocalRivalryRecord | null;
  onResetLocalRivalry?: () => void;
  autoRotateArena?: boolean;
  onToggleAutoRotateArena?: () => void;
}

type DraftPoolFilter = 'pool' | 'all' | 'unlocked';

export const DraftScreen: React.FC<DraftScreenProps> = ({
  balls,
  visualMeta,
  draftPoolIds,
  unlockedBalls,
  coins,
  isOnlineMode,
  isBotMode: _isBotMode = true,
  opponentType: _opponentType = 'bot',
  playAgainstBot: _playAgainstBot,
  onlineRoomId,
  onlineRole,
  username,
  p1Name,
  p2Name,
  onChangeP1Name,
  p1Drafting,
  p2Drafting,
  p1Locked,
  p2Locked,
  isDraftLockedWaiting,
  opponentDraftLocked,
  selectedArenaChoice,
  onChangeArena,
  startingHealth,
  onChangeStartingHealth,
  rerollErrorFlash,
  onRerollDraft,
  onSelectPreview,
  onLocalLockPlayer,
  onResetLocalDraft,
  onEnterArena,
  onOnlineLockStarted,
  emitWsEvent,
  onBack,
  onOpenLibrary,
  onOpenRosterGuide,
  favoriteBallIds = [],
  selectedArenaLayout = 0,
  onChangeArenaLayout,
  localMatchFormat = 'bo3',
  onChangeLocalMatchFormat,
  localDuelMode = 'solo',
  arenaTheme = 'neon_grid',
  localMutators = DEFAULT_LOCAL_MUTATORS,
  onToggleLocalMutator,
  onResetLocalMutators,
  onLaunchMirrorMatch,
  onLaunchMysteryDuel,
  onUiClick,
  onRouletteTick,
  onRouletteLock,
  autoRotateArena = false,
  onToggleAutoRotateArena,
}) => {
  // Default strictly to the 3-Ball Draft Pool across all modes
  const [filterMode, setFilterMode] = useState<DraftPoolFilter>('pool');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [hoveredBallId, setHoveredBallId] = useState<string | null>(null);
  const [isMatchOptionsOpen, setIsMatchOptionsOpen] = useState<boolean>(false);
  const [isSpinningRoulette, setIsSpinningRoulette] = useState<boolean>(false);
  const [onlineLockError, setOnlineLockError] = useState<string | null>(null);
  const [shuffleGeneration, setShuffleGeneration] = useState<number>(0);
  const [setupCopied, setSetupCopied] = useState<boolean>(false);
  const setupCopyTimerRef = useRef<number | null>(null);
  const prevPoolSignatureRef = useRef<string>(draftPoolIds.join('|'));

  useEffect(() => {
    return () => {
      if (setupCopyTimerRef.current !== null) {
        window.clearTimeout(setupCopyTimerRef.current);
      }
    };
  }, []);

  // Trigger crisp shuffle entrance animation whenever the 3-ball draft pool refreshes
  useEffect(() => {
    const nextSig = draftPoolIds.join('|');
    if (nextSig !== prevPoolSignatureRef.current) {
      prevPoolSignatureRef.current = nextSig;
      setShuffleGeneration((g) => g + 1);
    }
  }, [draftPoolIds]);

  const isCpuVsCpu = !isOnlineMode && localDuelMode === 'cpu_vs_cpu';
  const isGauntlet = !isOnlineMode && localDuelMode === 'gauntlet';
  const autoPickP2 = !isOnlineMode && !isCpuVsCpu;
  const anyMutatorActive = hasAnyActiveLocalMutator(localMutators);

  const [inspectedBallId, setInspectedBallId] = useState<string>(
    () =>
      (p1Drafting && draftPoolIds.includes(p1Drafting)
        ? p1Drafting
        : draftPoolIds[0]) ||
      balls[0]?.id ||
      'standard'
  );

  // Sync inspected ball cleanly whenever draft pool updates or turn switches
  useEffect(() => {
    if (isOnlineMode) {
      setFilterMode('pool');
      setSearchQuery('');
      if (p1Drafting && draftPoolIds.includes(p1Drafting)) {
        setInspectedBallId(p1Drafting);
      } else if (draftPoolIds[0]) {
        setInspectedBallId(draftPoolIds[0]);
      }
      return;
    }

    if (filterMode === 'pool') {
      if (!p1Locked) {
        if (p1Drafting && draftPoolIds.includes(p1Drafting)) {
          setInspectedBallId(p1Drafting);
        } else if (draftPoolIds[0]) {
          setInspectedBallId(draftPoolIds[0]);
        }
      } else if (!p2Locked) {
        if (p2Drafting && draftPoolIds.includes(p2Drafting)) {
          setInspectedBallId(p2Drafting);
        } else if (draftPoolIds[0]) {
          setInspectedBallId(draftPoolIds[0]);
        }
      }
    } else {
      if (!p1Locked && p1Drafting) {
        setInspectedBallId(p1Drafting);
      } else if (p1Locked && !p2Locked && p2Drafting) {
        setInspectedBallId(p2Drafting);
      }
    }
  }, [isOnlineMode, filterMode, draftPoolIds, p1Drafting, p2Drafting, p1Locked, p2Locked]);

  const activeTurnSide: 'p1' | 'p2' = useMemo(() => {
    if (isOnlineMode) return 'p1';
    if (!p1Locked) return 'p1';
    if (!p2Locked && !autoPickP2) return 'p2';
    return 'p1';
  }, [isOnlineMode, p1Locked, p2Locked, autoPickP2]);

  const filteredBalls = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const baseFiltered = balls.filter((b) => {
      if (isOnlineMode || filterMode === 'pool') {
        return draftPoolIds.includes(b.id);
      }
      if (filterMode === 'unlocked' && !unlockedBalls.includes(b.id)) return false;
      if (!q) return true;
      return (
        b.name.toLowerCase().includes(q) ||
        b.badge.toLowerCase().includes(q) ||
        b.id.toLowerCase().includes(q)
      );
    });
    if (isOnlineMode || filterMode === 'pool') {
      // Preserve draft pool deal order for clean 3-card layout
      const orderMap = new Map(draftPoolIds.map((id, idx) => [id, idx]));
      return [...baseFiltered].sort(
        (a, b) => (orderMap.get(a.id) ?? 99) - (orderMap.get(b.id) ?? 99)
      );
    }
    return sortBallsWithFavoritesFirst(baseFiltered, favoriteBallIds);
  }, [
    balls,
    isOnlineMode,
    filterMode,
    draftPoolIds,
    unlockedBalls,
    searchQuery,
    favoriteBallIds,
  ]);

  const previewBallId = hoveredBallId || inspectedBallId;
  const previewBall = useMemo(
    () => balls.find((b) => b.id === previewBallId) || filteredBalls[0] || balls[0],
    [balls, filteredBalls, previewBallId]
  );
  const previewMeta = visualMeta[previewBall?.id] || {
    color: '#38bdf8',
    glowColor: '#0284c7',
    emoji: '⚔️',
    speed: '9.2 u/s',
    mass: '32 kg',
    libraryDescription: '',
  };
  const previewPhys = useMemo(
    () => getArchetypePhysicsProfile(previewBall?.id || 'standard'),
    [previewBall]
  );
  const previewPower = useMemo(
    () => getBallPowerBadgeInfo(previewBall?.id || 'standard', previewPhys),
    [previewBall, previewPhys]
  );

  const previewStatBars = useMemo(() => {
    const autoStats = getBallAutoStats(previewPhys);
    return {
      massPct: autoStats.mass,
      speedPct: autoStats.speed,
      curvePct: autoStats.curve,
      massLabel: previewMeta.mass || `${autoStats.mass}`,
      speedLabel: previewMeta.speed || `${autoStats.speed}`,
      curveLabel: `${previewPhys.magnusMult.toFixed(2)}x`,
    };
  }, [previewPhys, previewMeta]);

  const handleCardSelect = (ballId: string) => {
    if (isSpinningRoulette) return;
    if ((isOnlineMode || filterMode === 'pool') && !draftPoolIds.includes(ballId)) {
      return;
    }
    setInspectedBallId(ballId);
    if (isOnlineMode) {
      if (!p1Locked && !isDraftLockedWaiting) {
        onSelectPreview('p1', ballId);
      }
      return;
    }
    if (!p1Locked) {
      onSelectPreview('p1', ballId);
    } else if (!p2Locked && !autoPickP2) {
      onSelectPreview('p2', ballId);
    }
  };

  const handleRandomPick = () => {
    const pool = balls.filter(
      (b) =>
        b.id !== 'capedbaldy' &&
        (isOnlineMode || filterMode === 'pool'
          ? draftPoolIds.includes(b.id)
          : unlockedBalls.includes(b.id))
    );
    const candidates = pool.length > 0 ? pool : balls;
    const randomBall = candidates[Math.floor(Math.random() * candidates.length)];
    if (randomBall) {
      handleCardSelect(randomBall.id);
    }
  };

  const launchLocalRouletteOrEnter = () => {
    onUiClick?.('confirm');
    setIsSpinningRoulette(true);
  };

  const handleConfirmCurrentAction = () => {
    if (isSpinningRoulette) return;
    const candidateId =
      activeTurnSide === 'p1'
        ? p1Drafting || inspectedBallId || filteredBalls[0]?.id
        : p2Drafting || inspectedBallId || filteredBalls[0]?.id;

    if (!candidateId) return;

    if (isOnlineMode) {
      if (p1Locked || isDraftLockedWaiting) return;
      const safeOnlinePick = draftPoolIds.includes(candidateId)
        ? candidateId
        : draftPoolIds[0];
      if (!safeOnlinePick) return;

      const sent = emitWsEvent('lock_draft', {
        roomId: onlineRoomId,
        playerSide: onlineRole === 'Player 2' ? 'p2' : 'p1',
        ballId: safeOnlinePick,
        username,
        name: username,
        startingHealth,
      });
      if (!sent) {
        setOnlineLockError('Connection lost before your pick was sent. Reconnect, then lock again.');
        return;
      }

      setOnlineLockError(null);
      onOnlineLockStarted(safeOnlinePick);
      return;
    }

    if (!p1Locked) {
      onLocalLockPlayer('p1', candidateId);
      if (autoPickP2) {
        launchLocalRouletteOrEnter();
      }
      return;
    }

    if (!p2Locked && !autoPickP2) {
      onLocalLockPlayer('p2', candidateId);
      launchLocalRouletteOrEnter();
      return;
    }

    if (p1Locked && p2Locked) {
      launchLocalRouletteOrEnter();
    }
  };

  // Keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (isSpinningRoulette) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }

      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        if (isMatchOptionsOpen) {
          onUiClick?.('cancel');
          setIsMatchOptionsOpen(false);
          return;
        }
        if (!isOnlineMode && (p1Locked || p2Locked)) {
          onUiClick?.('cancel');
          onResetLocalDraft();
          return;
        }
        onUiClick?.('cancel');
        onBack();
        return;
      }

      if (filteredBalls.length === 0) return;
      const currentIdx = filteredBalls.findIndex((b) => b.id === inspectedBallId);

      if (e.key === '1' || e.key === '2' || e.key === '3') {
        const pickIdx = Number(e.key) - 1;
        const targetBall = filteredBalls[pickIdx];
        if (targetBall) {
          e.preventDefault();
          handleCardSelect(targetBall.id);
        }
      } else if (e.key === 'd' || e.key === 'D') {
        e.preventDefault();
        const nextIdx =
          currentIdx < 0 ? 0 : (currentIdx + 1) % filteredBalls.length;
        const nextBall = filteredBalls[nextIdx];
        if (nextBall) handleCardSelect(nextBall.id);
      } else if (e.key === 'a' || e.key === 'A') {
        e.preventDefault();
        const prevIdx =
          currentIdx < 0
            ? 0
            : (currentIdx - 1 + filteredBalls.length) % filteredBalls.length;
        const prevBall = filteredBalls[prevIdx];
        if (prevBall) handleCardSelect(prevBall.id);
      } else if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        handleConfirmCurrentAction();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  const isPreviewLockedOwned =
    isOnlineMode || filterMode === 'pool' || unlockedBalls.includes(previewBall?.id || '');
  const isDraftLockDisabled = isOnlineMode && (p1Locked || isDraftLockedWaiting);
  const canReroll = coins >= 25 && !isDraftLockDisabled && !isSpinningRoulette;

  const modeTitle = isOnlineMode
    ? 'Online Draft'
    : isCpuVsCpu
    ? 'CPU vs CPU'
    : isGauntlet
    ? 'Gauntlet'
    : 'Local Play';

  const handleRouletteComplete = (winningArena: ArenaConfig) => {
    onChangeArena(winningArena.id);
    setIsSpinningRoulette(false);
    onEnterArena(winningArena.id);
  };

  const handleRouletteCancel = () => {
    onUiClick?.('cancel');
    setIsSpinningRoulette(false);
    if (!isOnlineMode) {
      onResetLocalDraft();
    }
  };

  if (isSpinningRoulette) {
    return (
      <ArenaRouletteOverlay
        onTickSound={onRouletteTick}
        onLockSound={onRouletteLock}
        onCancel={handleRouletteCancel}
        onComplete={handleRouletteComplete}
      />
    );
  }

  return (
    <div className="w-full max-w-5xl mx-auto min-h-[100dvh] px-4 sm:px-8 py-5 sm:py-8 flex flex-col justify-between gap-6 select-none app-safe-area-root">
      {/* Top Bar: Back + Mode Title (left) & Currency Balance + Match Options (right) */}
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="esports-frame-sm esports-frame-slab shrink-0">
            <button
              type="button"
              onClick={onBack}
              className="btn-arena-utility esports-btn-sm min-h-[44px] px-5 py-2 text-xs text-[#F8FAFC] flex items-center gap-1.5 cursor-pointer whitespace-nowrap leading-none"
            >
              <ArrowLeft className="w-4 h-4 text-[#38BDF8] shrink-0" />
              <span>Back</span>
            </button>
          </div>
          <div className="min-w-0">
            <h2 className="fighting-header font-esports text-2xl sm:text-3xl text-[#F8FAFC] truncate">
              {modeTitle}
            </h2>
            {!isOnlineMode && isCpuVsCpu && (
              <p className="text-[11px] text-[#94A3B8] truncate">
                {!p1Locked
                  ? `Picking for ${p1Name || 'CPU 1'} (CPU 1)`
                  : !p2Locked
                  ? `Picking for ${p2Name || 'CPU 2'} (CPU 2)`
                  : 'Both Balls Ready'}
              </p>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          {/* Currency Balance Badge */}
          <div
            aria-label={`Balance: ${coins} coins`}
            className="esports-cut-sm esports-surface min-h-[44px] px-4 py-1.5 flex items-center gap-1.5 shrink-0 shadow-[inset_0_1px_0_rgba(251,191,36,0.3),inset_0_0_0_1px_rgba(251,191,36,0.35)]"
          >
            <Coins className="w-3.5 h-3.5 text-[#FBBF24] drop-shadow-[0_0_8px_rgba(251,191,36,0.65)] shrink-0" />
            <span className="font-mono text-xs font-bold text-[#FBBF24] tabular-nums">
              {coins.toLocaleString()}
            </span>
          </div>

          {!isOnlineMode && (
            <div className={`esports-frame-sm ${anyMutatorActive ? 'esports-frame-gold' : 'esports-frame-slab'} shrink-0`}>
              <button
                type="button"
                id="draft-match-options-btn"
                onClick={() => {
                  onUiClick?.('click');
                  setIsMatchOptionsOpen(true);
                }}
                className="btn-arena-utility esports-btn-sm min-h-[44px] px-5 py-2 text-xs text-[#F8FAFC] flex items-center gap-1.5 cursor-pointer whitespace-nowrap leading-none"
              >
                <Settings2 className="w-4 h-4 text-[#38BDF8] shrink-0" />
                <span className="hidden sm:inline">Options</span>
              </button>
            </div>
          )}
        </div>
      </div>

      {/* VS Preview Header (Single-Player vs. Autonomous Bot AI) */}
      {autoPickP2 && (
        <div className="esports-shadow-wrap w-full">
          <div className="esports-cut-sm esports-surface px-4 py-3 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 shadow-[inset_0_1px_0_rgba(255,255,255,0.12)]">
            {/* Left: Player 1 Preview */}
            <div className="flex items-center gap-3 min-w-0 flex-1">
              {previewBall && (
                <div className="relative shrink-0">
                  <ArchetypePreviewCanvas
                    archetypeId={previewBall.id}
                    primaryColor={previewMeta.color}
                    glowColor={previewMeta.glowColor}
                    emoji={previewMeta.emoji}
                    size={42}
                    isSelected={true}
                    animate={false}
                  />
                </div>
              )}
              <div className="min-w-0">
                <span className="text-[10px] font-esports font-bold uppercase tracking-widest text-[#38BDF8] block truncate">
                  {p1Name || 'Player 1'}
                </span>
                <span className="fighting-header font-esports text-base sm:text-lg text-[#F8FAFC] block truncate">
                  {previewBall?.name || 'Select Fighter'}
                </span>
              </div>
            </div>

            {/* Center VS Divider */}
            <div className="hidden sm:flex items-center justify-center shrink-0 px-2">
              <span className="font-esports text-sm font-black italic tracking-widest text-slate-400">
                VS
              </span>
            </div>

            {/* Right: Locked Crimson AI Challenger Badge */}
            <div className="flex items-center sm:justify-end gap-2.5 flex-1 min-w-0">
              <div
                aria-label="AI Challenger — Random Opponent"
                className="esports-cut-sm w-full sm:w-auto px-3.5 py-2 bg-[#230B14]/90 border border-[#F43F5E]/55 shadow-[inset_0_1px_0_rgba(251,113,133,0.32),0_0_16px_rgba(244,63,94,0.2)] flex items-center justify-center sm:justify-end gap-2"
              >
                <Lock className="w-3.5 h-3.5 text-[#FB7185] shrink-0" />
                <Bot className="w-4 h-4 text-[#F43F5E] shrink-0" />
                <span className="font-esports text-[11px] font-bold uppercase tracking-wider text-[#FFE4E6] truncate">
                  AI CHALLENGER · RANDOM OPPONENT
                </span>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Center Stage: 3-Ball Pro Fighter Cards Side-by-Side */}
      {isOnlineMode || filterMode === 'pool' ? (
        <>
          <div className="my-auto py-2">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 sm:gap-6">
              {filteredBalls.slice(0, 3).map((ball, cardIdx) => {
                const meta = visualMeta[ball.id] || {
                  color: '#38bdf8',
                  glowColor: '#0284c7',
                  emoji: '⚔️',
                  speed: '9.2 u/s',
                  mass: '32 kg',
                  libraryDescription: '',
                };
                const phys = getArchetypePhysicsProfile(ball.id);
                const autoStats = getBallAutoStats(phys);
                const powerInfo = getBallPowerBadgeInfo(ball.id, phys);
                const powerOneLiner =
                  ball.id === 'capedbaldy'
                    ? 'Deals 14 DMG. Below 20 HP: Angry Stance 9999 DMG.'
                    : powerInfo.powerOneLiner;

                const isFocused = inspectedBallId === ball.id;
                const isP1Selected = p1Drafting === ball.id;
                const isP2Selected = isCpuVsCpu && p2Drafting === ball.id;
                const isLit =
                  activeTurnSide === 'p2'
                    ? isP2Selected || isFocused
                    : isP1Selected || isFocused;
                const rimColor =
                  activeTurnSide === 'p2' && isLit ? '#F97316' : meta.color;

                return (
                  <div
                    key={`${ball.id}_${shuffleGeneration}`}
                    style={{
                      animationDelay: `${cardIdx * 55}ms`,
                      filter: isLit
                        ? `drop-shadow(0 16px 28px rgba(0, 0, 0, 0.84)) drop-shadow(0 0 22px ${rimColor}58)`
                        : undefined,
                    }}
                    className={`arena-draft-shuffle-in esports-shadow-wrap transition-transform duration-150 ${
                      isLit ? '-translate-y-2' : 'hover:-translate-y-2'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => handleCardSelect(ball.id)}
                      onMouseEnter={() => setHoveredBallId(ball.id)}
                      onMouseLeave={() => setHoveredBallId(null)}
                      style={{
                        boxShadow: isLit
                          ? `inset 0 1px 0 rgba(255,255,255,0.28), inset 0 0 0 1.5px ${rimColor}`
                          : undefined,
                      }}
                      className={`esports-cut esports-surface w-full h-full p-4 sm:p-5 text-left flex flex-col gap-3.5 transition-colors duration-150 cursor-pointer active:scale-[0.985] ${
                        isLit ? '!bg-[#1D283D]' : 'hover:!bg-[#161E2E]'
                      }`}
                    >
                      {/* Ball Preview + Name */}
                      <div className="flex sm:flex-col items-center sm:text-center gap-3.5 sm:gap-3">
                        <div className="relative flex items-center justify-center shrink-0">
                          <div
                            aria-hidden="true"
                            className="absolute -inset-3 rounded-full pointer-events-none transition-opacity duration-150"
                            style={{
                              opacity: isLit ? 1 : 0.45,
                              background: `radial-gradient(circle, ${rimColor}52 0%, ${rimColor}18 52%, transparent 74%)`,
                            }}
                          />
                          <ArchetypePreviewCanvas
                            archetypeId={ball.id}
                            primaryColor={meta.color}
                            glowColor={meta.glowColor}
                            emoji={meta.emoji}
                            size={76}
                            isSelected={isLit}
                            animate={isLit}
                          />
                        </div>

                        <div className="min-w-0 flex-1 sm:w-full">
                          <div className="flex items-center sm:justify-center gap-1.5">
                            <span className="fighting-header font-esports text-xl text-[#F8FAFC] truncate">
                              {ball.name}
                            </span>
                            {isP1Selected && !isOnlineMode && p1Locked && (
                              <span className="font-esports text-[10px] font-bold text-[#38BDF8] shrink-0">
                                P1
                              </span>
                            )}
                          </div>
                          <span className="text-[11px] font-medium text-[#94A3B8] truncate block">
                            {phys.shortTag}
                          </span>
                        </div>
                      </div>

                      {/* 3 Segmented Tech Stat Bars */}
                      <div className="w-full space-y-2 pt-2.5 border-t border-white/12">
                        {(
                          [
                            ['Mass', autoStats.mass, meta.mass || `${autoStats.mass}`, '#F97316'],
                            ['Speed', autoStats.speed, meta.speed || `${autoStats.speed}`, '#38BDF8'],
                            ['Curve', autoStats.curve, `${phys.magnusMult.toFixed(1)}x`, '#C084FC'],
                          ] as const
                        ).map(([label, pct, valLabel, barColor]) => {
                          const activeSegments = Math.max(1, Math.min(10, Math.round(pct / 10)));
                          return (
                            <div key={label} className="flex items-center gap-2 text-[11px]">
                              <span className="w-10 text-[#94A3B8] font-medium shrink-0">
                                {label}
                              </span>
                              <div className="flex-1 grid grid-cols-10 gap-[3px]">
                                {Array.from({ length: 10 }, (_, segIdx) => {
                                  const lit = segIdx < activeSegments;
                                  return (
                                    <span
                                      key={segIdx}
                                      className="h-1.5 transition-colors duration-150"
                                      style={{
                                        backgroundColor: lit ? barColor : 'rgba(7, 9, 14, 0.85)',
                                        boxShadow: lit ? `0 0 6px ${barColor}55` : undefined,
                                      }}
                                    />
                                  );
                                })}
                              </div>
                              <span className="w-11 text-right font-mono font-bold text-[#F8FAFC] tabular-nums truncate shrink-0">
                                {valLabel}
                              </span>
                            </div>
                          );
                        })}
                      </div>

                      {/* 1-Line Power Description */}
                      <p className="text-xs text-[#94A3B8] leading-snug line-clamp-2 min-h-[34px]">
                        {powerOneLiner}
                      </p>
                    </button>
                  </div>
                );
              })}
            </div>
          </div>

          {onlineLockError && (
            <p role="alert" className="w-full max-w-lg mx-auto text-sm text-center text-[#F87171]">
              {onlineLockError}
            </p>
          )}

          {/* Bottom Bar: Centered Molten Gold Reroll (Cost: 25) + Electric LOCK IN */}
          <div className="w-full max-w-lg mx-auto flex flex-col sm:flex-row items-stretch sm:items-center gap-3 pb-1">
            <div
              className={`esports-frame-sm ${
                rerollErrorFlash
                  ? 'esports-frame-crimson animate-bounce'
                  : canReroll
                  ? 'esports-frame-gold'
                  : 'esports-frame-muted'
              }`}
            >
              <button
                type="button"
                id="reroll-btn"
                disabled={!canReroll}
                onClick={onRerollDraft}
                title={!canReroll && coins < 25 ? 'Need 25 Coins to Reroll' : 'Reroll 3-Ball Draft (25 Coins)'}
                className={`esports-btn-sm w-full min-h-[52px] px-6 text-xs flex items-center justify-center gap-2 whitespace-nowrap leading-none ${
                  rerollErrorFlash
                    ? 'btn-arena-danger cursor-pointer'
                    : canReroll
                    ? 'btn-arena-gold cursor-pointer'
                    : 'btn-arena-utility cursor-not-allowed'
                }`}
              >
                <RotateCcw className={`w-4 h-4 relative z-10 shrink-0 ${canReroll && !rerollErrorFlash ? 'text-[#07090E]' : ''}`} />
                <span className="relative z-10 font-extrabold">
                  {coins < 25 ? 'REROLL · NEED 25 COINS' : 'REROLL (25 COINS)'}
                </span>
              </button>
            </div>

            {isCpuVsCpu && p1Locked && !p2Locked && (
              <div className="esports-frame-sm esports-frame-slab">
                <button
                  type="button"
                  onClick={onResetLocalDraft}
                  className="btn-arena-utility esports-btn-sm w-full min-h-[52px] px-5 text-xs text-[#F8FAFC] cursor-pointer whitespace-nowrap leading-none"
                >
                  Reset CPU 1
                </button>
              </div>
            )}

            {isOnlineMode ? (
              <div
                className={`esports-frame-sm flex-1 ${
                  p1Locked || isDraftLockedWaiting ? 'esports-frame-emerald' : 'esports-frame-primary'
                }`}
              >
                <button
                  id="confirm-btn"
                  type="button"
                  disabled={p1Locked || isDraftLockedWaiting}
                  onClick={handleConfirmCurrentAction}
                  className={`esports-btn-sm w-full min-h-[52px] px-7 font-esports text-sm flex items-center justify-center gap-2 whitespace-nowrap leading-none ${
                    p1Locked || isDraftLockedWaiting
                      ? 'bg-[#081F18] text-[#10B981] cursor-default font-bold uppercase tracking-wider'
                      : 'btn-arena-primary cursor-pointer'
                  }`}
                >
                  <Play className="w-4 h-4 fill-current relative z-10 shrink-0" />
                  <span className="relative z-10">
                    {p1Locked || isDraftLockedWaiting
                      ? opponentDraftLocked
                        ? 'LAUNCHING...'
                        : 'LOCKED · WAITING...'
                      : 'LOCK IN'}
                  </span>
                </button>
              </div>
            ) : (
              <div
                className={`esports-frame-sm flex-1 ${
                  activeTurnSide === 'p1' ? 'esports-frame-primary' : 'esports-frame-p2'
                }`}
              >
                <button
                  id="confirm-btn"
                  type="button"
                  onClick={handleConfirmCurrentAction}
                  className={`esports-btn-sm w-full min-h-[52px] px-7 text-sm flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap leading-none ${
                    activeTurnSide === 'p1'
                      ? 'btn-arena-primary'
                      : 'btn-arena-primary-p2'
                  }`}
                >
                  <Play className="w-4 h-4 fill-current relative z-10 shrink-0" />
                  <span className="relative z-10">
                    {autoPickP2
                      ? 'LOCK IN'
                      : activeTurnSide === 'p1'
                      ? 'LOCK IN CPU 1'
                      : 'LOCK IN CPU 2'}
                  </span>
                </button>
              </div>
            )}
          </div>
        </>
      ) : (
        /* Optional Full Roster Browse Mode (only when user switches Roster View in Match Options) */
        <div className="w-full max-w-4xl mx-auto my-auto flex flex-col gap-4">
          <div className="max-h-[38dvh] overflow-y-auto pr-1 grid grid-cols-3 sm:grid-cols-5 gap-2.5">
            {filteredBalls.map((ball) => {
              const meta = visualMeta[ball.id] || {
                color: '#38bdf8',
                glowColor: '#0284c7',
                emoji: '⚔️',
                speed: '9.2 u/s',
                mass: '32 kg',
                libraryDescription: '',
              };
              const roleTag = getArchetypePhysicsProfile(ball.id).shortTag;
              const isFocused = inspectedBallId === ball.id;
              const isP1Selected = p1Drafting === ball.id;
              const isP2Selected = isCpuVsCpu && p2Drafting === ball.id;
              const isLit = isFocused || isP1Selected || isP2Selected;

              const rimColor =
                isP1Selected && isP2Selected
                  ? '#c084fc'
                  : isP1Selected || isFocused
                  ? meta.color
                  : isP2Selected
                  ? '#fb923c'
                  : null;

              return (
                <div
                  key={ball.id}
                  style={
                    rimColor
                      ? {
                          background: rimColor,
                          filter: `drop-shadow(0 8px 16px rgba(0, 0, 0, 0.65)) drop-shadow(0 0 12px ${rimColor}44)`,
                        }
                      : undefined
                  }
                  className={`esports-frame-sm ${!rimColor ? 'esports-frame-slab' : ''}`}
                >
                  <button
                    type="button"
                    onClick={() => handleCardSelect(ball.id)}
                    onMouseEnter={() => setHoveredBallId(ball.id)}
                    onMouseLeave={() => setHoveredBallId(null)}
                    className={`esports-btn-sm px-3 py-3 flex flex-col items-center justify-center gap-1 transition-colors duration-150 cursor-pointer active:scale-[0.98] ${
                      isLit
                        ? 'bg-[#1D283D]'
                        : 'bg-[#0E131F] hover:bg-[#161E2E]'
                    }`}
                  >
                    <ArchetypePreviewCanvas
                      archetypeId={ball.id}
                      primaryColor={meta.color}
                      glowColor={meta.glowColor}
                      emoji={meta.emoji}
                      size={48}
                      isSelected={isLit}
                      animate={isLit}
                    />
                    <span className="text-xs font-bold text-[#F8FAFC] text-center truncate w-full mt-1">
                      {ball.name}
                    </span>
                    <span className="text-[10px] font-medium text-[#94A3B8] text-center truncate w-full">
                      {roleTag}
                    </span>
                  </button>
                </div>
              );
            })}
          </div>

          <div className="esports-shadow-wrap">
            <div className="esports-cut esports-surface p-5 flex flex-col gap-3.5">
              {previewBall && (
                <>
                  <div className="flex items-center gap-4 min-w-0">
                    <ArchetypePreviewCanvas
                      archetypeId={previewBall.id}
                      primaryColor={previewMeta.color}
                      glowColor={previewMeta.glowColor}
                      emoji={previewMeta.emoji}
                      size={54}
                      isSelected={true}
                      animate={true}
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 min-w-0">
                        <h3 className="fighting-header text-xl text-white tracking-wide truncate">
                          {previewBall.name}
                        </h3>
                        {!isPreviewLockedOwned && (
                          <span className="inline-flex items-center gap-1 text-[11px] font-mono font-bold text-amber-300 shrink-0">
                            <Lock className="w-3 h-3" /> Locked
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-slate-300 leading-relaxed line-clamp-2 sm:line-clamp-1">
                        {previewBall.id === 'capedbaldy'
                          ? 'Deals 14 DMG. Below 20 HP, enters Angry Stance and deals 9999 DMG.'
                          : previewPower.powerOneLiner}
                      </p>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 py-3 border-y border-white/10">
                    <div>
                      <div className="flex items-center justify-between text-xs mb-1.5">
                        <span className="text-slate-400 font-medium">Mass</span>
                        <span className="font-mono font-bold text-white tabular-nums">
                          {previewStatBars.massLabel}
                        </span>
                      </div>
                      <div className="w-full h-1.5 bg-black/60 overflow-hidden">
                        <div
                          className="h-full bg-orange-400"
                          style={{ width: `${previewStatBars.massPct}%` }}
                        />
                      </div>
                    </div>
                    <div>
                      <div className="flex items-center justify-between text-xs mb-1.5">
                        <span className="text-slate-400 font-medium">Speed</span>
                        <span className="font-mono font-bold text-white tabular-nums">
                          {previewStatBars.speedLabel}
                        </span>
                      </div>
                      <div className="w-full h-1.5 bg-black/60 overflow-hidden">
                        <div
                          className="h-full bg-cyan-400"
                          style={{ width: `${previewStatBars.speedPct}%` }}
                        />
                      </div>
                    </div>
                    <div>
                      <div className="flex items-center justify-between text-xs mb-1.5">
                        <span className="text-slate-400 font-medium">Curve</span>
                        <span className="font-mono font-bold text-white tabular-nums">
                          {previewStatBars.curveLabel}
                        </span>
                      </div>
                      <div className="w-full h-1.5 bg-black/60 overflow-hidden">
                        <div
                          className="h-full bg-violet-400"
                          style={{ width: `${previewStatBars.curvePct}%` }}
                        />
                      </div>
                    </div>
                  </div>
                </>
              )}

              <div className="flex items-center gap-2.5">
                <div className="esports-frame-sm esports-frame-slab shrink-0">
                  <button
                    type="button"
                    onClick={() => setFilterMode('pool')}
                    className="btn-arena-utility esports-btn-sm min-h-[52px] px-5 text-xs text-[#F8FAFC] cursor-pointer whitespace-nowrap leading-none"
                  >
                    3-Ball Draft
                  </button>
                </div>
                <div
                  className={`esports-frame-sm flex-1 ${
                    activeTurnSide === 'p1' ? 'esports-frame-primary' : 'esports-frame-p2'
                  }`}
                >
                  <button
                    id="confirm-btn"
                    type="button"
                    onClick={handleConfirmCurrentAction}
                    className={`esports-btn-sm w-full min-h-[52px] px-7 text-sm uppercase tracking-wider flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap leading-none ${
                      activeTurnSide === 'p1'
                        ? 'btn-arena-primary'
                        : 'btn-arena-primary-p2'
                    }`}
                  >
                    <Play className="w-4 h-4 fill-current relative z-10 shrink-0" />
                    <span className="relative z-10">
                      {autoPickP2
                        ? 'LOCK IN'
                        : activeTurnSide === 'p1'
                        ? 'LOCK IN CPU 1'
                        : 'LOCK IN CPU 2'}
                    </span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Collapsed Match Options Modal (Closed by default) */}
      {!isOnlineMode && isMatchOptionsOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#07090E]/80 backdrop-blur-[4px] p-4"
          onClick={() => setIsMatchOptionsOpen(false)}
        >
          <div className="esports-shadow-wrap w-full max-w-lg">
            <div
              className="esports-cut esports-surface w-full max-h-[90dvh] overflow-y-auto p-5 sm:p-6 flex flex-col gap-4"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between border-b border-white/12 pb-3">
                <div className="flex items-center gap-2">
                  <Settings2 className="w-4 h-4 text-[#38BDF8]" />
                  <h3 className="font-esports text-sm font-bold text-[#F8FAFC]">
                    Match Options
                  </h3>
                </div>
                <div className="esports-frame-sm esports-frame-slab shrink-0">
                  <button
                    type="button"
                    onClick={() => setIsMatchOptionsOpen(false)}
                    aria-label="Close Match Options"
                    className="esports-btn-sm btn-arena-utility w-11 h-11 text-[#94A3B8] hover:text-[#F8FAFC] flex items-center justify-center cursor-pointer shrink-0"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {/* Filter Input */}
              <div className="grid grid-cols-1 gap-2.5">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-[#94A3B8] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Filter balls..."
                    className="esports-cut-sm w-full min-h-[44px] pl-8 pr-3 py-2 bg-[#07090E] border border-white/15 text-xs text-[#F8FAFC] placeholder:text-[#64748B] focus:outline-none focus:border-[#38BDF8]"
                  />
                </div>
            </div>

            {/* Quick Actions Row */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              <div className="esports-frame-sm esports-frame-slab">
                <button
                  type="button"
                  onClick={() => {
                    handleRandomPick();
                    setIsMatchOptionsOpen(false);
                  }}
                  className="btn-arena-utility esports-btn-sm min-h-[44px] px-4 py-2 text-xs font-semibold text-slate-200 flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap leading-none"
                >
                  <Dices className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                  <span>Random</span>
                </button>
              </div>
              {onLaunchMirrorMatch && (
                <div className="esports-frame-sm esports-frame-slab">
                  <button
                    type="button"
                    onClick={() => {
                      const targetBallId =
                        p1Drafting || inspectedBallId || balls[0]?.id || 'standard';
                      setIsMatchOptionsOpen(false);
                      onLaunchMirrorMatch(targetBallId);
                    }}
                    className="btn-arena-utility esports-btn-sm min-h-[44px] px-4 py-2 text-xs font-semibold text-slate-200 flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap leading-none"
                  >
                    <span>🪞 Mirror</span>
                  </button>
                </div>
              )}
              {onLaunchMysteryDuel && (
                <div className="esports-frame-sm esports-frame-slab">
                  <button
                    type="button"
                    onClick={() => {
                      const pool = balls.filter(
                        (b) => b.id !== 'capedbaldy' && unlockedBalls.includes(b.id)
                      );
                      const safePool = pool.length >= 2 ? pool : balls;
                      const pick1 =
                        safePool[Math.floor(Math.random() * safePool.length)]?.id || 'standard';
                      const remaining = safePool.filter((b) => b.id !== pick1);
                      const pick2 =
                        (remaining.length > 0 ? remaining : safePool)[
                          Math.floor(
                            Math.random() * (remaining.length > 0 ? remaining.length : safePool.length)
                          )
                        ]?.id || pick1;
                      const randomLayout = Math.floor(Math.random() * 5);
                      setIsMatchOptionsOpen(false);
                      onLaunchMysteryDuel(pick1, pick2, randomLayout);
                    }}
                    className="btn-arena-utility esports-btn-sm min-h-[44px] px-4 py-2 text-xs font-semibold text-slate-200 flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap leading-none"
                  >
                    <span>🎲 Mystery</span>
                  </button>
                </div>
              )}
              <div className="esports-frame-sm esports-frame-slab">
                <button
                  type="button"
                  onClick={() => {
                    setIsMatchOptionsOpen(false);
                    onOpenLibrary();
                  }}
                  className="btn-arena-utility esports-btn-sm min-h-[44px] px-4 py-2 text-xs font-semibold text-slate-200 flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap leading-none"
                >
                  <BookOpen className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                  <span>Library</span>
                </button>
              </div>
            </div>

            {/* Roster View & Starting HP */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="esports-frame-sm esports-frame-slab">
                <div className="esports-cut-sm w-full p-3.5 bg-[#0A0F1A] space-y-2">
                  <span className="text-[11px] font-esports font-bold uppercase tracking-wider text-slate-400 block">
                    Roster View
                  </span>
                  <div className="flex items-center gap-1.5">
                    {(['pool', 'all', 'unlocked'] as DraftPoolFilter[]).map((mode) => (
                      <div
                        key={mode}
                        className={`esports-frame-sm flex-1 ${
                          filterMode === mode ? 'esports-frame-primary' : 'esports-frame-slab'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => setFilterMode(mode)}
                          className={`esports-btn-sm min-h-[44px] py-2 px-3 text-xs font-bold capitalize transition cursor-pointer whitespace-nowrap leading-none ${
                            filterMode === mode
                              ? 'bg-[#38BDF8] text-[#07090E]'
                              : 'bg-[#0E131F] text-slate-300 hover:text-white'
                          }`}
                        >
                          {mode === 'pool' ? '3-Pick' : mode}
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              <div className="esports-frame-sm esports-frame-slab">
                <div className="esports-cut-sm w-full p-3.5 bg-[#0A0F1A] space-y-2">
                  <span className="text-[11px] font-esports font-bold uppercase tracking-wider text-slate-400 block">
                    Starting HP
                  </span>
                  <div className="flex items-center gap-1.5">
                    {[50, 100, 250].map((hp) => (
                      <div
                        key={hp}
                        className={`esports-frame-sm flex-1 ${
                          startingHealth === hp ? 'esports-frame-primary' : 'esports-frame-slab'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => onChangeStartingHealth(hp)}
                          className={`esports-btn-sm min-h-[44px] py-2 px-3 text-xs font-mono font-bold transition cursor-pointer whitespace-nowrap leading-none ${
                            startingHealth === hp
                              ? 'bg-[#38BDF8] text-[#07090E]'
                              : 'bg-[#0E131F] text-slate-300 hover:text-white'
                          }`}
                        >
                          {hp}
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>

            {/* Match Format Selector */}
            {onChangeLocalMatchFormat && !isGauntlet && (
              <div className="esports-frame-sm esports-frame-slab">
                <div className="esports-cut-sm w-full p-3.5 bg-[#0A0F1A] space-y-2">
                  <span className="text-[11px] font-esports font-bold uppercase tracking-wider text-slate-400 block">
                    Match Format
                  </span>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                    {LOCAL_MATCH_FORMAT_SPECS.map((fmt) => (
                      <div
                        key={fmt.id}
                        className={`esports-frame-sm ${
                          localMatchFormat === fmt.id ? 'esports-frame-primary' : 'esports-frame-slab'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => onChangeLocalMatchFormat(fmt.id)}
                          className={`esports-btn-sm min-h-[44px] py-2 px-3 text-xs font-bold transition cursor-pointer whitespace-nowrap leading-none ${
                            localMatchFormat === fmt.id
                              ? 'bg-[#38BDF8] text-[#07090E]'
                              : 'bg-[#0E131F] text-slate-300 hover:text-white'
                          }`}
                        >
                          {fmt.label}
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {/* Player Name */}
            <div className="grid grid-cols-1 gap-2.5">
              <div className="esports-frame-sm esports-frame-slab">
                <div className="esports-cut-sm w-full p-3.5 bg-[#0A0F1A] space-y-1.5">
                  <label className="text-[10px] font-esports font-bold uppercase tracking-wider text-sky-400 block">
                    Player Name
                  </label>
                  <input
                    type="text"
                    maxLength={12}
                    value={p1Name}
                    onChange={(e) => onChangeP1Name(sanitizeLocalPlayerNameInput(e.target.value))}
                    placeholder="Player 1"
                    className="esports-cut-sm w-full min-h-[44px] px-3.5 py-2 bg-[#07090E] border border-white/15 text-xs font-bold text-white focus:outline-none focus:border-[#38BDF8]"
                  />
                </div>
              </div>
            </div>

            {/* Arena Pool & Layout */}
            {onChangeArenaLayout && (
              <div className="esports-frame-sm esports-frame-slab">
                <div className="esports-cut-sm w-full p-3.5 bg-[#0A0F1A] space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-esports font-bold uppercase tracking-wider text-slate-400">
                      Arena Layout &amp; Override
                    </span>
                    {onToggleAutoRotateArena && (
                      <div
                        className={`esports-frame-sm shrink-0 ${
                          autoRotateArena ? 'esports-frame-emerald' : 'esports-frame-slab'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={onToggleAutoRotateArena}
                          className={`esports-btn-sm min-h-[40px] px-4 py-1.5 text-[11px] font-bold transition cursor-pointer whitespace-nowrap leading-none ${
                            autoRotateArena
                              ? 'bg-[#081F18] text-emerald-200'
                              : 'bg-[#0E131F] text-slate-400 hover:text-slate-200'
                          }`}
                        >
                          Auto-Rotate: {autoRotateArena ? 'ON' : 'OFF'}
                        </button>
                      </div>
                    )}
                  </div>
                  <div className="grid grid-cols-2 gap-1.5 max-h-32 overflow-y-auto pr-1">
                    {ARENAS.map((arena) => (
                      <div
                        key={arena.id}
                        className={`esports-frame-sm ${
                          selectedArenaChoice === arena.id ? 'esports-frame-primary' : 'esports-frame-slab'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => onChangeArena(arena.id)}
                          className={`esports-btn-sm min-h-[44px] px-3.5 py-2 text-[11px] font-bold text-left truncate transition cursor-pointer leading-none ${
                            selectedArenaChoice === arena.id
                              ? 'bg-[#38BDF8] text-[#07090E]'
                              : 'bg-[#0E131F] text-slate-300 hover:text-white'
                          }`}
                        >
                          {arena.name}
                        </button>
                      </div>
                    ))}
                  </div>
                  <ArenaLayoutSelector
                    selectedLayout={selectedArenaLayout}
                    onSelectLayout={onChangeArenaLayout}
                    surface={selectedArenaChoice}
                  />
                </div>
              </div>
            )}

            {/* Local Mutators */}
            {onToggleLocalMutator && (
              <div className="esports-frame-sm esports-frame-slab">
                <div className="esports-cut-sm w-full p-3.5 bg-[#0A0F1A] space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-esports font-bold uppercase tracking-wider text-slate-400">
                      Arena Mutators
                    </span>
                    {anyMutatorActive && onResetLocalMutators && (
                      <div className="esports-frame-sm esports-frame-crimson">
                        <button
                          type="button"
                          onClick={onResetLocalMutators}
                          className="btn-arena-danger esports-btn-sm min-h-[36px] px-3 py-1 text-[10px] font-bold cursor-pointer whitespace-nowrap leading-none"
                        >
                          Reset
                        </button>
                      </div>
                    )}
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    {LOCAL_MUTATOR_SPECS.map((spec) => {
                      const active = Boolean(localMutators[spec.id]);
                      return (
                        <div
                          key={spec.id}
                          className={`esports-frame-sm ${
                            active ? 'esports-frame-gold' : 'esports-frame-slab'
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => onToggleLocalMutator(spec.id)}
                            className={`esports-btn-sm min-h-[44px] px-3.5 py-2 text-left transition cursor-pointer flex items-center justify-between gap-2 ${
                              active
                                ? 'bg-[#251A09] text-amber-200'
                                : 'bg-[#0E131F] text-slate-300 hover:text-white'
                            }`}
                          >
                            <span className="text-xs font-bold truncate">
                              {spec.emoji} {spec.label}
                            </span>
                            <span
                              className={`esports-cut-sm px-2 py-0.5 text-[10px] font-mono font-bold shrink-0 ${
                                active
                                  ? 'bg-[#FBBF24] text-[#07090E]'
                                  : 'bg-[#07090E] text-slate-400'
                              }`}
                            >
                              {active ? 'ON' : 'OFF'}
                            </span>
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}

            {/* Footer inside Match Options */}
            <div className="flex items-center justify-between pt-2 border-t border-white/10 gap-2">
              <div className="flex items-center gap-2">
                {onOpenRosterGuide && (
                  <div className="esports-frame-sm esports-frame-slab">
                    <button
                      type="button"
                      onClick={() => {
                        setIsMatchOptionsOpen(false);
                        onOpenRosterGuide();
                      }}
                      className="btn-arena-utility esports-btn-sm min-h-[44px] px-5 py-2 text-xs font-semibold text-slate-300 hover:text-white cursor-pointer whitespace-nowrap leading-none"
                    >
                      Roster Guide
                    </button>
                  </div>
                )}
                <div className="esports-frame-sm esports-frame-slab">
                  <button
                    type="button"
                    onClick={async () => {
                      const shareUrl = buildShareableSetupUrl({
                        ballId: p1Drafting || inspectedBallId || 'standard',
                        arenaChoice: selectedArenaChoice === 'Ice' ? 'Ice' : 'Default',
                        arenaTheme,
                        arenaLayout: selectedArenaLayout,
                      });
                      if (!shareUrl) return;
                      try {
                        await navigator.clipboard.writeText(shareUrl);
                        setSetupCopied(true);
                        if (setupCopyTimerRef.current !== null) {
                          window.clearTimeout(setupCopyTimerRef.current);
                        }
                        setupCopyTimerRef.current = window.setTimeout(() => {
                          setSetupCopied(false);
                        }, 1800);
                      } catch {
                        // ignore clipboard failure
                      }
                    }}
                    className="btn-arena-utility esports-btn-sm min-h-[44px] px-5 py-2 text-xs font-semibold text-slate-300 hover:text-white inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap leading-none"
                  >
                    {setupCopied ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                        <span>Copied</span>
                      </>
                    ) : (
                      <>
                        <Link2 className="w-3.5 h-3.5 shrink-0" />
                        <span>Share Setup</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
              <div className="esports-frame-sm esports-frame-primary shrink-0">
                <button
                  type="button"
                  onClick={() => setIsMatchOptionsOpen(false)}
                  className="btn-arena-primary esports-btn-sm min-h-[48px] px-7 py-2 text-xs cursor-pointer whitespace-nowrap leading-none"
                >
                  Done
                </button>
              </div>
            </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default DraftScreen;
