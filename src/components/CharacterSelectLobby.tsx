import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Coins,
  Play,
  RotateCcw,
  Settings2,
  X,
} from 'lucide-react';
import {
  FEATURED_CHARACTER_CONFIGS,
  FEATURED_CHARACTER_LIST,
  type CharacterConfig,
  type FeaturedCharacterId,
} from '../lib/characterConfig';
import { getArchetypePhysicsProfile } from '../physics/physicsConfig';
import { getBallAutoStats, getBallPowerBadgeInfo } from '../physics/legacyBallSpecs';
import { ArchetypePreviewCanvas } from './ArchetypePreviewCanvas';
import type { RecentMatchHistoryState } from '../engine/matchHistory';

export type LobbyArenaChoice = string;

function isValidFeaturedCharacterId(id: string | null | undefined): id is FeaturedCharacterId {
  return Boolean(id && Object.prototype.hasOwnProperty.call(FEATURED_CHARACTER_CONFIGS, id));
}

function drawThreeFeatured(excludeSet?: Set<FeaturedCharacterId>): CharacterConfig[] {
  const pool = [...FEATURED_CHARACTER_LIST];
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  if (excludeSet && excludeSet.size > 0) {
    // Prefer bringing in any character that was previously benched
    pool.sort((a, b) => Number(excludeSet.has(a.id)) - Number(excludeSet.has(b.id)));
  }
  return pool.slice(0, 3);
}

interface CharacterSelectLobbyProps {
  selectedCharacterId: FeaturedCharacterId;
  lockedCharacterId: FeaturedCharacterId | null;
  onSelectCharacter: (charId: FeaturedCharacterId) => void;
  onLockCharacter: (charId: FeaturedCharacterId) => void;
  onUnlockCharacter: () => void;
  onFindOnlineMatch: (charId: FeaturedCharacterId, arenaOverrideId?: string) => void;
  onCancelMatchmaking: () => void;
  onBackToMenu: () => void;
  onOpenPrivateRoom?: () => void;
  isMatchmakingSearching: boolean;
  onlineStatus: string;
  username: string;
  onChangeUsername: (nextName: string) => void;
  selectedArenaChoice: LobbyArenaChoice;
  onChangeArena: (nextArena: LobbyArenaChoice) => void;
  startingHealth: number;
  onChangeStartingHealth: (nextHp: number) => void;
  coins?: number;
  rerollErrorFlash?: boolean;
  onRerollOnlineDraft?: () => boolean | Promise<boolean>;
  recentMatchHistory?: RecentMatchHistoryState;
  favoriteBallIds?: string[];
  onToggleFavorite?: (ballId: string) => void;
  archetypeWins?: Record<string, number>;
  matchedOpponentName?: string | null;
  onUiClick?: (variant: 'click' | 'confirm' | 'cancel') => void;
  onRouletteTick?: (progress01: number) => void;
  onRouletteLock?: () => void;
}

const HP_OPTIONS = [100, 150, 200];

