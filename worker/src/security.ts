// ============================================================================
// BALL VS BALL — ENTERPRISE WORKER SECURITY, RATE LIMITING, CRYPTO & VALIDATION
// Zero external dependencies (pure Web Crypto API + Cloudflare Worker runtime).
// ============================================================================

export interface WorkerKVNamespace {
  get(key: string): Promise<string | null>;
  put(key: string, value: string, options?: { expirationTtl?: number }): Promise<void>;
}

export interface SecurityEnv {
  JWT_SECRET?: string;
  GUEST_HMAC_SECRET?: string;
  BALANCE_ENC_KEY?: string;
  LOCAL_SYNC_HMAC_SECRET?: string;
  ALLOWED_ORIGIN?: string;
  GOOGLE_CLIENT_ID?: string;
  RATE_LIMIT_KV?: WorkerKVNamespace;
}

const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder();

// Ephemeral per-isolate CSPRNG fallback key (used only in local dev if secrets are unset; never hardcoded)
let ephemeralIsolateSecretHex: string | null = null;

function getEphemeralIsolateSecret(): string {
  if (!ephemeralIsolateSecretHex) {
    const bytes = new Uint8Array(32);
    crypto.getRandomValues(bytes);
    ephemeralIsolateSecretHex = toHex(bytes);
  }
  return ephemeralIsolateSecretHex;
}

export function getJwtSecret(env: SecurityEnv): string {
  const configured = (env.JWT_SECRET || '').trim();
  return configured.length >= 16 ? configured : getEphemeralIsolateSecret();
}

export function getGuestHmacSecret(env: SecurityEnv): string {
  const configured = (env.GUEST_HMAC_SECRET || '').trim();
  return configured.length >= 16 ? configured : `guest:${getJwtSecret(env)}`;
}

export function getBalanceEncSecret(env: SecurityEnv): string {
  const configured = (env.BALANCE_ENC_KEY || '').trim();
  return configured.length >= 16 ? configured : `bal:${getJwtSecret(env)}`;
}

export function getLocalSyncSecret(env: SecurityEnv): string {
  const configured = (env.LOCAL_SYNC_HMAC_SECRET || '').trim();
  return configured.length >= 16 ? configured : `sync:${getJwtSecret(env)}`;
}

// ============================================================================
// 1. STRICT CORS ORIGIN LOCKDOWN & HTTP/WS SECURITY HEADERS
// ============================================================================
export const PRODUCTION_ALLOWED_ORIGINS: readonly string[] = [
  'https://stack-09017.github.io',
  'http://localhost:3000',
  'http://127.0.0.1:3000',
  'http://localhost:5173',
  'http://127.0.0.1:5173',
  'http://localhost:4173',
  'http://127.0.0.1:4173',
  'http://127.0.0.1:8787',
];

export const SECURITY_CSP_HEADER =
  "default-src 'self' https://*.github.io; connect-src 'self' wss://* https://* https://accounts.google.com; script-src 'self' 'unsafe-inline' https://accounts.google.com; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; img-src 'self' data: https:;";

export const BASE_SECURITY_HEADERS: Readonly<Record<string, string>> = {
  'Content-Security-Policy': SECURITY_CSP_HEADER,
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
};

export function getAllowedOriginsSet(env: SecurityEnv): Set<string> {
  const allowed = new Set<string>(PRODUCTION_ALLOWED_ORIGINS);
  const raw = (env.ALLOWED_ORIGIN || '').trim();
  if (raw && raw !== '*') {
    for (const entry of raw.split(',')) {
      const clean = entry.trim().replace(/\/+$/, '');
      if (!clean || clean === '*') continue;
      try {
        const parsed = new URL(clean);
        if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
          allowed.add(parsed.origin);
        }
      } catch {
        // Ignore malformed origin entry
      }
    }
  }
  return allowed;
}

