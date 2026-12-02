// ============================================================================
// BALL VS BALL — FRONTEND SECURITY, HMAC SIGNING & AUTHORITATIVE SYNC CLIENT
// Zero external dependencies (browser Web Crypto API).
// Keeps per-session HMAC signing key strictly in memory (never localStorage).
// ============================================================================

const textEncoder = new TextEncoder();

let inMemorySyncSecret: string | null = null;

export const ROOM_CODE_PATTERN = /^[A-Z0-9]{4,8}$/;
export const MIN_PLAUSIBLE_MATCH_DURATION_SEC = 15.0;

export function setSessionSyncSecret(secret: string | null | undefined): void {
  if (typeof secret === 'string' && secret.trim().length >= 32) {
    inMemorySyncSecret = secret.trim();
  }
}

export function clearSessionSyncSecret(): void {
  inMemorySyncSecret = null;
}

export function hasSessionSyncSecret(): boolean {
  return Boolean(inMemorySyncSecret);
}

export function normalizeRoomCode(raw: string): string {
  return raw.trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);
}

export function isValidRoomCode(raw: string): boolean {
  return ROOM_CODE_PATTERN.test(raw.trim().toUpperCase());
}

function toHex(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i++) {
    out += bytes[i].toString(16).padStart(2, '0');
  }
  return out;
}

async function hmacSha256Hex(message: string, secret: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    'raw',
    textEncoder.encode(secret) as unknown as BufferSource,
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const sig = await crypto.subtle.sign(
    'HMAC',
    key,
    textEncoder.encode(message) as unknown as BufferSource
  );
  return toHex(new Uint8Array(sig));
}

export interface LocalSyncMatchRecord {
  matchId: string;
  didWin: boolean;
  hadKo: boolean;
  durationSec: number;
  hitsLanded: number;
  roundsWon: number;
  playedAt: number;
}

export interface LocalSyncBatchResponse {
  ok: boolean;
  coins: number;
  awarded: number;
  acceptedCount: number;
  rejectedCount: number;
  capped: boolean;
  hourlyRemaining: number;
}

function buildCanonicalLocalSyncMessage(
  userId: string,
  nonce: string,
  matches: LocalSyncMatchRecord[]
): string {
  const parts = matches.map(
    (m) =>
      `${m.matchId}|${m.didWin ? 1 : 0}|${m.hadKo ? 1 : 0}|${Math.round(m.durationSec * 10)}|${Math.max(0, Math.floor(m.hitsLanded))}|${Math.max(0, Math.floor(m.roundsWon))}|${Math.floor(m.playedAt)}`
  );
  return `local_sync_v1:${userId}:${nonce}:${parts.join(';')}`;
}

export async function signLocalSyncBatch(
  userId: string,
  nonce: string,
  matches: LocalSyncMatchRecord[]
): Promise<string | null> {
  if (!inMemorySyncSecret || !userId || !nonce || matches.length === 0) return null;
  if (typeof crypto === 'undefined' || !crypto.subtle) return null;
  const canonical = buildCanonicalLocalSyncMessage(userId, nonce, matches);
  return hmacSha256Hex(canonical, inMemorySyncSecret);
}

/**
 * Submit a signed local Bot match completion to the Cloudflare Worker for
 * authoritative reward calculation, anti-cheat duration check (>= 15s),
 * deduplication, and hourly earnings cap enforcement.
 */
export async function syncLocalBotMatchResult(
  workerHttpUrl: string,
  authToken: string,
  userId: string,
  match: LocalSyncMatchRecord
): Promise<LocalSyncBatchResponse | null> {
  if (!workerHttpUrl || !authToken || !userId || !inMemorySyncSecret) return null;
  if (authToken.startsWith('offline_guest_')) return null;

  const nonceBytes = new Uint8Array(12);
  crypto.getRandomValues(nonceBytes);
  const nonce = toHex(nonceBytes);
  const matches = [match];
  const checksum = await signLocalSyncBatch(userId, nonce, matches);
  if (!checksum) return null;

  try {
    const res = await fetch(`${workerHttpUrl}/api/economy/sync-local`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${authToken}`,
        'X-Sync-Signature': checksum,
      },
      body: JSON.stringify({
        nonce,
        matches,
        checksum,
      }),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as Partial<LocalSyncBatchResponse>;
    if (!data || data.ok !== true || typeof data.coins !== 'number') return null;
    return {
      ok: true,
      coins: Math.max(0, Math.floor(data.coins)),
      awarded: Math.max(0, Math.floor(Number(data.awarded) || 0)),
      acceptedCount: Math.max(0, Math.floor(Number(data.acceptedCount) || 0)),
      rejectedCount: Math.max(0, Math.floor(Number(data.rejectedCount) || 0)),
      capped: Boolean(data.capped),
      hourlyRemaining: Math.max(0, Math.floor(Number(data.hourlyRemaining) || 0)),
    };
  } catch {
    return null;
  }
}

export interface OnlineTelemetryInput {
  matchId: string;
  durationSec: number;
  roundsWon: number;
  hitsLanded: number;
  koCount: number;
}

export interface SignedOnlineTelemetry extends OnlineTelemetryInput {
  signature: string;
}

export async function signOnlineMatchTelemetry(
  userId: string,
  telemetry: OnlineTelemetryInput
): Promise<SignedOnlineTelemetry | null> {
  if (!inMemorySyncSecret || !userId || !telemetry.matchId) return null;
  if (typeof crypto === 'undefined' || !crypto.subtle) return null;
  const canonical = `match_tel_v1:${userId}:${telemetry.matchId}:${Math.round(telemetry.durationSec * 10)}:${Math.max(0, Math.floor(telemetry.roundsWon))}:${Math.max(0, Math.floor(telemetry.hitsLanded))}:${Math.max(0, Math.floor(telemetry.koCount))}`;
  const signature = await hmacSha256Hex(canonical, inMemorySyncSecret);
  return {
    ...telemetry,
    signature,
  };
}
