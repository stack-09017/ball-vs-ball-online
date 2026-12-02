import {
  ALL_ROSTER_IDS,
  LEGACY_BALL_SPECS,
  getBallPlaystyleTag,
  type BallPlaystyleTag,
  type LegacyImpactTimbreFamily,
} from '../physics/legacyBallSpecs';

export type BallVoiceEvent =
  | 'onSelect'
  | 'onSkill'
  | 'onBigHit'
  | 'onLowHp'
  | 'angryStance'
  | 'onWin'
  | 'onLose';

export type BallVoiceHint =
  | 'deep'
  | 'calm'
  | 'crisp'
  | 'energetic'
  | 'mystic'
  | 'sharp'
  | 'stoic';

export interface BallVoiceProfile {
  readonly id: string;
  readonly pitch: number;
  readonly rate: number;
  readonly voiceHint: BallVoiceHint;
  readonly lines: Readonly<Record<BallVoiceEvent, readonly string[]>>;
  readonly angryOverride?: Readonly<{
    pitch: number;
    rate: number;
    voiceHint?: BallVoiceHint;
  }>;
}

export interface ResolvedBallVoiceUtterance {
  readonly text: string;
  readonly pitch: number;
  readonly rate: number;
  readonly voiceHint: BallVoiceHint;
}

interface ArchetypeVoiceTemplate {
  readonly basePitch: number;
  readonly baseRate: number;
  readonly voiceHint: BallVoiceHint;
  readonly pools: Readonly<Record<BallVoiceEvent, readonly string[]>>;
}

function hashBallId(id: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < id.length; i++) {
    h ^= id.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h >>> 0;
}

function clampVoiceParam(value: number, min: number, max: number): number {
  return Math.round(Math.max(min, Math.min(max, value)) * 100) / 100;
}

function pickDeterministicSubset(
  pool: readonly string[],
  seed: number,
  count: number
): readonly string[] {
  if (pool.length <= count) return Object.freeze([...pool]);
  const chosen: string[] = [];
  const used = new Set<number>();
  let s = seed >>> 0;
  while (chosen.length < count && used.size < pool.length) {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    const idx = s % pool.length;
    if (!used.has(idx)) {
      used.add(idx);
      chosen.push(pool[idx]);
    }
  }
  return Object.freeze(chosen);
}