export function isOriginAllowed(origin: string | null, env: SecurityEnv): boolean {
  if (!origin) return true; // Non-CORS / same-origin server calls without Origin header
  const cleanOrigin = origin.trim().replace(/\/+$/, '');
  if (!cleanOrigin || cleanOrigin === 'null') return false;
  const allowed = getAllowedOriginsSet(env);
  if (allowed.has(cleanOrigin)) return true;
  // Allow localhost on arbitrary dev ports (e.g. Vite/Wrangler dev servers)
  try {
    const parsed = new URL(cleanOrigin);
    if (
      parsed.protocol === 'http:' &&
      (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1')
    ) {
      return true;
    }
  } catch {
    return false;
  }
  return false;
}

export function buildCorsHeaders(request: Request, env: SecurityEnv): Record<string, string> {
  const origin = request.headers.get('Origin');
  const headers: Record<string, string> = {
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Sync-Signature, X-Requested-With',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin',
  };
  if (origin && isOriginAllowed(origin, env)) {
    headers['Access-Control-Allow-Origin'] = origin.trim().replace(/\/+$/, '');
  }
  return headers;
}

export function buildSecurityHeaders(
  request: Request,
  env: SecurityEnv,
  extra?: Record<string, string>
): Record<string, string> {
  return {
    ...BASE_SECURITY_HEADERS,
    ...buildCorsHeaders(request, env),
    ...(extra || {}),
  };
}

export function applySecurityHeadersToResponse(
  response: Response,
  request: Request,
  env: SecurityEnv
): Response {
  // WebSocket 101 responses have immutable headers in Workers; clone/rebuild cleanly for non-101
  if (response.status === 101) {
    return response;
  }
  const merged = new Headers(response.headers);
  const sec = buildSecurityHeaders(request, env);
  for (const [k, v] of Object.entries(sec)) {
    if (!merged.has(k)) {
      merged.set(k, v);
    }
  }
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers: merged,
  });
}

export function forbiddenOriginResponse(request: Request, env: SecurityEnv): Response {
  return new Response(JSON.stringify({ error: 'Forbidden: unauthorized origin.' }), {
    status: 403,
    headers: {
      'Content-Type': 'application/json',
      ...BASE_SECURITY_HEADERS,
      Vary: 'Origin',
    },
  });
}

// ============================================================================
// 2. TOKEN-BUCKET IP RATE LIMITER (IN-MEMORY + OPTIONAL KV BACKING)
//    - WebSocket upgrades: max 5 per minute per IP
//    - HTTP API / sync endpoints: max 30 per minute per IP
// ============================================================================
export type RateLimitKind = 'ws' | 'http';

export interface RateLimitConfig {
  capacity: number;
  windowMs: number;
}

export const RATE_LIMIT_RULES: Readonly<Record<RateLimitKind, RateLimitConfig>> = {
  ws: { capacity: 5, windowMs: 60_000 },
  http: { capacity: 30, windowMs: 60_000 },
};

interface TokenBucketState {
  tokens: number;
  lastRefillMs: number;
}

const inMemoryBuckets = new Map<string, TokenBucketState>();
const MAX_TRACKED_BUCKETS = 5_000;

export function clearRateLimitBucketsForTest(): void {
  inMemoryBuckets.clear();
}

export function extractClientIp(request: Request): string {
  const cfIp = (request.headers.get('CF-Connecting-IP') || '').trim();
  if (cfIp) return cfIp.slice(0, 64);
  const xff = (request.headers.get('X-Forwarded-For') || '').split(',')[0]?.trim();
  if (xff) return xff.slice(0, 64);
  return 'unknown-ip';
}

export async function checkIpRateLimit(
  ip: string,
  kind: RateLimitKind,
  kv?: WorkerKVNamespace,
  nowMs: number = Date.now()
): Promise<{ allowed: boolean; remaining: number; retryAfterSec: number }> {
  const rule = RATE_LIMIT_RULES[kind];
  const refillPerMs = rule.capacity / rule.windowMs;
  const bucketKey = `rl:${kind}:${ip}`;

  let state = inMemoryBuckets.get(bucketKey);

  // Hydrate from optional KV namespace when not yet cached in isolate memory
  if (!state && kv) {
    try {
      const raw = await kv.get(bucketKey);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<TokenBucketState>;
        if (
          typeof parsed.tokens === 'number' &&
          Number.isFinite(parsed.tokens) &&
          typeof parsed.lastRefillMs === 'number' &&
          Number.isFinite(parsed.lastRefillMs)
        ) {
          state = { tokens: parsed.tokens, lastRefillMs: parsed.lastRefillMs };
        }
      }
    } catch {
      // Fall back safely to isolate memory bucket
    }
  }

  if (!state) {
    state = { tokens: rule.capacity, lastRefillMs: nowMs };
  } else {
    const elapsed = Math.max(0, nowMs - state.lastRefillMs);
    state.tokens = Math.min(rule.capacity, state.tokens + elapsed * refillPerMs);
    state.lastRefillMs = nowMs;
  }

  // Bound isolate memory map size by pruning oldest stale entries
  if (inMemoryBuckets.size >= MAX_TRACKED_BUCKETS) {
    for (const [k, v] of inMemoryBuckets.entries()) {
      if (nowMs - v.lastRefillMs > rule.windowMs * 2) {
        inMemoryBuckets.delete(k);
      }
      if (inMemoryBuckets.size < MAX_TRACKED_BUCKETS * 0.8) break;
    }
  }

  if (state.tokens < 1) {
    inMemoryBuckets.set(bucketKey, state);
    const msUntilToken = Math.ceil((1 - state.tokens) / refillPerMs);
    const retryAfterSec = Math.max(1, Math.ceil(msUntilToken / 1000));
    return { allowed: false, remaining: 0, retryAfterSec };
  }

  state.tokens -= 1;
  inMemoryBuckets.set(bucketKey, state);

  if (kv) {
    try {
      await kv.put(bucketKey, JSON.stringify(state), {
        expirationTtl: Math.max(60, Math.ceil(rule.windowMs / 1000) * 2),
      });
    } catch {
      // Non-fatal KV write failure
    }
  }

  return {
    allowed: true,
    remaining: Math.floor(state.tokens),
    retryAfterSec: 0,
  };
}

