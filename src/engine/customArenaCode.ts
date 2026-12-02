import {
  ArenaBounds,
  ArenaPinballBumper,
  ArenaSpeedPad,
  RoundObstacleLayout,
} from '../physics/ballPhysics';

const ARENA_CODE_PREFIX = 'bvba1:';

interface CompactArenaCodePayloadV1 {
  v: 1;
  n?: string;
  // [u, v, radiusNorm, restitution]
  b: Array<[number, number, number, number]>;
  // [u, v, widthNorm, heightNorm, dirX, dirY, boost]
  p: Array<[number, number, number, number, number, number, number]>;
  s1: [number, number];
  s2: [number, number];
}

const clampNum = (val: number, min: number, max: number): number =>
  Math.max(min, Math.min(max, val));

const round4 = (n: number): number => Math.round(n * 10000) / 10000;
const round2 = (n: number): number => Math.round(n * 100) / 100;

function toBase64Utf8(input: string): string {
  const bytes = new TextEncoder().encode(input);
  let bin = '';
  for (let i = 0; i < bytes.length; i++) {
    bin += String.fromCharCode(bytes[i]);
  }
  return btoa(bin);
}

function fromBase64Utf8(b64: string): string {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    bytes[i] = bin.charCodeAt(i);
  }
  return new TextDecoder().decode(bytes);
}

export function encodeCustomArenaCode(
  layout: RoundObstacleLayout,
  bounds: ArenaBounds
): string {
  const w = Math.max(1, bounds.innerRight - bounds.innerLeft);
  const h = Math.max(1, bounds.innerBottom - bounds.innerTop);
  const minDim = Math.max(1, Math.min(w, h));

  const payload: CompactArenaCodePayloadV1 = {
    v: 1,
    n: layout.presetName.slice(0, 28),
    b: layout.bumpers.slice(0, 12).map((b) => [
      round4(clampNum((b.x - bounds.innerLeft) / w, 0.06, 0.94)),
      round4(clampNum((b.y - bounds.innerTop) / h, 0.06, 0.94)),
      round4(clampNum(b.radius / minDim, 0.025, 0.14)),
      round2(clampNum(b.restitution, 1.0, 1.8)),
    ]),
    p: layout.speedPads.slice(0, 10).map((p) => {
      const mag = Math.hypot(p.dirX, p.dirY) || 1;
      return [
        round4(clampNum((p.x - bounds.innerLeft) / w, 0.06, 0.94)),
        round4(clampNum((p.y - bounds.innerTop) / h, 0.06, 0.94)),
        round4(clampNum(p.width / w, 0.04, 0.35)),
        round4(clampNum(p.height / h, 0.04, 0.35)),
        round2(p.dirX / mag),
        round2(p.dirY / mag),
        round2(clampNum(p.boostMultiplier, 1.1, 2.2)),
      ];
    }),
    s1: [
      round4(clampNum((layout.p1Spawn.x - bounds.innerLeft) / w, 0.08, 0.92)),
      round4(clampNum((layout.p1Spawn.y - bounds.innerTop) / h, 0.08, 0.92)),
    ],
    s2: [
      round4(clampNum((layout.p2Spawn.x - bounds.innerLeft) / w, 0.08, 0.92)),
      round4(clampNum((layout.p2Spawn.y - bounds.innerTop) / h, 0.08, 0.92)),
    ],
  };

  return `${ARENA_CODE_PREFIX}${toBase64Utf8(JSON.stringify(payload))}`;
}

export type DecodeArenaCodeResult =
  | { ok: true; layout: RoundObstacleLayout }
  | { ok: false; error: string };

