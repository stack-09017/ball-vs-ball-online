import React, { useState } from 'react';
import {
  Bot,
  Check,
  Crown,
  Dices,
  MapPin,
  Play,
  RotateCcw,
  Swords,
  Trophy,
  User,
  X,
} from 'lucide-react';
import {
  DEFAULT_LOCAL_PLAYER_NAMES,
  getTournamentMatchParticipants,
  getTournamentStageTitle,
  resolveLocalPlayerName,
  sanitizeLocalPlayerNameInput,
  type TournamentBracketState,
  type TournamentControllerType,
  type TournamentSlot,
} from '../engine/tournamentBracket';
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
import type { DraftBallMeta, DraftBallOption } from './DraftScreen';
import { useModalAccessibility } from '../engine/useModalAccessibility';

export interface TournamentBracketModalProps {
  open: boolean;
  bracket: TournamentBracketState;
  balls: DraftBallOption[];
  visualMeta: Record<string, DraftBallMeta>;
  unlockedBalls: string[];
  selectedArenaChoice: string;
  onChangeArena: (arena: string) => void;
  localMatchFormat: LocalMatchFormatId;
  onChangeLocalMatchFormat: (fmt: LocalMatchFormatId) => void;
  localMutators?: LocalMutatorState;
  onToggleLocalMutator?: (id: LocalMutatorId) => void;
  onResetLocalMutators?: () => void;
  onUpdateSlot: (
    slotIndex: 0 | 1 | 2 | 3,
    patch: Partial<Pick<TournamentSlot, 'name' | 'controller' | 'ballId'>>
  ) => void;
  onRandomizeBracket: () => void;
  onStartCurrentMatch: () => void;
  onResetTournament: () => void;
  onClose: () => void;
}