const ARCHETYPE_TEMPLATES: Readonly<Record<LegacyImpactTimbreFamily, ArchetypeVoiceTemplate>> = {
  electric: {
    basePitch: 1.18,
    baseRate: 1.18,
    voiceHint: 'energetic',
    pools: {
      onSelect: ['Live wire.', 'Charged up!', 'Ready to flash.', 'Full voltage!', 'Watch the spark.'],
      onSkill: ['Overdrive!', 'High voltage!', 'Lightning strike!', 'Surge out!', 'Spark burst!'],
      onBigHit: ['Zapped!', 'Shockwave!', 'Direct surge!', 'Fried!'],
      onLowHp: ['Shorting out!', 'Redline surge!', 'Still sparking!'],
      angryStance: ['Max voltage!', 'Full overload!'],
      onWin: ['Lights out!', 'Circuit closed.', 'Shocking finish!', 'Power wins.'],
      onLose: ['Power drained.', 'System blown.', 'Out of juice.', 'Blackout.'],
    },
  },
  obsidian: {
    basePitch: 0.74,
    baseRate: 0.90,
    voiceHint: 'deep',
    pools: {
      onSelect: ['Unmoved.', 'Stand aside.', 'Heavy weight.', 'Brace yourself.', 'Iron stance.'],
      onSkill: ['Shatter!', 'Crush them!', 'Ground break!', 'Impact wave!', 'Break through!'],
      onBigHit: ['Flattened.', 'Heavy hit!', 'Crushed!', 'Feel that weight.'],
      onLowHp: ['Still standing.', 'Not breaking yet.', 'Armor holds.'],
      angryStance: ['No mercy.', 'Full force.'],
      onWin: ['Unbreakable.', 'Dust settled.', 'Total crush.', 'Too heavy.'],
      onLose: ['Crumbled.', 'Heavy fall.', 'Next round.', 'Stone cracks.'],
    },
  },
  metallic: {
    basePitch: 1.04,
    baseRate: 1.12,
    voiceHint: 'crisp',
    pools: {
      onSelect: ['Online.', 'Lock acquired.', 'All systems go.', 'Vector ready.', 'Engaging.'],
      onSkill: ['Boost engaged.', 'Pulse fire!', 'Protocol live.', 'Strike locked.', 'Executing.'],
      onBigHit: ['Target struck.', 'Critical hit.', 'Armor cracked.', 'Confirmed hit.'],
      onLowHp: ['Hull warning.', 'Emergency power.', 'Rerouting core.'],
      angryStance: ['Limiter off.', 'Override active.'],
      onWin: ['Mission complete.', 'Target cleared.', 'Optimal result.', 'Match resolved.'],
      onLose: ['Systems offline.', 'Recalibrating.', 'Hull breached.', 'Run it back.'],
    },
  },
  flame: {
    basePitch: 0.86,
    baseRate: 1.02,
    voiceHint: 'energetic',
    pools: {
      onSelect: ['Fired up!', 'Light it up.', 'Feel the burn.', 'Blaze ready.', 'Turning up heat.'],
      onSkill: ['Inferno!', 'Burn bright!', 'Scorched!', 'Flare burst!', 'Ignite!'],
      onBigHit: ['Torched!', 'Blazing hit!', 'Seared!', 'Too hot!'],
      onLowHp: ['Still burning!', 'Embers roar!', 'Heat rising!'],
      angryStance: ['Supernova!', 'Full blaze!'],
      onWin: ['Ashes only.', 'Burned out.', 'Fire reigns.', 'Scorched earth.'],
      onLose: ['Flame extinguished.', 'Snuffed out.', 'Embers fade.', 'Relight next round.'],
    },
  },
  crystal: {
    basePitch: 1.14,
    baseRate: 0.98,
    voiceHint: 'crisp',
    pools: {
      onSelect: ['Cold precision.', 'Zero degrees.', 'Crystal clear.', 'Frost set.', 'Stay sharp.'],
      onSkill: ['Freeze!', 'Shatter frost!', 'Sub-zero!', 'Ice lance!', 'Chill wave.'],
      onBigHit: ['Frozen solid.', 'Clean fracture.', 'Ice cold.', 'Shattered!'],
      onLowHp: ['Cracks forming.', 'Hold the frost.', 'Cold focus.'],
      angryStance: ['Absolute zero.', 'Deep freeze.'],
      onWin: ['Frozen out.', 'Pure stillness.', 'Zero chance.', 'Crystallized.'],
      onLose: ['Shattered.', 'Thawed out.', 'Fractured clean.', 'Frost broken.'],
    },
  },
  void: {
    basePitch: 0.78,
    baseRate: 0.92,
    voiceHint: 'mystic',
    pools: {
      onSelect: ['Shadows rise.', 'Step into dark.', 'Eyes open.', 'From nowhere.', 'Fade in.'],
      onSkill: ['Vanish.', 'Void pull.', 'Eclipse!', 'Drift away.', 'Dark rift.'],
      onBigHit: ['Swallowed.', 'Void strike.', 'No escape.', 'Consumed.'],
      onLowHp: ['Still lurking.', 'Shadows hold.', 'Not fading.'],
      angryStance: ['Abyss opens.', 'Total eclipse.'],
      onWin: ['Nothing left.', 'Claimed by void.', 'Silence wins.', 'Gone dark.'],
      onLose: ['Fading back.', 'Returning to shadow.', 'Rift closed.', 'Next eclipse.'],
    },
  },
  arcane: {
    basePitch: 0.92,
    baseRate: 0.96,
    voiceHint: 'mystic',
    pools: {
      onSelect: ['Sigils aligned.', 'Fate sealed.', 'Read the runes.', 'Focus deep.', 'Spell ready.'],
      onSkill: ['Arcane surge!', 'Release!', 'Bind them!', 'Astral pulse!', 'Cast!'],
      onBigHit: ['Overwhelmed.', 'Pure power.', 'Rune break!', 'Struck true.'],
      onLowHp: ['Focus holds.', 'Final chant.', 'Reserve power.'],
      angryStance: ['Unsealed.', 'True power.'],
      onWin: ['As foretold.', 'Mastery proven.', 'Seal complete.', 'Fate decided.'],
      onLose: ['Spell broken.', 'Sigils faded.', 'Unforeseen.', 'Rewriting fate.'],
    },
  },
  blade: {
    basePitch: 0.96,
    baseRate: 1.08,
    voiceHint: 'sharp',
    pools: {
      onSelect: ['Edge drawn.', 'Steel ready.', 'One clean cut.', 'Sharp focus.', 'Step forward.'],
      onSkill: ['Slash!', 'Cut through!', 'Flash strike!', 'Cross cut!', 'Sever!'],
      onBigHit: ['Clean cut.', 'Sliced!', 'Steel lands.', 'Too slow.'],
      onLowHp: ['Grip tight.', 'Not dull yet.', 'One last cut.'],
      angryStance: ['Final edge.', 'No holding back.'],
      onWin: ['Sheathed.', 'Clean finish.', 'Outmatched.', 'Blade decides.'],
      onLose: ['Blade chipped.', 'Outplayed.', 'Well struck.', 'Sharpen again.'],
    },
  },
  kinetic: {
    basePitch: 1.02,
    baseRate: 1.08,
    voiceHint: 'stoic',
    pools: {
      onSelect: ['Let us go.', 'Ready to roll.', 'Show me speed.', 'Game on.', 'Locked in.'],
      onSkill: ['Full burst!', 'Momentum up!', 'Break past!', 'Strike now!', 'Push forward!'],
      onBigHit: ['Solid hit!', 'Direct strike!', 'Boom!', 'Clean blow!'],
      onLowHp: ['Second wind!', 'Still in it!', 'Not over!'],
      angryStance: ['All out!', 'Maximum drive!'],
      onWin: ['That is game.', 'Clean win.', 'Victory.', 'Well fought.'],
      onLose: ['Tough break.', 'Good match.', 'Rematch time.', 'Next one is mine.'],
    },
  },
  organic: {
    basePitch: 0.94,
    baseRate: 1.02,
    voiceHint: 'sharp',
    pools: {
      onSelect: ['Hunt begins.', 'Scent locked.', 'Fresh prey.', 'Wild instincts.', 'Ready to strike.'],
      onSkill: ['Venom surge!', 'Strike fast!', 'Lash out!', 'Bite down!', 'Spread!'],
      onBigHit: ['Stung!', 'Deep bite!', 'Caught clean!', 'Sapped!'],
      onLowHp: ['Cornered beast.', 'Fangs out!', 'Still kicking!'],
      angryStance: ['Primal fury!', 'Feral rush!'],
      onWin: ['Apex predator.', 'Hunt over.', 'Survival won.', 'Claimed.'],
      onLose: ['Outhunted.', 'Retreating.', 'Back to the wild.', 'Next hunt.'],
    },
  },
};