export function rateLimitExceededResponse(
  request: Request,
  env: SecurityEnv,
  retryAfterSec: number
): Response {
  return new Response(
    JSON.stringify({
      error: 'Too Many Requests. Please slow down and try again shortly.',
      retryAfterSec,
    }),
    {
      status: 429,
      headers: buildSecurityHeaders(request, env, {
        'Content-Type': 'application/json',
        'Retry-After': String(Math.max(1, retryAfterSec)),
      }),
    }
  );
}

// ============================================================================
// 3. CRYPTOGRAPHY, MINIMAL PII HASHING, GUEST HMAC & AES-GCM BALANCE ENVELOPE
// ============================================================================
export function toHex(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i++) {
    out += bytes[i].toString(16).padStart(2, '0');
  }
  return out;
}

export function fromHex(hex: string): Uint8Array {
  const clean = hex.trim();
  if (clean.length % 2 !== 0 || !/^[0-9a-fA-F]*$/.test(clean)) {
    return new Uint8Array(0);
  }
  const len = clean.length / 2;
  const out = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    out[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

export function timingSafeEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length || a.length === 0) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a[i] ^ b[i];
  }
  return diff === 0;
}

export async function sha256Hex(input: string): Promise<string> {
  const digest = await crypto.subtle.digest(
    'SHA-256',
    textEncoder.encode(input) as unknown as BufferSource
  );
  return toHex(new Uint8Array(digest));
}