export const TournamentBracketModal: React.FC<TournamentBracketModalProps> = ({
  open,
  bracket,
  balls,
  visualMeta,
  unlockedBalls,
  selectedArenaChoice,
  onChangeArena,
  localMatchFormat,
  onChangeLocalMatchFormat,
  localMutators = DEFAULT_LOCAL_MUTATORS,
  onToggleLocalMutator,
  onResetLocalMutators,
  onUpdateSlot,
  onRandomizeBracket,
  onStartCurrentMatch,
  onResetTournament,
  onClose,
}) => {
  const [pickingSlotIndex, setPickingSlotIndex] = useState<0 | 1 | 2 | 3 | null>(null);
  const [mutatorsExpanded, setMutatorsExpanded] = useState<boolean>(() =>
    hasAnyActiveLocalMutator(localMutators)
  );
  const modalRef = useModalAccessibility(open, onClose);
  const anyMutatorActive = hasAnyActiveLocalMutator(localMutators);

  if (!open) return null;

  const isBallLocked = (ballId: string): boolean =>
    ballId === 'capedbaldy' && !unlockedBalls.includes('capedbaldy');

  const eligibleBalls = balls.filter((b) => !isBallLocked(b.id));

  const getBallDisplay = (ballId: string) => {
    const ball = balls.find((b) => b.id === ballId) || balls[0];
    const meta = visualMeta[ballId];
    return {
      id: ball?.id || ballId,
      name: ball?.name || 'Fighter',
      emoji: meta?.emoji || '⚔️',
      color: meta?.color || '#38bdf8',
      glowColor: meta?.glowColor || '#38bdf8',
    };
  };

  const activeMatchInfo = getTournamentMatchParticipants(bracket, bracket.currentMatchIndex);
  const stageMeta = getTournamentStageTitle(bracket.currentMatchIndex);
  const championSlot =
    bracket.championSlot !== null ? bracket.slots[bracket.championSlot] : null;
  const championBall = championSlot ? getBallDisplay(championSlot.ballId) : null;

  const renderSlotSetupCard = (slot: TournamentSlot, seedLabel: string, accentClass: string) => {
    const ballInfo = getBallDisplay(slot.ballId);
    const isPicking = pickingSlotIndex === slot.index;

    const handleRandomizeSlot = () => {
      if (eligibleBalls.length === 0) return;
      const picked = eligibleBalls[Math.floor(Math.random() * eligibleBalls.length)];
      onUpdateSlot(slot.index, { ballId: picked.id });
    };

    const toggleController = (nextCtrl: TournamentControllerType) => {
      onUpdateSlot(slot.index, {
        controller: nextCtrl,
      });
    };

    const defaultSlotName = DEFAULT_LOCAL_PLAYER_NAMES[slot.index] || `P${slot.index + 1}`;

    return (
      <div
        key={slot.index}
        className={`esports-cut-sm bg-[#0E131F] border p-3 flex flex-col gap-2.5 transition ${accentClass}`}
      >
        <div className="flex items-center justify-between gap-2">
          <span className="text-[10px] font-mono font-black uppercase tracking-widest text-slate-400">
            {seedLabel}
          </span>
          {/* 1-Click Human / CPU Toggle */}
          <div
            className="esports-frame-sm esports-frame-slab shrink-0"
            role="group"
            aria-label={`${seedLabel} Controller`}
          >
            <div className="esports-cut-sm inline-flex items-center bg-[#07090E] p-0.5">
              <button
                type="button"
                onClick={() => toggleController('human')}
                className={`esports-btn-sm min-h-[32px] px-2.5 py-1 text-[10px] font-bold flex items-center gap-1 transition cursor-pointer ${
                  slot.controller === 'human'
                    ? 'bg-gradient-to-r from-[#38BDF8] to-[#2563EB] text-[#FFFFFF]'
                    : 'text-[#94A3B8] hover:text-[#F8FAFC]'
                }`}
              >
                <User className="w-2.5 h-2.5 shrink-0" />
                <span>Human</span>
              </button>
              <button
                type="button"
                onClick={() => toggleController('cpu')}
                className={`esports-btn-sm min-h-[32px] px-2.5 py-1 text-[10px] font-bold flex items-center gap-1 transition cursor-pointer ${
                  slot.controller === 'cpu'
                    ? 'bg-gradient-to-r from-[#F97316] to-[#EA580C] text-[#FFFFFF]'
                    : 'text-[#94A3B8] hover:text-[#F8FAFC]'
                }`}
              >
                <Bot className="w-2.5 h-2.5 shrink-0" />
                <span>CPU</span>
              </button>
            </div>
          </div>
        </div>

        {/* Editable Slot Name (max 12 chars, plain-text sanitized, defaults to P1/P2/P3/P4) */}
        <div className="esports-cut-sm flex items-center gap-2 px-2.5 py-1.5 min-h-[40px] bg-[#07090E] border border-white/10">
          {slot.controller === 'cpu' ? (
            <Bot className="w-3.5 h-3.5 text-orange-400 shrink-0" />
          ) : (
            <User className="w-3.5 h-3.5 text-sky-400 shrink-0" />
          )}
          <input
            type="text"
            maxLength={12}
            value={slot.name}
            placeholder={defaultSlotName}
            onChange={(e) =>
              onUpdateSlot(slot.index, {
                name: sanitizeLocalPlayerNameInput(e.target.value),
              })
            }
            onBlur={(e) =>
              onUpdateSlot(slot.index, {
                name: resolveLocalPlayerName(e.target.value, slot.index),
              })
            }
            aria-label={`${seedLabel} Name`}
            className="w-full bg-transparent text-xs font-bold text-white focus:outline-none placeholder:text-slate-500"
          />
          <span className="text-[9px] font-mono text-slate-500 shrink-0">
            {defaultSlotName}
          </span>
        </div>

        {/* 1-Click Archetype Selector Row */}
        <div className="flex items-center gap-1.5">
          <div className="esports-frame-sm esports-frame-slab flex-1 min-w-0">
            <button
              type="button"
              onClick={() =>
                setPickingSlotIndex((prev) => (prev === slot.index ? null : slot.index))
              }
              className="btn-arena-utility esports-btn-sm w-full min-h-[44px] px-3 py-1.5 flex items-center justify-between gap-2 transition cursor-pointer min-w-0"
              title="Click to pick fighter archetype"
            >
              <div className="flex items-center gap-2 min-w-0">
                <span
                  className="w-6 h-6 rounded-full flex items-center justify-center text-xs shrink-0 border"
                  style={{
                    background: `radial-gradient(circle at 30% 30%, #ffffff55, ${ballInfo.color})`,
                    borderColor: ballInfo.glowColor,
                  }}
                >
                  {ballInfo.emoji}
                </span>
                <span className="text-xs font-extrabold text-white truncate">
                  {ballInfo.name}
                </span>
              </div>
              <span className="text-[10px] font-mono text-cyan-300 shrink-0">
                {isPicking ? 'Close' : 'Pick ▾'}
              </span>
            </button>
          </div>

          <div className="esports-frame-sm esports-frame-slab shrink-0">
            <button
              type="button"
              onClick={handleRandomizeSlot}
              title="Randomize this slot's fighter"
              className="btn-arena-utility esports-btn-sm w-11 h-11 min-h-[44px] flex items-center justify-center text-[#38BDF8] transition cursor-pointer shrink-0"
            >
              <Dices className="w-4 h-4 shrink-0" />
            </button>
          </div>
        </div>

        {/* Inline Quick-Pick Grid when open */}
        {isPicking && (
          <div className="esports-cut-sm grid grid-cols-3 sm:grid-cols-4 gap-1.5 max-h-36 overflow-y-auto p-1.5 bg-[#07090E] border border-cyan-400/35">
            {eligibleBalls.map((b) => {
              const bMeta = visualMeta[b.id];
              const selected = b.id === slot.ballId;
              return (
                <button
                  key={b.id}
                  type="button"
                  onClick={() => {
                    onUpdateSlot(slot.index, { ballId: b.id });
                    setPickingSlotIndex(null);
                  }}
                  className={`esports-btn-sm min-h-[36px] px-2 py-1 border text-left flex items-center gap-1 transition cursor-pointer min-w-0 ${
                    selected
                      ? 'bg-cyan-500/25 border-cyan-300 text-white'
                      : 'bg-slate-900/80 border-white/10 hover:border-slate-600 text-slate-300'
                  }`}
                >
                  <span className="text-xs shrink-0">{bMeta?.emoji || '⚔️'}</span>
                  <span className="text-[10px] font-bold truncate">{b.name}</span>
                </button>
              );
            })}
          </div>
        )}
      </div>
    );
  };

  const renderBracketMatchBox = (
    matchIdx: 0 | 1 | 2,
    label: string,
    slotA: TournamentSlot | null,
    slotB: TournamentSlot | null
  ) => {
    const res = bracket.matchResults[matchIdx];
    const isCurrent =
      bracket.phase !== 'champion' && bracket.currentMatchIndex === matchIdx;
    const ballA = slotA ? getBallDisplay(slotA.ballId) : null;
    const ballB = slotB ? getBallDisplay(slotB.ballId) : null;
    const aWon = res && slotA && res.winnerSlotIndex === slotA.index;
    const bWon = res && slotB && res.winnerSlotIndex === slotB.index;

    return (
      <div
        className={`rounded-xl border p-3 flex flex-col gap-2 transition ${
          isCurrent
            ? 'bg-sky-950/45 border-sky-400/75 shadow-[0_0_20px_rgba(56,189,248,0.2)]'
            : res
            ? 'bg-slate-900/75 border-emerald-500/35'
            : 'bg-slate-900/45 border-white/10'
        }`}
      >
        <div className="flex items-center justify-between gap-2">
          <span className="text-[10px] font-mono font-black uppercase tracking-widest text-slate-300">
            {label}
          </span>
          {isCurrent ? (
            <span className="px-1.5 py-0.5 rounded bg-sky-400/20 border border-sky-400/50 text-[9px] font-mono font-black uppercase text-sky-200">
              UP NEXT
            </span>
          ) : res ? (
            <span className="px-1.5 py-0.5 rounded bg-emerald-500/20 border border-emerald-400/45 text-[9px] font-mono font-black uppercase text-emerald-200">
              COMPLETE
            </span>
          ) : (
            <span className="text-[9px] font-mono text-slate-500 uppercase">PENDING</span>
          )}
        </div>

        {/* Participant A */}
        <div
          className={`flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg border ${
            aWon
              ? 'bg-emerald-950/60 border-emerald-400/60 text-white'
              : 'bg-slate-950/75 border-white/10 text-slate-300'
          }`}
        >
          {slotA && ballA ? (
            <div className="flex items-center gap-2 min-w-0">
              <span className="text-sm shrink-0">{ballA.emoji}</span>
              <div className="min-w-0">
                <div className="flex items-center gap-1">
                  <span className="text-xs font-extrabold truncate">
                    {resolveLocalPlayerName(slotA.name, slotA.index)}
                  </span>
                  <span className="text-[9px] font-mono uppercase px-1 rounded bg-white/10 text-slate-300">
                    {slotA.controller === 'cpu' ? 'CPU' : `P${slotA.index + 1}`}
                  </span>
                </div>
                <span className="block text-[10px] text-slate-400 truncate">{ballA.name}</span>
              </div>
            </div>
          ) : (
            <span className="text-xs italic text-slate-500">TBD (Winner SF-A)</span>
          )}
          <div className="flex items-center gap-1.5 shrink-0">
            {res && (
              <span className="font-mono font-black text-xs text-sky-300 tabular-nums">
                {res.p1Score}
              </span>
            )}
            {aWon && <Check className="w-3.5 h-3.5 text-emerald-400" />}
          </div>
        </div>

        {/* Participant B */}
        <div
          className={`flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg border ${
            bWon
              ? 'bg-emerald-950/60 border-emerald-400/60 text-white'
              : 'bg-slate-950/75 border-white/10 text-slate-300'
          }`}
        >
          {slotB && ballB ? (
            <div className="flex items-center gap-2 min-w-0">
              <span className="text-sm shrink-0">{ballB.emoji}</span>
              <div className="min-w-0">
                <div className="flex items-center gap-1">
                  <span className="text-xs font-extrabold truncate">
                    {resolveLocalPlayerName(slotB.name, slotB.index)}
                  </span>
                  <span className="text-[9px] font-mono uppercase px-1 rounded bg-white/10 text-slate-300">
                    {slotB.controller === 'cpu' ? 'CPU' : `P${slotB.index + 1}`}
                  </span>
                </div>
                <span className="block text-[10px] text-slate-400 truncate">{ballB.name}</span>
              </div>
            </div>
          ) : (
            <span className="text-xs italic text-slate-500">TBD (Winner SF-B)</span>
          )}
          <div className="flex items-center gap-1.5 shrink-0">
            {res && (
              <span className="font-mono font-black text-xs text-orange-300 tabular-nums">
                {res.p2Score}
              </span>
            )}
            {bWon && <Check className="w-3.5 h-3.5 text-emerald-400" />}
          </div>
        </div>
      </div>
    );
  };

  const sfWinnerA =
    bracket.semiAWinnerSlot !== null ? bracket.slots[bracket.semiAWinnerSlot] : null;
  const sfWinnerB =
    bracket.semiBWinnerSlot !== null ? bracket.slots[bracket.semiBWinnerSlot] : null;
  const lastAdvancingSlot =
    bracket.phase === 'between_matches'
      ? bracket.currentMatchIndex === 2
        ? sfWinnerB || sfWinnerA
        : sfWinnerA
      : null;
  const lastAdvancingBall = lastAdvancingSlot ? getBallDisplay(lastAdvancingSlot.ballId) : null;

  return (
    <div
      id="tournament-bracket-modal"
      role="dialog"
      aria-modal="true"
      aria-labelledby="tournament-bracket-title"
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 backdrop-blur-md p-3 sm:p-5 select-none overflow-y-auto"
    >
      <div
        ref={modalRef}
        tabIndex={-1}
        onClick={(e) => e.stopPropagation()}
        className="esports-shadow-wrap w-full max-w-4xl my-auto focus:outline-none"
      >
        <div className="esports-frame esports-frame-slab w-full">
          <div className="esports-cut esports-surface w-full max-h-[90dvh] overflow-y-auto p-5 sm:p-6 flex flex-col gap-4">
            {/* Header */}
            <div className="flex items-center justify-between gap-3 border-b border-white/10 pb-3">
              <div className="flex items-center gap-3 min-w-0">
                <div className="esports-frame-sm esports-frame-gold shrink-0">
                  <div className="esports-cut-sm w-10 h-10 bg-[#1B1408] flex items-center justify-center text-[#FBBF24] shrink-0">
                    <Trophy className="w-5 h-5 shrink-0" />
                  </div>
                </div>
                <div className="min-w-0">
                  <span className="text-[10px] font-mono font-black uppercase tracking-widest text-amber-300">
                    Couch Pass-and-Play · 3-Match Elimination
                  </span>
                  <h2
                    id="tournament-bracket-title"
                    className="fighting-header font-esports text-2xl sm:text-3xl text-white tracking-wide truncate"
                  >
                    {bracket.phase === 'champion'
                      ? '4P Tournament Champion Crowned!'
                      : bracket.phase === 'between_matches'
                      ? `Bracket Standings · Next: ${stageMeta.shortBadge}`
                      : '4-Player Mini-Tournament Bracket'}
                  </h2>
                </div>
              </div>

              <div className="esports-frame-sm esports-frame-slab shrink-0">
                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Close 4P Bracket"
                  className="btn-arena-utility esports-btn-sm w-11 h-11 min-h-[44px] text-[#94A3B8] hover:text-[#F8FAFC] flex items-center justify-center transition cursor-pointer shrink-0"
                >
                  <X className="w-4 h-4 shrink-0" />
                </button>
              </div>
            </div>

            {/* Between-Matches Advancement Card */}
            {bracket.phase === 'between_matches' && lastAdvancingSlot && lastAdvancingBall && (
              <div
                id="tournament-advancement-card"
                className="esports-cut-sm bg-emerald-950/45 border border-emerald-400/55 px-4 py-3 flex flex-wrap items-center justify-between gap-3"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className="text-xl shrink-0">{lastAdvancingBall.emoji}</span>
                  <div className="min-w-0">
                    <span className="text-[10px] font-mono font-black uppercase tracking-widest text-emerald-300 block">
                      Advanced to Grand Final
                    </span>
                    <span className="text-sm font-black text-white truncate block">
                      {resolveLocalPlayerName(lastAdvancingSlot.name, lastAdvancingSlot.index)} ·{' '}
                      {lastAdvancingBall.name}
                    </span>
                  </div>
                </div>
                <span className="esports-cut-sm px-2.5 py-1 bg-emerald-500/20 border border-emerald-400/50 font-mono text-[10px] font-black uppercase text-emerald-200">
                  Next Up: {stageMeta.shortBadge}
                </span>
              </div>
            )}

            {/* Champion Celebration Banner */}
            {bracket.phase === 'champion' && championSlot && championBall && (
              <div className="esports-cut bg-gradient-to-r from-amber-500/20 via-yellow-500/15 to-orange-500/20 border border-amber-300/60 p-4 sm:p-5 flex flex-col sm:flex-row items-center justify-between gap-4 shadow-[0_0_32px_rgba(251,191,36,0.22)]">
                <div className="flex items-center gap-3.5">
                  <div
                    className="esports-cut-sm w-14 h-14 flex items-center justify-center text-3xl border-2 shrink-0 shadow-lg"
                    style={{
                      background: `radial-gradient(circle at 30% 30%, #ffffff66, ${championBall.color})`,
                      borderColor: '#fde047',
                    }}
                  >
                    {championBall.emoji}
                  </div>
                  <div>
                    <div className="esports-cut-sm inline-flex items-center gap-1.5 px-2.5 py-0.5 bg-amber-400/25 border border-amber-300/60 text-[10px] font-mono font-black uppercase tracking-widest text-amber-200">
                      <Crown className="w-3 h-3 text-amber-300 shrink-0" />
                      <span>Tournament Champion</span>
                    </div>
                    <h3 className="fighting-header font-esports text-2xl sm:text-3xl text-white mt-0.5">
                      {resolveLocalPlayerName(championSlot.name, championSlot.index)} ·{' '}
                      {championBall.name}
                    </h3>
                    <p className="text-xs text-slate-300">
                      Conquered Semifinals and the Grand Final to claim the 4P Arena Crown!
                    </p>
                  </div>
                </div>

                <div className="esports-frame-sm esports-frame-gold shrink-0">
                  <button
                    type="button"
                    onClick={onResetTournament}
                    className="btn-arena-gold esports-btn-sm min-h-[48px] px-6 py-2.5 text-xs flex items-center gap-1.5 cursor-pointer whitespace-nowrap leading-none shrink-0"
                  >
                    <RotateCcw className="w-3.5 h-3.5 stroke-[2.5] text-[#07090E] shrink-0" />
                    <span className="text-[#07090E]">New 4P Bracket</span>
                  </button>
                </div>
              </div>
            )}

            {/* Visual 3-Match Bracket Tree */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              {renderBracketMatchBox(0, 'Match 1 · Semifinal A', bracket.slots[0], bracket.slots[1])}
              {renderBracketMatchBox(1, 'Match 2 · Semifinal B', bracket.slots[2], bracket.slots[3])}
              {renderBracketMatchBox(2, 'Match 3 · Grand Final', sfWinnerA, sfWinnerB)}
            </div>

            {/* Setup Controls */}
            {bracket.phase === 'setup' && (
              <>
                <div className="flex flex-wrap items-center justify-between gap-2.5 pt-1 border-t border-white/10">
                  <div className="flex flex-wrap items-center gap-2">
                    {/* Arena Stage Select */}
                    <div className="esports-frame-sm esports-frame-slab">
                      <div className="esports-cut-sm min-h-[44px] px-4 py-1.5 bg-[#0E131F] flex items-center gap-2">
                        <MapPin className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                        <select
                          value={selectedArenaChoice}
                          onChange={(e) => onChangeArena(e.target.value)}
                          aria-label="Tournament Arena Stage"
                          className="bg-transparent text-xs font-bold text-white focus:outline-none cursor-pointer"
                        >
                          <option value="Default" className="bg-slate-900 text-white">Default Arena</option>
                          <option value="Road" className="bg-slate-900 text-white">Road Arena</option>
                          <option value="Ice" className="bg-slate-900 text-white">Ice Arena</option>
                        </select>
                      </div>
                    </div>

                    {/* Bout Format (1-Bout / Bo3 / Bo5) */}
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="px-1 text-[10px] font-mono font-bold uppercase tracking-wider text-slate-400">
                        Format
                      </span>
                      {LOCAL_MATCH_FORMAT_SPECS.filter((f) => f.id !== 'endless').map((fmt) => {
                        const active = localMatchFormat === fmt.id;
                        return (
                          <div
                            key={fmt.id}
                            className={`esports-frame-sm ${
                              active ? 'esports-frame-primary' : 'esports-frame-slab'
                            }`}
                          >
                            <button
                              type="button"
                              onClick={() => onChangeLocalMatchFormat(fmt.id)}
                              className={`esports-btn-sm min-h-[44px] px-4 py-1.5 font-esports text-xs font-bold transition cursor-pointer whitespace-nowrap leading-none ${
                                active
                                  ? 'bg-gradient-to-r from-[#38BDF8] to-[#2563EB] text-[#FFFFFF]'
                                  : 'bg-[#0E131F] text-[#94A3B8] hover:text-[#F8FAFC]'
                              }`}
                            >
                              {fmt.label}
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  <div className="esports-frame-sm esports-frame-slab shrink-0">
                    <button
                      type="button"
                      onClick={onRandomizeBracket}
                      className="btn-arena-utility esports-btn-sm min-h-[44px] px-5 py-2 text-xs text-[#F8FAFC] flex items-center gap-1.5 cursor-pointer whitespace-nowrap leading-none"
                    >
                      <Dices className="w-3.5 h-3.5 text-[#38BDF8] shrink-0" />
                      <span>Shuffle All 4 Slots</span>
                    </button>
                  </div>
                </div>

                {/* Collapsible Local-Only Match Mutators Row inside 4P Bracket Setup */}
                {onToggleLocalMutator && (
                  <div className="esports-cut-sm bg-[#0E131F] border border-white/10 px-3.5 py-2.5 flex flex-col gap-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => setMutatorsExpanded((prev) => !prev)}
                        aria-expanded={mutatorsExpanded}
                        className="min-h-[38px] flex items-center gap-2 text-xs font-bold text-slate-200 hover:text-white cursor-pointer"
                      >
                        <span className="esports-cut-sm px-2.5 py-0.5 bg-violet-500/20 border border-violet-400/50 font-mono text-[10px] font-black uppercase tracking-wider text-violet-200">
                          Mutators
                        </span>
                        <span className="text-[11px] text-slate-300">
                          {anyMutatorActive
                            ? `${LOCAL_MUTATOR_SPECS.filter((s) => localMutators[s.id]).length} Active Custom Rules`
                            : 'Optional Couch Custom Rules (Standard)'}
                        </span>
                        <span className="font-mono text-[10px] text-sky-300">
                          {mutatorsExpanded ? '▾ Hide' : '▸ Configure'}
                        </span>
                      </button>

                      {anyMutatorActive && onResetLocalMutators && (
                        <div className="esports-frame-sm esports-frame-slab shrink-0">
                          <button
                            type="button"
                            onClick={onResetLocalMutators}
                            title="Reset all local match mutators back to standard physics"
                            className="btn-arena-utility esports-btn-sm min-h-[38px] px-4 py-1.5 text-[11px] text-[#F8FAFC] flex items-center gap-1.5 cursor-pointer transition whitespace-nowrap leading-none"
                          >
                            <RotateCcw className="w-3 h-3 text-[#38BDF8] shrink-0" />
                            <span>Reset to Standard</span>
                          </button>
                        </div>
                      )}
                    </div>

                    {mutatorsExpanded && (
                      <div
                        className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2 pt-1.5 border-t border-white/10"
                        role="group"
                        aria-label="4P Bracket Match Mutators"
                      >
                        {LOCAL_MUTATOR_SPECS.map((spec) => {
                          const isOn = Boolean(localMutators[spec.id]);
                          return (
                            <div
                              key={spec.id}
                              className={`esports-frame-sm ${
                                isOn ? 'esports-frame-primary' : 'esports-frame-slab'
                              }`}
                            >
                              <button
                                type="button"
                                onClick={() => onToggleLocalMutator(spec.id)}
                                aria-pressed={isOn}
                                title={spec.description}
                                className={`esports-btn-sm w-full min-h-[56px] px-3 py-2 text-left flex flex-col gap-0.5 transition cursor-pointer ${
                                  isOn
                                    ? 'bg-[#0F233A] text-[#F8FAFC]'
                                    : 'bg-[#07090E] hover:bg-[#141C2B] text-[#94A3B8]'
                                }`}
                              >
                                <div className="flex items-center justify-between gap-1.5">
                                  <span className="text-xs font-black flex items-center gap-1">
                                    <span>{spec.emoji}</span>
                                    <span>{spec.label}</span>
                                  </span>
                                  <span
                                    className={`esports-cut-sm px-2 py-0.5 font-mono text-[9px] font-black uppercase ${
                                      isOn
                                        ? 'bg-[#38BDF8]/25 text-[#38BDF8]'
                                        : 'bg-white/5 text-[#64748B]'
                                    }`}
                                  >
                                    {isOn ? 'ON' : 'OFF'}
                                  </span>
                                </div>
                                <span className="text-[10px] opacity-85 leading-snug">
                                  {spec.description}
                                </span>
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}

                {/* 4 Participant Slot Cards */}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                  {renderSlotSetupCard(bracket.slots[0], 'Seed #1 (SF-A)', 'border-sky-500/35')}
                  {renderSlotSetupCard(bracket.slots[1], 'Seed #2 (SF-A)', 'border-sky-500/35')}
                  {renderSlotSetupCard(bracket.slots[2], 'Seed #3 (SF-B)', 'border-orange-500/35')}
                  {renderSlotSetupCard(bracket.slots[3], 'Seed #4 (SF-B)', 'border-orange-500/35')}
                </div>
              </>
            )}

            {/* Active Matchup Launch Footer */}
            {bracket.phase !== 'champion' && (
              <div className="flex flex-col sm:flex-row items-center justify-between gap-3 pt-3 border-t border-white/10">
                <div className="flex items-center gap-2.5 text-xs text-slate-200">
                  <Swords className="w-4 h-4 text-amber-300 shrink-0" />
                  <span>
                    <strong className="text-amber-300">{stageMeta.shortBadge}:</strong>{' '}
                    <strong className="text-sky-300">
                      {resolveLocalPlayerName(activeMatchInfo.p1Slot.name, activeMatchInfo.p1Slot.index)}
                    </strong>{' '}
                    ({getBallDisplay(activeMatchInfo.p1Slot.ballId).name}) vs{' '}
                    <strong className="text-orange-300">
                      {resolveLocalPlayerName(activeMatchInfo.p2Slot.name, activeMatchInfo.p2Slot.index)}
                    </strong>{' '}
                    ({getBallDisplay(activeMatchInfo.p2Slot.ballId).name})
                  </span>
                </div>

                <div className="flex items-center gap-2.5 w-full sm:w-auto">
                  {bracket.phase === 'between_matches' && (
                    <div className="esports-frame-sm esports-frame-slab shrink-0">
                      <button
                        type="button"
                        onClick={onResetTournament}
                        className="btn-arena-utility esports-btn-sm min-h-[48px] px-5 py-2.5 text-xs text-[#F8FAFC] transition cursor-pointer whitespace-nowrap leading-none"
                      >
                        Reset Bracket
                      </button>
                    </div>
                  )}

                  <div className="esports-frame-sm esports-frame-primary flex-1 sm:flex-initial">
                    <button
                      id="start-tournament-match-btn"
                      type="button"
                      onClick={onStartCurrentMatch}
                      className="btn-arena-primary esports-btn-sm w-full min-h-[48px] px-7 py-3 text-xs sm:text-sm flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap leading-none"
                    >
                      <Play className="w-4 h-4 fill-white shrink-0 relative z-10" />
                      <span className="relative z-10">Launch {stageMeta.shortBadge}</span>
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

export default TournamentBracketModal;