const BESPOKE_VOICE_PACKS: Readonly<Record<string, BallVoiceProfile>> = Object.freeze({
  capedbaldy: Object.freeze({
    id: 'capedbaldy',
    pitch: 0.85,
    rate: 0.95,
    voiceHint: 'calm',
    lines: Object.freeze({
      onSelect: Object.freeze(['Okay.', 'One hit?', 'Done already?']),
      onSkill: Object.freeze(['Okay.', 'One hit?', 'Done already?']),
      onBigHit: Object.freeze(['Okay.', 'One hit?', 'Done already?']),
      // Intentionally empty: Saitama skips generic low-HP lines because Angry Stance fires at < 20 HP.
      onLowHp: Object.freeze([]),
      angryStance: Object.freeze(['Serious mode.', 'Enough.']),
      onWin: Object.freeze(['Okay.', 'Done already?', 'One hit?']),
      onLose: Object.freeze(['Okay.', 'Huh. Missed the sale.']),
    }),
    angryOverride: Object.freeze({
      pitch: 0.65,
      rate: 0.88,
      voiceHint: 'deep',
    }),
  }),
  cyberstriker: Object.freeze({
    id: 'cyberstriker',
    pitch: 1.08,
    rate: 1.15,
    voiceHint: 'crisp',
    lines: Object.freeze({
      onSelect: Object.freeze(['Target locked.', 'Systems online.', 'Vector set.']),
      onSkill: Object.freeze(['Too slow.', 'Cyber slash!', 'Cutting through.']),
      onBigHit: Object.freeze(['Direct hit.', 'Armor breached.', 'Too slow.']),
      onLowHp: Object.freeze(['Hull critical.', 'Rerouting power.']),
      angryStance: Object.freeze(['Overdrive active.', 'Full throttle.']),
      onWin: Object.freeze(['System cleared.', 'Target neutralized.']),
      onLose: Object.freeze(['Signal lost.', 'Rebooting strike vector.']),
    }),
  }),
  moltenbrawler: Object.freeze({
    id: 'moltenbrawler',
    pitch: 0.72,
    rate: 0.90,
    voiceHint: 'deep',
    lines: Object.freeze({
      onSelect: Object.freeze(['Unstoppable.', 'Feel the heat.', 'Ready to crush.']),
      onSkill: Object.freeze(['Feel the heat.', 'Magma slam!', 'Burn through!']),
      onBigHit: Object.freeze(['Crushed.', 'Heavy impact!', 'Feel the heat.']),
      onLowHp: Object.freeze(['Not done yet.', 'Core overheating!']),
      angryStance: Object.freeze(['Full eruption!', 'Meltdown!']),
      onWin: Object.freeze(['Crushed.', 'Unstoppable.']),
      onLose: Object.freeze(['Cooled down.', 'Core shattered.']),
    }),
  }),
  voidphantom: Object.freeze({
    id: 'voidphantom',
    pitch: 0.80,
    rate: 0.94,
    voiceHint: 'mystic',
    lines: Object.freeze({
      onSelect: Object.freeze(['Nowhere to run.', 'From the shadows.', 'Watch closely.']),
      onSkill: Object.freeze(['Fade away.', 'Phase shift.', 'Untouchable.']),
      onBigHit: Object.freeze(['Into the void.', 'Fade away.', 'Consumed.']),
      onLowHp: Object.freeze(['Still fading.', 'Not yet gone.']),
      angryStance: Object.freeze(['Abyss unleashed.', 'Total eclipse.']),
      onWin: Object.freeze(['Into the void.', 'Nowhere to run.']),
      onLose: Object.freeze(['Back to the abyss.', 'Shadows scatter.']),
    }),
  }),
  teslaspark: Object.freeze({
    id: 'teslaspark',
    pitch: 1.24,
    rate: 1.22,
    voiceHint: 'energetic',
    lines: Object.freeze({
      onSelect: Object.freeze(['Blink and you miss it!', 'Overcharged!', 'Fully charged!']),
      onSkill: Object.freeze(['Overcharged!', 'High voltage!', 'Shocking!']),
      onBigHit: Object.freeze(['Shocking!', 'Full amp hit!', 'Overcharged!']),
      onLowHp: Object.freeze(['Short circuit!', 'Surge inbound!']),
      angryStance: Object.freeze(['Max voltage!', 'Total overload!']),
      onWin: Object.freeze(['Shocking!', 'Blink and you miss it!']),
      onLose: Object.freeze(['Circuit blown!', 'Recharging fast!']),
    }),
  }),
});