export const CharacterSelectLobby: React.FC<CharacterSelectLobbyProps> = ({
  selectedCharacterId,
  lockedCharacterId,
  onSelectCharacter,
  onLockCharacter,
  onFindOnlineMatch,
  onBackToMenu,
  onOpenPrivateRoom,
  isMatchmakingSearching,
  username,
  onChangeUsername,
  startingHealth,
  onChangeStartingHealth,
  coins = 0,
  rerollErrorFlash = false,
  onRerollOnlineDraft,
  matchedOpponentName,
  onUiClick,
}) => {
  const [hoveredCharId, setHoveredCharId] = useState<FeaturedCharacterId | null>(null);
  const [isOptionsOpen, setIsOptionsOpen] = useState(false);
  const [shuffleGeneration, setShuffleGeneration] = useState(0);
  const [draftedThree, setDraftedThree] = useState<CharacterConfig[]>(() => drawThreeFeatured());

  const activeSelectedId: FeaturedCharacterId = useMemo(() => {
    const inPool = (id: string | null | undefined): id is FeaturedCharacterId =>
      Boolean(id && draftedThree.some((c) => c.id === id) && isValidFeaturedCharacterId(id));
    if (inPool(lockedCharacterId)) return lockedCharacterId;
    if (inPool(selectedCharacterId)) return selectedCharacterId;
    return draftedThree[0]?.id ?? 'cyberstriker';
  }, [lockedCharacterId, selectedCharacterId, draftedThree]);

  useEffect(() => {
    if (!draftedThree.some((c) => c.id === selectedCharacterId) && draftedThree[0]) {
      onSelectCharacter(draftedThree[0].id);
    }
  }, [draftedThree, selectedCharacterId, onSelectCharacter]);

  useEffect(() => {
    if (isMatchmakingSearching) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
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
      e.preventDefault();
      e.stopPropagation();
      if (isOptionsOpen) {
        onUiClick?.('cancel');
        setIsOptionsOpen(false);
        return;
      }
      onUiClick?.('cancel');
      onBackToMenu();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isMatchmakingSearching, isOptionsOpen, onBackToMenu, onUiClick]);

  const handleCardClick = (charId: FeaturedCharacterId) => {
    if (isMatchmakingSearching) return;
    onUiClick?.('click');
    onSelectCharacter(charId);
  };

  const [isRerolling, setIsRerolling] = useState(false);

  const handleRerollClick = useCallback(async () => {
    if (isMatchmakingSearching || isRerolling) return;
    if (coins < 25) {
      if (onRerollOnlineDraft) {
        await onRerollOnlineDraft();
      }
      return;
    }
    setIsRerolling(true);
    try {
      let ok = true;
      if (onRerollOnlineDraft) {
        ok = await onRerollOnlineDraft();
      }
      if (!ok) return;
      const prevSet = new Set(draftedThree.map((c) => c.id));
      const nextThree = drawThreeFeatured(prevSet);
      setDraftedThree(nextThree);
      setShuffleGeneration((g) => g + 1);
      if (nextThree[0]) {
        onSelectCharacter(nextThree[0].id);
      }
    } finally {
      setIsRerolling(false);
    }
  }, [
    isMatchmakingSearching,
    isRerolling,
    coins,
    onRerollOnlineDraft,
    draftedThree,
    onSelectCharacter,
  ]);

  const handleLockInClick = () => {
    if (isMatchmakingSearching) return;
    onUiClick?.('confirm');
    onLockCharacter(activeSelectedId);
    onFindOnlineMatch(activeSelectedId);
  };

  const canReroll = coins >= 25 && !isRerolling && !isMatchmakingSearching;

  return (
    <div
      aria-label="Ball Selection"
      className="w-full max-w-5xl mx-auto min-h-[100dvh] px-4 sm:px-8 py-5 sm:py-8 flex flex-col justify-between gap-6 select-none app-safe-area-root"
    >
      {/* Top Bar: Back + Play Online (left) & Currency Balance + Options (right) */}
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="esports-frame-sm esports-frame-slab shrink-0">
            <button
              type="button"
              onClick={() => {
                onUiClick?.('cancel');
                onBackToMenu();
              }}
              className="btn-arena-utility esports-btn-sm min-h-[44px] px-5 py-2 text-xs text-[#F8FAFC] flex items-center gap-1.5 cursor-pointer whitespace-nowrap leading-none"
            >
              <ArrowLeft className="w-4 h-4 text-[#38BDF8] shrink-0" />
              <span>Back</span>
            </button>
          </div>
          <div className="min-w-0">
            <h1 className="fighting-header font-esports text-2xl sm:text-3xl text-[#F8FAFC] truncate">
              {matchedOpponentName ? `vs ${matchedOpponentName}` : 'Play Online'}
            </h1>
            {matchedOpponentName && (
              <p className="text-[11px] font-semibold tracking-[0.14em] uppercase text-[#38BDF8] truncate">
                3-Ball Draft · Pick Your Ball
              </p>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          <div
            aria-label={`Balance: ${coins} coins`}
            className="esports-cut-sm esports-surface min-h-[44px] px-4 py-1.5 flex items-center gap-1.5 shrink-0 shadow-[inset_0_1px_0_rgba(251,191,36,0.3),inset_0_0_0_1px_rgba(251,191,36,0.35)]"
          >
            <Coins className="w-3.5 h-3.5 text-[#FBBF24] drop-shadow-[0_0_8px_rgba(251,191,36,0.65)] shrink-0" />
            <span className="font-mono text-xs font-bold text-[#FBBF24] tabular-nums">
              {coins.toLocaleString()}
            </span>
          </div>

          <div className="esports-frame-sm esports-frame-slab shrink-0">
            <button
              type="button"
              onClick={() => {
                onUiClick?.('click');
                setIsOptionsOpen(true);
              }}
              className="btn-arena-utility esports-btn-sm min-h-[44px] px-5 py-2 text-xs text-[#F8FAFC] flex items-center gap-1.5 cursor-pointer whitespace-nowrap leading-none"
            >
              <Settings2 className="w-4 h-4 text-[#38BDF8] shrink-0" />
              <span className="hidden sm:inline">Options</span>
            </button>
          </div>
        </div>
      </div>

      {/* Center Stage: 3 Floating Pro Fighter Draft Cards Side-by-Side */}
      <div className="my-auto py-2">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 sm:gap-6">
          {draftedThree.map((char, idx) => {
            const isSelected = activeSelectedId === char.id;
            const phys = getArchetypePhysicsProfile(char.id);
            const autoStats = getBallAutoStats(phys);
            const powerInfo = getBallPowerBadgeInfo(char.id, phys);
            const sigColor = char.visuals.primaryColor;

            return (
              <div
                key={`${char.id}_${shuffleGeneration}`}
                style={{
                  animationDelay: `${idx * 55}ms`,
                  filter: isSelected
                    ? `drop-shadow(0 16px 28px rgba(0, 0, 0, 0.84)) drop-shadow(0 0 22px ${sigColor}58)`
                    : undefined,
                }}
                className={`arena-draft-shuffle-in esports-shadow-wrap transition-transform duration-150 ${
                  isSelected ? '-translate-y-2' : 'hover:-translate-y-2'
                }`}
              >
                <button
                  type="button"
                  onClick={() => handleCardClick(char.id)}
                  onMouseEnter={() => setHoveredCharId(char.id)}
                  onMouseLeave={() => setHoveredCharId((prev) => (prev === char.id ? null : prev))}
                  style={{
                    boxShadow: isSelected
                      ? `inset 0 1px 0 rgba(255,255,255,0.28), inset 0 0 0 1.5px ${sigColor}`
                      : undefined,
                  }}
                  className={`esports-cut esports-surface w-full h-full p-4 sm:p-5 text-left flex flex-col gap-3.5 transition-colors duration-150 cursor-pointer active:scale-[0.985] ${
                    isSelected
                      ? '!bg-[#1D283D]'
                      : 'hover:!bg-[#161E2E]'
                  }`}
                >
                  <div className="flex sm:flex-col items-center sm:text-center gap-3.5 sm:gap-3">
                    <div className="relative flex items-center justify-center shrink-0">
                      <div
                        aria-hidden="true"
                        className="absolute -inset-3 rounded-full pointer-events-none transition-opacity duration-150"
                        style={{
                          opacity: isSelected ? 1 : 0.45,
                          background: `radial-gradient(circle, ${sigColor}52 0%, ${sigColor}18 52%, transparent 74%)`,
                        }}
                      />
                      <ArchetypePreviewCanvas
                        archetypeId={char.id}
                        primaryColor={char.visuals.primaryColor}
                        glowColor={char.visuals.glowColor}
                        emoji={char.emoji}
                        size={76}
                        isSelected={isSelected}
                        isHovered={hoveredCharId === char.id}
                        animate={isSelected}
                      />
                    </div>
                    <div className="min-w-0 flex-1 sm:w-full">
                      <span className="fighting-header font-esports text-xl text-[#F8FAFC] truncate block">
                        {char.name}
                      </span>
                      <span className="text-[11px] font-medium text-[#94A3B8] truncate block">
                        {phys.shortTag}
                      </span>
                    </div>
                  </div>

                  {/* 3 Segmented Tech Stat Bars */}
                  <div className="w-full space-y-2 pt-2.5 border-t border-white/12">
                    {(
                      [
                        ['Mass', autoStats.mass, `${char.physics.baseMass} kg`, '#F97316'],
                        ['Speed', autoStats.speed, `${char.stats.speed}`, '#38BDF8'],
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
                    {powerInfo.powerOneLiner}
                  </p>
                </button>
              </div>
            );
          })}
        </div>
      </div>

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
            onClick={handleRerollClick}
            disabled={!canReroll}
            title={!canReroll && coins < 25 ? 'Need 25 Coins to Reroll' : 'Reroll 3-Ball Draft (25 Coins)'}
            className={`esports-btn-sm w-full min-h-[52px] px-6 text-xs flex items-center justify-center gap-2 whitespace-nowrap leading-none ${
              rerollErrorFlash
                ? 'btn-arena-danger cursor-pointer'
                : canReroll
                ? 'btn-arena-gold cursor-pointer'
                : 'btn-arena-utility cursor-not-allowed'
            }`}
          >
            <RotateCcw
              className={`w-4 h-4 relative z-10 shrink-0 ${
                isRerolling ? 'animate-spin' : ''
              } ${canReroll && !rerollErrorFlash ? 'text-[#07090E]' : ''}`}
            />
            <span className="relative z-10 font-extrabold">
              {isRerolling
                ? 'REROLLING...'
                : coins < 25
                ? 'REROLL · NEED 25 COINS'
                : 'REROLL (25 COINS)'}
            </span>
          </button>
        </div>

        <div className="esports-frame-sm esports-frame-primary flex-1">
          <button
            type="button"
            disabled={isMatchmakingSearching}
            onClick={handleLockInClick}
            className="btn-arena-primary esports-btn-sm w-full min-h-[52px] px-7 text-sm flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap leading-none"
          >
            <Play className="w-4 h-4 fill-[#FFFFFF] relative z-10 shrink-0" />
            <span className="relative z-10">
              {isMatchmakingSearching ? 'CONNECTING...' : 'LOCK IN'}
            </span>
          </button>
        </div>
      </div>

      {/* Collapsed Match Options Modal (Closed by default) */}
      {isOptionsOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Match Options"
          onClick={() => setIsOptionsOpen(false)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#07090E]/80 backdrop-blur-[4px] p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="esports-shadow-wrap w-full max-w-sm"
          >
            <div className="esports-cut esports-surface w-full max-h-[90dvh] overflow-y-auto p-5 sm:p-6 space-y-4 text-xs">
              <div className="flex items-center justify-between border-b border-white/12 pb-3">
                <span className="font-esports font-bold text-[#F8FAFC] text-sm">
                  Match Options
                </span>
                <div className="esports-frame-sm esports-frame-slab shrink-0">
                  <button
                    type="button"
                    onClick={() => setIsOptionsOpen(false)}
                    aria-label="Close Match Options"
                    className="btn-arena-utility esports-btn-sm w-11 h-11 text-[#94A3B8] hover:text-[#F8FAFC] flex items-center justify-center cursor-pointer shrink-0"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="font-esports text-[11px] font-bold text-[#94A3B8] block">
                  Player Name
                </label>
                <input
                  type="text"
                  maxLength={12}
                  value={username}
                  onChange={(e) => onChangeUsername(e.target.value)}
                  placeholder="Fighter"
                  className="esports-cut-sm w-full min-h-[44px] px-3.5 py-2 bg-[#07090E] border border-white/15 text-[#F8FAFC] text-xs font-medium focus:outline-none focus:border-[#38BDF8]"
                />
              </div>

              <div className="space-y-1.5">
                <span className="font-esports text-[11px] font-bold text-[#94A3B8] block">
                  Starting HP
                </span>
                <div className="grid grid-cols-3 gap-2">
                  {HP_OPTIONS.map((hp) => (
                    <div
                      key={hp}
                      className={`esports-frame-sm ${
                        startingHealth === hp ? 'esports-frame-primary' : 'esports-frame-slab'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => onChangeStartingHealth(hp)}
                        className={`esports-btn-sm min-h-[44px] px-3 py-2 font-mono font-bold cursor-pointer whitespace-nowrap leading-none ${
                          startingHealth === hp
                            ? 'btn-arena-primary text-[#FFFFFF]'
                            : 'btn-arena-utility text-[#94A3B8] hover:text-[#F8FAFC]'
                        }`}
                      >
                        {hp} HP
                      </button>
                    </div>
                  ))}
                </div>
              </div>

              {onOpenPrivateRoom && (
                <div className="pt-2 border-t border-white/12">
                  <div className="esports-frame-sm esports-frame-slab w-full">
                    <button
                      type="button"
                      onClick={() => {
                        setIsOptionsOpen(false);
                        onOpenPrivateRoom();
                      }}
                      className="btn-arena-utility esports-btn-sm w-full min-h-[44px] px-5 py-2 text-xs text-[#38BDF8] hover:text-[#F8FAFC] cursor-pointer whitespace-nowrap leading-none"
                    >
                      Create or Join Private Room
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default CharacterSelectLobby;
