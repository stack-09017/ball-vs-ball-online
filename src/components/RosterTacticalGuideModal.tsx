import React, { useMemo, useState } from 'react';
import { BookOpen, Check, CheckCircle2, Compass, Search, Sparkles, X, Zap } from 'lucide-react';
import {
  getArchetypePhysicsProfile,
  PHYSICS_CONFIG,
  type ArchetypePhysicsProfile,
} from '../physics/physicsConfig';
import {
  FEATURED_ROSTER_IDS,
  getBallAutoStats,
  getBallPowerBadgeInfo,
  getLegacyBallSpec,
  type BallPlaystyleTag,
} from '../physics/legacyBallSpecs';
import {
  getRosterDiscoverySummary,
  hasClearedArchetype,
} from '../engine/archetypeProgression';
import {
  ARCHETYPE_ROLE_FILTER_PILLS,
  matchesArchetypeRoleFilter,
  useModalAccessibility,
  type ArchetypeRoleFilterId,
} from '../engine/useModalAccessibility';
import type { DraftBallMeta, DraftBallOption } from './DraftScreen';

export interface RosterTacticalGuideModalProps {
  open: boolean;
  balls: DraftBallOption[];
  visualMeta: Record<string, DraftBallMeta>;
  favoriteBallIds?: string[];
  archetypeWins?: Record<string, number>;
  onClose: () => void;
}

const PLAYSTYLE_BADGE_STYLE: Record<BallPlaystyleTag, string> = {
  CURVE: 'bg-violet-500/20 text-violet-200 border-violet-400/50',
  HEAVY: 'bg-orange-500/20 text-orange-200 border-orange-400/50',
  SPEED: 'bg-cyan-500/20 text-cyan-200 border-cyan-400/50',
  CONTROL: 'bg-emerald-500/20 text-emerald-200 border-emerald-400/50',
};

/**
 * Generates a crisp, archetype-specific 1-line tactical tip directly from the ball's
 * live PHYSICS_CONFIG profile and autonomous impact trigger.
 */
export function deriveTacticalTipForBall(
  ballId: string,
  profile: Readonly<ArchetypePhysicsProfile>
): string {
  if (ballId === 'cyberstriker') {
    return 'Use fast aim sweep and oblique wall angles to transfer high spin and trigger shockwave slices.';
  }
  if (ballId === 'moltenbrawler') {
    return 'Hold center ground and force head-on Deadlock Clashes where your +25% mass dominates knockback.';
  }
  if (ballId === 'voidphantom') {
    return 'Hold Shift on launch for deep Magnus arcs and time Phase Shift to slip past heavy corner traps.';
  }
  if (ballId === 'teslaspark') {
    return 'Chain multi-wall pinball banks to build Kinetic Heat rapidly before stunning with Chain Lightning.';
  }

  const legacy = getLegacyBallSpec(ballId);
  const effectKind = legacy?.impactAbility.effectKind;

  if (profile.massMult >= 1.15) {
    return 'Anchor the center ring and force head-on Deadlock Clashes to punish lighter fighters with raw mass.';
  }
  if (effectKind === 'siphon_drain') {
    return 'Trade grazing hits early and use low-drag curve shots to sustain HP through protracted rallies.';
  }
  if (effectKind === 'frost_chill') {
    return 'Tag the opponent first to apply cryo slow, then follow up with a high-velocity corner bank slam.';
  }
  if (effectKind === 'shock_stun') {
    return 'Use corner whips to charge peak velocity before landing a stun hit that disrupts opponent momentum.';
  }
  if (effectKind === 'phase_slip') {
    return 'Use phase-slip invulnerability right after impact to escape corner pin traps unscathed.';
  }
  if (effectKind === 'ricochet_boost' || profile.wallRestitutionBonus >= 0.045) {
    return 'Bank off 2+ walls or neutral bumpers before impact to stack the +15% Bank-Shot damage bonus.';
  }
  if (profile.magnusMult >= 1.28) {
    return 'Apply Shift-spin on launch to bend wide around central bumpers and strike from unexpected blind spots.';
  }
  if (profile.launchSpeedMult >= 1.09) {
    return 'Lock inside the gold Perfect Launch window to blitz across the arena before your foe can angle a bank.';
  }
  return 'Use corner whips to charge speed and chain a bank shot before forcing a high-heat clash.';
}