export function decodeCustomArenaCode(
  rawInput: string,
  bounds: ArenaBounds
): DecodeArenaCodeResult {
  const trimmed = (rawInput || '').trim();
  if (!trimmed.startsWith(ARENA_CODE_PREFIX)) {
    return { ok: false, error: 'Arena code must start with "bvba1:".' };
  }

  const encoded = trimmed.slice(ARENA_CODE_PREFIX.length).trim();
  if (!encoded || encoded.length > 8192) {
    return { ok: false, error: 'Arena code length is invalid.' };
  }

  let parsed: CompactArenaCodePayloadV1;
  try {
    parsed = JSON.parse(fromBase64Utf8(encoded)) as CompactArenaCodePayloadV1;
  } catch {
    return { ok: false, error: 'Invalid or corrupted arena code.' };
  }

  if (
    !parsed ||
    typeof parsed !== 'object' ||
    parsed.v !== 1 ||
    !Array.isArray(parsed.b) ||
    !Array.isArray(parsed.p) ||
    !Array.isArray(parsed.s1) ||
    !Array.isArray(parsed.s2) ||
    parsed.s1.length !== 2 ||
    parsed.s2.length !== 2
  ) {
    return { ok: false, error: 'Unsupported arena code format.' };
  }

  const isFiniteTuple = (arr: unknown[], len: number): arr is number[] =>
    arr.length >= len &&
    arr.slice(0, len).every((n) => typeof n === 'number' && Number.isFinite(n));

  if (!isFiniteTuple(parsed.s1, 2) || !isFiniteTuple(parsed.s2, 2)) {
    return { ok: false, error: 'Invalid spawn coordinates in arena code.' };
  }

  const w = Math.max(1, bounds.innerRight - bounds.innerLeft);
  const h = Math.max(1, bounds.innerBottom - bounds.innerTop);
  const minDim = Math.max(1, Math.min(w, h));

  const bumpers: ArenaPinballBumper[] = [];
  for (let i = 0; i < Math.min(12, parsed.b.length); i++) {
    const entry = parsed.b[i];
    if (!Array.isArray(entry) || !isFiniteTuple(entry, 4)) {
      return { ok: false, error: `Invalid bumper entry #${i + 1}.` };
    }
    const u = clampNum(entry[0], 0.06, 0.94);
    const v = clampNum(entry[1], 0.06, 0.94);
    const radiusPx = clampNum(entry[2] * minDim, 18, 56);
    const restitution = clampNum(entry[3], 1.0, 1.8);
    bumpers.push({
      id: `custom_bumper_${i}`,
      x: bounds.innerLeft + u * w,
      y: bounds.innerTop + v * h,
      radius: radiusPx,
      restitution,
      minBounceSpeed: 15.2,
      flashTimer: 0.25,
      springTimer: 0,
      pulseScale: 1.0,
      lastHitNx: 1,
      lastHitNy: 0,
      color: '#facc15',
      retractState: 'active',
      retractTimer: 0,
      retractProgress: 0,
    });
  }

  const speedPads: ArenaSpeedPad[] = [];
  for (let i = 0; i < Math.min(10, parsed.p.length); i++) {
    const entry = parsed.p[i];
    if (!Array.isArray(entry) || !isFiniteTuple(entry, 7)) {
      return { ok: false, error: `Invalid speed pad entry #${i + 1}.` };
    }
    const u = clampNum(entry[0], 0.06, 0.94);
    const v = clampNum(entry[1], 0.06, 0.94);
    const padW = clampNum(entry[2] * w, 32, 240);
    const padH = clampNum(entry[3] * h, 32, 240);
    const rawDx = entry[4];
    const rawDy = entry[5];
    const mag = Math.hypot(rawDx, rawDy) || 1;
    const dirX = rawDx / mag;
    const dirY = rawDy / mag;
    const boostMultiplier = clampNum(entry[6], 1.1, 2.2);
    speedPads.push({
      id: `custom_pad_${i}`,
      x: bounds.innerLeft + u * w,
      y: bounds.innerTop + v * h,
      width: padW,
      height: padH,
      dirX,
      dirY,
      boostMultiplier,
      minExitSpeed: 22.5,
      flashTimer: 0.25,
      streakTimer: 0,
      cooldownLeftP1: 0,
      cooldownLeftP2: 0,
      color: '#22d3ee',
      retractState: 'active',
      retractTimer: 0,
      retractProgress: 0,
    });
  }

  const p1Spawn = {
    x: bounds.innerLeft + clampNum(parsed.s1[0], 0.08, 0.92) * w,
    y: bounds.innerTop + clampNum(parsed.s1[1], 0.08, 0.92) * h,
  };
  const p2Spawn = {
    x: bounds.innerLeft + clampNum(parsed.s2[0], 0.08, 0.92) * w,
    y: bounds.innerTop + clampNum(parsed.s2[1], 0.08, 0.92) * h,
  };

  const label =
    typeof parsed.n === 'string' && parsed.n.trim()
      ? parsed.n.trim().slice(0, 28)
      : 'CUSTOM CODE ARENA';

  return {
    ok: true,
    layout: {
      variant: 0,
      presetName: label,
      bumpers,
      bumper: bumpers[0] ?? null,
      speedPads,
      p1Spawn,
      p2Spawn,
    },
  };
}
