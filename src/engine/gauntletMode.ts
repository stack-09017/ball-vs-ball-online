import { BotDifficultyTier } from '../physics/ballPhysics';

export function getGauntletBotDifficulty(boutNumber: number): BotDifficultyTier {
  if (boutNumber <= 2) return 'casual';
  if (boutNumber <= 5) return 'tactical';
  return 'ace';
}

export function getGauntletTierLabel(tier: BotDifficultyTier): string {
  if (tier === 'casual') return 'Chill';
  if (tier === 'tactical') return 'Rival';
  return 'Apex';
}

export function pickNextGauntletOpponent(
  allBallIds: readonly string[],
  unlockedBallIds: readonly string[],
  playerBallId: string,
  recentOpponents: readonly string[]
): string {
  const unlockedSet = new Set(unlockedBallIds);
  const eligible = allBallIds.filter(
    (id) => (id !== 'capedbaldy' || unlockedSet.has(id)) && id !== playerBallId
  );
  const pool = eligible.length > 0 ? eligible : allBallIds.filter((id) => id !== 'capedbaldy');

  const recentWindow = recentOpponents.slice(-Math.min(pool.length - 1, 6));
  const recentSet = new Set(recentWindow);
  const fresh = pool.filter((id) => !recentSet.has(id));
  const candidates = fresh.length > 0 ? fresh : pool;

  const idx = Math.floor(Math.random() * candidates.length);
  return candidates[idx] ?? pool[0] ?? 'cyberstriker';
}