export async function hmacSha256Hex(message: string, secret: string): Promise<string> {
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

export async function verifyHmacSha256Hex(
  message: string,
  expectedHex: string,
  secret: string
): Promise<boolean> {
  if (!expectedHex || typeof expectedHex !== 'string') return false;
  const computedHex = await hmacSha256Hex(message, secret);
  return timingSafeEqual(fromHex(computedHex), fromHex(expectedHex));
}

/** Hash Google user subject (`sub`) with server pepper so raw Google sub PII is never stored in D1 */
export async function hashGoogleSub(rawSub: string, env: SecurityEnv): Promise<string> {
  return sha256Hex(`g_sub_v1:${getJwtSecret(env)}:${rawSub.trim()}`);
}

/** Strictly validate avatar URLs to prevent XSS/javascript:/data: injection */
export function sanitizeAvatarUrl(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 512) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:') return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

/** Sign a cryptographically random Guest UUID v4 using server HMAC-SHA256 */
export async function signGuestUuid(guestUuid: string, env: SecurityEnv): Promise<string> {
  return hmacSha256Hex(`guest_v1:${guestUuid}`, getGuestHmacSecret(env));
}

export async function verifyGuestUuid(
  guestUuid: string,
  signatureHex: string,
  env: SecurityEnv
): Promise<boolean> {
  if (!guestUuid || !signatureHex) return false;
  return verifyHmacSha256Hex(`guest_v1:${guestUuid}`, signatureHex, getGuestHmacSecret(env));
}

async function deriveAesKeyFromSecret(secret: string): Promise<CryptoKey> {
  const keyHash = await crypto.subtle.digest(
    'SHA-256',
    textEncoder.encode(`aes256_bal_v1:${secret}`) as unknown as BufferSource
  );
  return crypto.subtle.importKey('raw', keyHash, { name: 'AES-GCM' }, false, ['encrypt', 'decrypt']);
}

/** AES-256-GCM encrypted balance mirror bound to userId via AAD for tamper detection */
export async function encryptBalance(
  coins: number,
  userId: string,
  env: SecurityEnv
): Promise<string> {
  const safeCoins = Math.max(0, Math.floor(Number.isFinite(coins) ? coins : 0));
  const key = await deriveAesKeyFromSecret(getBalanceEncSecret(env));
  const iv = new Uint8Array(12);
  crypto.getRandomValues(iv);
  const plaintext = textEncoder.encode(JSON.stringify({ u: userId, c: safeCoins }));
  const aad = textEncoder.encode(`bvb_bal:${userId}`);
  const encrypted = await crypto.subtle.encrypt(
    {
      name: 'AES-GCM',
      iv: iv as unknown as BufferSource,
      additionalData: aad as unknown as BufferSource,
    },
    key,
    plaintext as unknown as BufferSource
  );
  return `v1:${toHex(iv)}:${toHex(new Uint8Array(encrypted))}`;
}

export async function decryptBalance(
  envelope: string | null | undefined,
  userId: string,
  env: SecurityEnv
): Promise<number | null> {
  if (!envelope || typeof envelope !== 'string') return null;
  const parts = envelope.split(':');
  if (parts.length !== 3 || parts[0] !== 'v1') return null;
  try {
    const iv = fromHex(parts[1]);
    const ciphertext = fromHex(parts[2]);
    if (iv.length !== 12 || ciphertext.length < 16) return null;
    const key = await deriveAesKeyFromSecret(getBalanceEncSecret(env));
    const aad = textEncoder.encode(`bvb_bal:${userId}`);
    const decrypted = await crypto.subtle.decrypt(
      {
        name: 'AES-GCM',
        iv: iv as unknown as BufferSource,
        additionalData: aad as unknown as BufferSource,
      },
      key,
      ciphertext as unknown as BufferSource
    );
    const parsed = JSON.parse(textDecoder.decode(new Uint8Array(decrypted))) as {
      u?: string;
      c?: number;
    };
    if (parsed.u !== userId || typeof parsed.c !== 'number' || !Number.isFinite(parsed.c) || parsed.c < 0) {
      return null;
    }
    return Math.floor(parsed.c);
  } catch {
    return null;
  }
}

/** Per-user HMAC signing key for verifying local Bot play sync batches & online match telemetry */
export async function deriveUserSyncSecret(userId: string, env: SecurityEnv): Promise<string> {
  return hmacSha256Hex(`user_sync_key_v1:${userId}`, getLocalSyncSecret(env));
}

export interface LocalSyncMatchItem {
  matchId: string;
  didWin: boolean;
  hadKo: boolean;
  durationSec: number;
  hitsLanded: number;
  roundsWon: number;
  playedAt: number;
}

export function buildCanonicalLocalSyncMessage(
  userId: string,
  nonce: string,
  matches: LocalSyncMatchItem[]
): string {
  const parts = matches.map(
    (m) =>
      `${m.matchId}|${m.didWin ? 1 : 0}|${m.hadKo ? 1 : 0}|${Math.round(m.durationSec * 10)}|${Math.max(0, Math.floor(m.hitsLanded))}|${Math.max(0, Math.floor(m.roundsWon))}|${Math.floor(m.playedAt)}`
  );
  return `local_sync_v1:${userId}:${nonce}:${parts.join(';')}`;
}

export async function verifyLocalSyncBatchChecksum(
  userId: string,
  nonce: string,
  matches: LocalSyncMatchItem[],
  checksumHex: string,
  env: SecurityEnv
): Promise<boolean> {
  if (!nonce || nonce.length > 64 || !checksumHex) return false;
  const userKey = await deriveUserSyncSecret(userId, env);
  const canonical = buildCanonicalLocalSyncMessage(userId, nonce, matches);
  return verifyHmacSha256Hex(canonical, checksumHex, userKey);
}

export interface SignedOnlineTelemetryPayload {
  matchId: string;
  durationSec: number;
  roundsWon: number;
  hitsLanded: number;
  koCount: number;
  signature: string;
}

export function buildCanonicalOnlineTelemetryMessage(
  userId: string,
  t: Omit<SignedOnlineTelemetryPayload, 'signature'>
): string {
  return `match_tel_v1:${userId}:${t.matchId}:${Math.round(t.durationSec * 10)}:${Math.max(0, Math.floor(t.roundsWon))}:${Math.max(0, Math.floor(t.hitsLanded))}:${Math.max(0, Math.floor(t.koCount))}`;
}

export async function verifyOnlineTelemetrySignature(
  userId: string,
  telemetry: SignedOnlineTelemetryPayload,
  env: SecurityEnv
): Promise<boolean> {
  if (!telemetry.matchId || !telemetry.signature) return false;
  const userKey = await deriveUserSyncSecret(userId, env);
  const canonical = buildCanonicalOnlineTelemetryMessage(userId, {
    matchId: telemetry.matchId,
    durationSec: telemetry.durationSec,
    roundsWon: telemetry.roundsWon,
    hitsLanded: telemetry.hitsLanded,
    koCount: telemetry.koCount,
  });
  return verifyHmacSha256Hex(canonical, telemetry.signature, userKey);
}

// ============================================================================
// 4. SERVER-AUTHORITATIVE ECONOMY CONSTANTS & REWARD CALCULATION
// ============================================================================
export const AUTHORITATIVE_WIN_COINS = 50;
export const AUTHORITATIVE_LOSS_COINS = 20;
export const AUTHORITATIVE_KO_BONUS = 15;
export const MIN_PLAUSIBLE_MATCH_DURATION_SEC = 15.0;
export const MAX_LOCAL_SYNC_COINS_PER_HOUR = 600;
export const MAX_LOCAL_SYNC_BATCH_SIZE = 10;

export function computeAuthoritativeMatchReward(
  didWin: boolean,
  hadKo: boolean,
  elapsedSec: number
): number {
  if (!Number.isFinite(elapsedSec) || elapsedSec < MIN_PLAUSIBLE_MATCH_DURATION_SEC) {
    return 0;
  }
  const base = didWin ? AUTHORITATIVE_WIN_COINS : AUTHORITATIVE_LOSS_COINS;
  const koBonus = didWin && hadKo ? AUTHORITATIVE_KO_BONUS : 0;
  return base + koBonus;
}

// ============================================================================
// 5. WEBSOCKET PROTOCOL HARDENING, ROOM SANITIZATION & 10-ARENA AUTHORITY
// ============================================================================
export const MAX_WS_FRAME_BYTES = 4096; // Strict 4KB cap
export const ROOM_CODE_REGEX = /^[A-Z0-9]{4,8}$/;
export const ROOM_INACTIVITY_TTL_MS = 5 * 60 * 1000; // 5 minutes

export const AUTHORITATIVE_ARENA_IDS = [
  'cyber_grid',
  'volcanic_core',
  'cryo_vault',
  'abyssal_tide',
  'neon_pinball',
  'gravity_well',
  'solar_foundry',
  'toxic_reactor',
  'zero_g_void',
  'hyper_arena',
] as const;

export type AuthoritativeArenaId = (typeof AUTHORITATIVE_ARENA_IDS)[number];

const AUTHORITATIVE_ARENA_SET = new Set<string>(AUTHORITATIVE_ARENA_IDS);

export function isAuthoritativeArenaId(raw: unknown): raw is AuthoritativeArenaId {
  return typeof raw === 'string' && AUTHORITATIVE_ARENA_SET.has(raw.trim());
}

/** Deterministically roll an authoritative arena ID from a 32-bit server match seed */
export function pickAuthoritativeArena(
  matchSeed: number,
  requestedCustomArena?: string | null
): AuthoritativeArenaId {
  const clean = typeof requestedCustomArena === 'string' ? requestedCustomArena.trim() : '';
  if (clean && AUTHORITATIVE_ARENA_SET.has(clean)) {
    return clean as AuthoritativeArenaId;
  }
  const idx = Math.abs(matchSeed >>> 0) % AUTHORITATIVE_ARENA_IDS.length;
  return AUTHORITATIVE_ARENA_IDS[idx];
}

/** Strictly sanitize and validate room codes against ^[A-Z0-9]{4,8}$ */
export function normalizeAndValidateRoomCode(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const normalized = raw.trim().toUpperCase();
  return ROOM_CODE_REGEX.test(normalized) ? normalized : null;
}

/** Generate a cryptographically random 6-character uppercase alphanumeric room code matching ^[A-Z0-9]{4,8}$ */
export function generateSecureRoomCode(): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = new Uint8Array(6);
  crypto.getRandomValues(bytes);
  let out = '';
  for (let i = 0; i < 6; i++) {
    out += alphabet[bytes[i] % alphabet.length];
  }
  return out;
}