function derivePlaystyleNudge(tag: BallPlaystyleTag): { pitchDelta: number; rateDelta: number } {
  switch (tag) {
    case 'SPEED':
      return { pitchDelta: 0.04, rateDelta: 0.05 };
    case 'HEAVY':
      return { pitchDelta: -0.05, rateDelta: -0.04 };
    case 'CURVE':
      return { pitchDelta: 0.02, rateDelta: 0.02 };
    default:
      return { pitchDelta: 0, rateDelta: 0 };
  }
}

function buildDerivedVoiceProfile(id: string): BallVoiceProfile {
  const spec = LEGACY_BALL_SPECS[id];
  const family: LegacyImpactTimbreFamily = spec?.signature.impactTimbre.family ?? 'kinetic';
  const template = ARCHETYPE_TEMPLATES[family] ?? ARCHETYPE_TEMPLATES.kinetic;
  const playstyleNudge = spec ? derivePlaystyleNudge(getBallPlaystyleTag(spec.physics)) : { pitchDelta: 0, rateDelta: 0 };

  const hash = hashBallId(id);
  // Deterministic micro-variation: pitch ±0.06, rate ±0.04
  const pitchJitter = (((hash & 0xff) / 255) * 2 - 1) * 0.06;
  const rateJitter = ((((hash >>> 8) & 0xff) / 255) * 2 - 1) * 0.04;

  const pitch = clampVoiceParam(template.basePitch + playstyleNudge.pitchDelta + pitchJitter, 0.62, 1.38);
  const rate = clampVoiceParam(template.baseRate + playstyleNudge.rateDelta + rateJitter, 0.84, 1.32);

  const lines: Record<BallVoiceEvent, readonly string[]> = {
    onSelect: pickDeterministicSubset(template.pools.onSelect, hash ^ 0x11a3, 3),
    onSkill: pickDeterministicSubset(template.pools.onSkill, hash ^ 0x22b5, 3),
    onBigHit: pickDeterministicSubset(template.pools.onBigHit, hash ^ 0x33c7, 2),
    onLowHp: pickDeterministicSubset(template.pools.onLowHp, hash ^ 0x44d9, 2),
    angryStance: pickDeterministicSubset(template.pools.angryStance, hash ^ 0x66fd, 2),
    onWin: pickDeterministicSubset(template.pools.onWin, hash ^ 0x55eb, 2),
    onLose: pickDeterministicSubset(template.pools.onLose, hash ^ 0x770f, 2),
  };

  return Object.freeze({
    id,
    pitch,
    rate,
    voiceHint: template.voiceHint,
    lines: Object.freeze(lines),
  });
}