export const RosterTacticalGuideModal: React.FC<RosterTacticalGuideModalProps> = ({
  open,
  balls,
  visualMeta,
  favoriteBallIds = [],
  archetypeWins = {},
  onClose,
}) => {
  const [roleFilter, setRoleFilter] = useState<ArchetypeRoleFilterId>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const modalRef = useModalAccessibility(open, onClose);

  const featuredSet = useMemo(() => new Set<string>(FEATURED_ROSTER_IDS), []);
  const rosterDiscovery = useMemo(
    () =>
      getRosterDiscoverySummary(
        balls.map((b) => b.id),
        archetypeWins
      ),
    [balls, archetypeWins]
  );

  const enrichedRoster = useMemo(() => {
    return balls.map((ball) => {
      const profile = getArchetypePhysicsProfile(ball.id);
      const stats = getBallAutoStats(profile);
      const power = getBallPowerBadgeInfo(ball.id, profile);
      const meta = visualMeta[ball.id];
      const tacticalTip = deriveTacticalTipForBall(ball.id, profile);
      const effectiveBaseSpeed = (
        PHYSICS_CONFIG.NORMAL_BASE_SPEED * profile.launchSpeedMult
      ).toFixed(1);
      return {
        ball,
        profile,
        stats,
        power,
        meta,
        tacticalTip,
        effectiveBaseSpeed,
        isFeatured: featuredSet.has(ball.id),
        isCleared: hasClearedArchetype(ball.id, archetypeWins),
      };
    });
  }, [balls, visualMeta, featuredSet, archetypeWins]);

  const filteredRoster = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return enrichedRoster.filter((item) => {
      if (!matchesArchetypeRoleFilter(item.ball.id, roleFilter, favoriteBallIds)) {
        return false;
      }
      if (!q) return true;
      return (
        item.ball.name.toLowerCase().includes(q) ||
        item.power.powerName.toLowerCase().includes(q) ||
        item.power.playstyleTag.toLowerCase().includes(q) ||
        item.profile.shortTag.toLowerCase().includes(q) ||
        item.tacticalTip.toLowerCase().includes(q)
      );
    });
  }, [enrichedRoster, roleFilter, favoriteBallIds, searchQuery]);

  if (!open) return null;

  return (
    <div
      id="roster-tactical-guide-modal"
      role="dialog"
      aria-modal="true"
      aria-labelledby="roster-tactical-guide-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/82 backdrop-blur-md p-3 sm:p-5 select-none"
      onClick={onClose}
    >
      <div
        ref={modalRef}
        tabIndex={-1}
        className="esports-shadow-wrap w-full max-w-6xl focus:outline-none"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="esports-frame esports-frame-slab w-full">
          <div className="esports-cut esports-surface w-full max-h-[90dvh] p-5 sm:p-6 flex flex-col gap-4 overflow-hidden">
            {/* Header */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 pb-3 shrink-0">
              <div className="flex items-center gap-3 min-w-0">
                <div className="esports-frame-sm esports-frame-primary shrink-0">
                  <div className="esports-cut-sm w-10 h-10 bg-[#0E131F] flex items-center justify-center text-[#38BDF8] shrink-0">
                    <BookOpen className="w-5 h-5 shrink-0" />
                  </div>
                </div>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-[10px] font-mono font-black uppercase tracking-widest text-sky-300">
                      Live PHYSICS_CONFIG Reference · {balls.length} Archetypes
                    </span>
                    <span className="esports-cut-sm px-2.5 py-0.5 bg-emerald-500/15 border border-emerald-400/45 text-emerald-200 font-mono text-[10px] font-black uppercase tracking-wider flex items-center gap-1">
                      <CheckCircle2 className="w-3 h-3 text-emerald-400 shrink-0" />
                      <span>
                        Roster Cleared: {rosterDiscovery.clearedCount} / {rosterDiscovery.totalCount}
                      </span>
                    </span>
                  </div>
                  <h2
                    id="roster-tactical-guide-title"
                    className="fighting-header font-esports text-2xl sm:text-3xl text-white tracking-wide truncate"
                  >
                    Dynamic Roster Tactical Guide
                  </h2>
                </div>
              </div>

              <div className="esports-frame-sm esports-frame-slab shrink-0">
                <button
                  type="button"
                  data-nav-default="true"
                  onClick={onClose}
                  aria-label="Close Roster Tactical Guide"
                  className="btn-arena-utility esports-btn-sm w-11 h-11 min-h-[44px] text-[#94A3B8] hover:text-[#F8FAFC] flex items-center justify-center transition cursor-pointer shrink-0"
                >
                  <X className="w-4 h-4 shrink-0" />
                </button>
              </div>
            </div>

            {/* 1-Click Archetype Role Filter Pills & Search Input */}
            <div className="flex flex-wrap items-center justify-between gap-2.5 shrink-0">
              <div
                className="flex flex-wrap items-center gap-1.5"
                role="group"
                aria-label="Filter Roster by Archetype Role"
              >
                {ARCHETYPE_ROLE_FILTER_PILLS.map((pill) => {
                  const active = roleFilter === pill.id;
                  return (
                    <div
                      key={pill.id}
                      className={`esports-frame-sm ${
                        active ? 'esports-frame-primary' : 'esports-frame-slab'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => setRoleFilter(pill.id)}
                        title={pill.description}
                        aria-pressed={active}
                        className={`esports-btn-sm min-h-[44px] px-4 py-2 font-esports text-xs font-bold transition cursor-pointer whitespace-nowrap leading-none ${
                          active
                            ? 'bg-gradient-to-r from-[#38BDF8] to-[#2563EB] text-[#FFFFFF]'
                            : 'bg-[#0E131F] text-[#94A3B8] hover:text-[#F8FAFC]'
                        }`}
                      >
                        {pill.label}
                      </button>
                    </div>
                  );
                })}
              </div>

              <div className="esports-frame-sm esports-frame-slab w-full sm:w-64">
                <div className="esports-cut-sm relative w-full bg-[#07090E]">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search name, power, or tactic..."
                    aria-label="Search Roster Guide"
                    className="w-full min-h-[44px] pl-8 pr-3 py-2 bg-transparent text-xs text-white placeholder:text-slate-500 focus:outline-none"
                  />
                </div>
              </div>
            </div>

        {/* Scrollable Tactical Reference Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3 overflow-y-auto pr-1">
          {filteredRoster.length === 0 ? (
            <div className="col-span-full py-12 text-center text-xs text-slate-400 border border-white/10 rounded-xl bg-slate-900/50">
              No fighters match your filter.
            </div>
          ) : (
            filteredRoster.map(
              ({
                ball,
                profile,
                stats,
                power,
                meta,
                tacticalTip,
                effectiveBaseSpeed,
                isFeatured,
                isCleared,
              }) => (
                <div
                  key={ball.id}
                  className="rounded-xl bg-slate-900/80 border border-white/10 hover:border-sky-400/40 p-3.5 flex flex-col justify-between gap-2.5 transition"
                >
                  {/* Top Row: Orb Badge + Name + Playstyle Tag */}
                  <div className="flex items-start justify-between gap-2.5">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span
                        className="w-10 h-10 rounded-full flex items-center justify-center text-lg shrink-0 border-2 shadow-md"
                        style={{
                          background: `radial-gradient(circle at 30% 30%, #ffffff55, ${
                            meta?.color || power.accentColor
                          })`,
                          borderColor: meta?.glowColor || power.accentColor,
                        }}
                      >
                        {meta?.emoji || '⚔️'}
                      </span>
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <h3 className="text-sm font-black text-white truncate">
                            {ball.name}
                          </h3>
                          {isCleared && (
                            <span
                              title={`Cleared: First win earned with ${ball.name}`}
                              className="inline-flex items-center gap-0.5 px-1.5 py-0.2 rounded-full bg-emerald-500/20 border border-emerald-400/60 text-[8.5px] font-mono font-black uppercase text-emerald-200 shrink-0"
                            >
                              <Check className="w-2.5 h-2.5 text-emerald-300 stroke-[3]" />
                              <span>CLEARED</span>
                            </span>
                          )}
                          {isFeatured && (
                            <span className="px-1.5 py-0.2 rounded bg-amber-400/20 border border-amber-300/60 text-[8.5px] font-mono font-black uppercase text-amber-200 shrink-0">
                              NEW
                            </span>
                          )}
                        </div>
                        <p className="text-[10.5px] text-slate-400 truncate">
                          {profile.shortTag}
                        </p>
                      </div>
                    </div>

                    <span
                      className={`px-2 py-0.5 rounded text-[9px] font-mono font-black tracking-wider border shrink-0 ${
                        PLAYSTYLE_BADGE_STYLE[power.playstyleTag]
                      }`}
                    >
                      {power.playstyleTag}
                    </span>
                  </div>

                  {/* Live PHYSICS_CONFIG Telemetry Strip: Mass · Speed · Curve · Cooldown */}
                  <div className="grid grid-cols-4 gap-1.5 rounded-lg bg-slate-950/90 border border-white/10 p-2 text-center font-mono">
                    <div>
                      <span className="block text-[8.5px] uppercase text-slate-400">Mass</span>
                      <span className="text-[11px] font-black text-orange-300 tabular-nums">
                        {profile.massMult.toFixed(2)}×
                      </span>
                      <div className="mt-1 h-1 rounded-full bg-slate-800 overflow-hidden">
                        <div
                          className="h-full bg-orange-400"
                          style={{ width: `${stats.power}%` }}
                        />
                      </div>
                    </div>
                    <div>
                      <span className="block text-[8.5px] uppercase text-slate-400">Speed</span>
                      <span
                        className="text-[11px] font-black text-sky-300 tabular-nums"
                        title={`Base launch velocity: ${effectiveBaseSpeed} px/tick`}
                      >
                        {profile.launchSpeedMult.toFixed(2)}×
                      </span>
                      <div className="mt-1 h-1 rounded-full bg-slate-800 overflow-hidden">
                        <div
                          className="h-full bg-sky-400"
                          style={{ width: `${stats.speed}%` }}
                        />
                      </div>
                    </div>
                    <div>
                      <span className="block text-[8.5px] uppercase text-slate-400">Curve</span>
                      <span className="text-[11px] font-black text-violet-300 tabular-nums">
                        {profile.magnusMult.toFixed(2)}×
                      </span>
                      <div className="mt-1 h-1 rounded-full bg-slate-800 overflow-hidden">
                        <div
                          className="h-full bg-violet-400"
                          style={{ width: `${stats.curve}%` }}
                        />
                      </div>
                    </div>
                    <div>
                      <span className="block text-[8.5px] uppercase text-slate-400">Cooldown</span>
                      <span className="text-[11px] font-black text-emerald-300 tabular-nums">
                        {power.cooldownSec.toFixed(1)}s
                      </span>
                      <div className="mt-1 h-1 rounded-full bg-slate-800 overflow-hidden">
                        <div
                          className="h-full bg-emerald-400"
                          style={{ width: `${stats.control}%` }}
                        />
                      </div>
                    </div>
                  </div>

                  {/* Autonomous Impact Power Card */}
                  <div className="rounded-lg bg-slate-950/75 border border-white/10 px-2.5 py-1.5">
                    <div className="flex items-center justify-between gap-1 text-[10.5px]">
                      <span
                        className="font-black flex items-center gap-1 truncate"
                        style={{ color: power.accentColor }}
                      >
                        <Zap className="w-3 h-3 shrink-0" />
                        <span>{power.powerName}</span>
                      </span>
                      <span className="font-mono text-[9.5px] text-slate-400 tabular-nums shrink-0">
                        {power.cooldownSec.toFixed(1)}s CD
                      </span>
                    </div>
                    <p className="text-[10.5px] text-slate-200 leading-snug mt-0.5">
                      {power.powerOneLiner}
                    </p>
                  </div>

                  {/* Crisp 1-Line Tactical Tip */}
                  <div className="flex items-start gap-1.5 pt-1 border-t border-white/10 text-[10.5px] text-amber-200/95 leading-snug">
                    <Compass className="w-3.5 h-3.5 text-amber-300 shrink-0 mt-0.5" />
                    <span>{tacticalTip}</span>
                  </div>
                </div>
              )
            )
          )}
        </div>

        {/* Footer Summary */}
        <div className="flex items-center justify-between gap-3 pt-2 border-t border-white/10 text-[11px] text-slate-400 shrink-0">
          <span className="flex items-center gap-1.5">
            <Sparkles className="w-3.5 h-3.5 text-sky-400 shrink-0" />
            <span>
              All stats sync dynamically with <code className="text-sky-300">PHYSICS_CONFIG</code>{' '}
              (Base Speed {PHYSICS_CONFIG.NORMAL_BASE_SPEED} · Bank Bonus +
              {Math.round(PHYSICS_CONFIG.BANK_SHOT_BONUS * 100)}%).
            </span>
          </span>
          <span>Showing {filteredRoster.length} of {balls.length} fighters</span>
        </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default RosterTacticalGuideModal;