/** Hash room codes with server secret before deriving Durable Object IDs to stop collision/enumeration attacks */
export async function deriveHashedRoomKey(roomCode: string, env: SecurityEnv): Promise<string> {
  const digest = await sha256Hex(`room_key_v1:${getJwtSecret(env)}:${roomCode}`);
  return `rm_${digest.slice(0, 32)}`;
}

// Forbidden client-side coin minting commands (always disconnect immediately)
const FORBIDDEN_MINT_COMMANDS = new Set([
  'addCoins',
  'add_coins',
  'setCoins',
  'set_coins',
  'mintCoins',
  'mint_coins',
  'grant_coins',
]);

export const WALLET_WS_ALLOWED_COMMANDS = new Set([
  'ping_check',
  'purchase_character',
  'reroll_draft',
  'report_match_result',
]);

export const MATCHMAKER_WS_ALLOWED_COMMANDS = new Set([
  'ping_check',
  'JOIN_QUEUE',
  'queue_join',
  'join_match',
  'CANCEL_QUEUE',
  'cancel_queue',
  'create_custom_lobby',
  'join_custom_lobby',
]);

export const GAMEROOM_WS_ALLOWED_COMMANDS = new Set([
  'ping_check',
  'purchase_character',
  'reroll_draft',
  'lock_draft',
  'launch_lock',
  'USE_ABILITY',
  'use_ability',
  'player_state',
  'round_lost',
  'submit_match_telemetry',
  'request_rematch',
  'chat_message',
  'tactical_ping',
  'player_emote',
]);