const BUILT_VOICE_PACKS: Record<string, Readonly<BallVoiceProfile>> = {};
for (const ballId of ALL_ROSTER_IDS) {
  BUILT_VOICE_PACKS[ballId] = BESPOKE_VOICE_PACKS[ballId] ?? buildDerivedVoiceProfile(ballId);
}

export const BALL_VOICE_PACKS: Readonly<Record<string, Readonly<BallVoiceProfile>>> = Object.freeze(
  BUILT_VOICE_PACKS
);

const DEFAULT_FALLBACK_PROFILE: Readonly<BallVoiceProfile> = buildDerivedVoiceProfile('default');

export function getBallVoiceProfile(ballId?: string | null): Readonly<BallVoiceProfile> {
  if (!ballId) return DEFAULT_FALLBACK_PROFILE;
  const direct = BALL_VOICE_PACKS[ballId];
  if (direct) return direct;
  const normalized = ballId.trim().toLowerCase();
  return BALL_VOICE_PACKS[normalized] ?? DEFAULT_FALLBACK_PROFILE;
}

export function pickBallVoiceLine(
  ballId: string | null | undefined,
  event: BallVoiceEvent,
  lastSpokenLine?: string | null
): string | null {
  const profile = getBallVoiceProfile(ballId);
  const candidates = profile.lines[event];
  if (!candidates || candidates.length === 0) return null;
  if (candidates.length === 1) return candidates[0];
  const filtered = lastSpokenLine
    ? candidates.filter((line) => line !== lastSpokenLine)
    : candidates;
  const pool = filtered.length > 0 ? filtered : candidates;
  return pool[Math.floor(Math.random() * pool.length)];
}

export function resolveBallVoiceUtterance(
  ballId: string | null | undefined,
  event: BallVoiceEvent,
  lastSpokenLine?: string | null
): ResolvedBallVoiceUtterance | null {
  const profile = getBallVoiceProfile(ballId);
  const text = pickBallVoiceLine(ballId, event, lastSpokenLine);
  if (!text) return null;
  if (event === 'angryStance' && profile.angryOverride) {
    return {
      text,
      pitch: profile.angryOverride.pitch,
      rate: profile.angryOverride.rate,
      voiceHint: profile.angryOverride.voiceHint ?? profile.voiceHint,
    };
  }
  return {
    text,
    pitch: profile.pitch,
    rate: profile.rate,
    voiceHint: profile.voiceHint,
  };
}