export interface ValidatedWsEnvelope {
  type: string;
  payload?: Record<string, unknown>;
  requestId?: string;
}

export type WsFrameValidationResult =
  | { ok: true; msg: ValidatedWsEnvelope }
  | { ok: false; closeCode: number; reason: string };

/**
 * Validate incoming WebSocket JSON frame:
 * - Enforces <= 4KB UTF-8 byte length (close 1009 if exceeded)
 * - Rejects malformed JSON / non-object frames (close 1008)
 * - Enforces strict per-socket command allowlist & blocks coin-minting commands (close 1008)
 * - Validates payload object & requestId types
 */
export function validateWsFrame(
  rawData: unknown,
  allowedCommands: ReadonlySet<string>
): WsFrameValidationResult {
  if (typeof rawData !== 'string') {
    return { ok: false, closeCode: 1008, reason: 'Binary or non-text WS frame rejected' };
  }
  const byteLength = textEncoder.encode(rawData).byteLength;
  if (byteLength === 0 || byteLength > MAX_WS_FRAME_BYTES) {
    return { ok: false, closeCode: 1009, reason: 'Message exceeds 4KB limit' };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawData);
  } catch {
    return { ok: false, closeCode: 1008, reason: 'Malformed JSON frame' };
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return { ok: false, closeCode: 1008, reason: 'Invalid envelope structure' };
  }

  const obj = parsed as Record<string, unknown>;
  if (typeof obj.type !== 'string' || obj.type.length === 0 || obj.type.length > 48) {
    return { ok: false, closeCode: 1008, reason: 'Missing or invalid command type' };
  }

  if (FORBIDDEN_MINT_COMMANDS.has(obj.type) || !allowedCommands.has(obj.type)) {
    return { ok: false, closeCode: 1008, reason: 'Invalid or unauthorized command' };
  }

  if (obj.requestId !== undefined && (typeof obj.requestId !== 'string' || obj.requestId.length > 80)) {
    return { ok: false, closeCode: 1008, reason: 'Invalid requestId' };
  }

  // `ping_check` may pass a numeric timestamp payload; all other commands expect undefined or plain object
  if (obj.type !== 'ping_check' && obj.payload !== undefined) {
    if (typeof obj.payload !== 'object' || obj.payload === null || Array.isArray(obj.payload)) {
      return { ok: false, closeCode: 1008, reason: 'Invalid payload type' };
    }
    // Reject any nested client-side coin minting attempt
    const payloadObj = obj.payload as Record<string, unknown>;
    if ('addCoins' in payloadObj || 'setCoins' in payloadObj || 'mintCoins' in payloadObj) {
      return { ok: false, closeCode: 1008, reason: 'Unauthorized currency payload' };
    }
  }

  return {
    ok: true,
    msg: {
      type: obj.type,
      payload:
        obj.payload && typeof obj.payload === 'object' && !Array.isArray(obj.payload)
          ? (obj.payload as Record<string, unknown>)
          : undefined,
      requestId: typeof obj.requestId === 'string' ? obj.requestId : undefined,
    },
  };
}
