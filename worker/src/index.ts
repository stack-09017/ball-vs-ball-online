// ============================================================================
// BALL VS BALL — CLOUDFLARE WORKER + DURABLE OBJECTS + D1 + WEB CRYPTO
// ============================================================================

import {
  AUTHORITATIVE_KO_BONUS,
  AUTHORITATIVE_LOSS_COINS,
  AUTHORITATIVE_WIN_COINS,
  BASE_SECURITY_HEADERS,
  GAMEROOM_WS_ALLOWED_COMMANDS,
  MATCHMAKER_WS_ALLOWED_COMMANDS,
  MAX_LOCAL_SYNC_BATCH_SIZE,
  MAX_LOCAL_SYNC_COINS_PER_HOUR,
  MIN_PLAUSIBLE_MATCH_DURATION_SEC,
  ROOM_INACTIVITY_TTL_MS,
  WALLET_WS_ALLOWED_COMMANDS,
  type LocalSyncMatchItem,
  type SignedOnlineTelemetryPayload,
  type WorkerKVNamespace,
  applySecurityHeadersToResponse,
  buildSecurityHeaders,
  checkIpRateLimit,
  computeAuthoritativeMatchReward,
  deriveHashedRoomKey,
  deriveUserSyncSecret,
  encryptBalance,
  extractClientIp,
  forbiddenOriginResponse,
  generateSecureRoomCode,
  getJwtSecret,
  hashGoogleSub,
  isAuthoritativeArenaId,
  isOriginAllowed,
  normalizeAndValidateRoomCode,
  pickAuthoritativeArena,
  rateLimitExceededResponse,
  sanitizeAvatarUrl,
  signGuestUuid,
  validateWsFrame,
  verifyGuestUuid,
  verifyLocalSyncBatchChecksum,
  verifyOnlineTelemetrySignature,
} from './security';

// Minimal Cloudflare Worker runtime structural interfaces for clean compilation
// both inside /worker (with @cloudflare/workers-types) and in root typecheck.
interface WorkerD1Result<T = Record<string, unknown>> {
  results: T[];
  success: boolean;
  meta: {
    changes?: number;
  };
}

interface WorkerD1PreparedStatement {
  bind(...values: unknown[]): WorkerD1PreparedStatement;
  first<T = Record<string, unknown>>(colName?: string): Promise<T | null>;
  all<T = Record<string, unknown>>(): Promise<WorkerD1Result<T>>;
  run(): Promise<WorkerD1Result>;
}

interface WorkerD1Database {
  prepare(query: string): WorkerD1PreparedStatement;
  batch<T = Record<string, unknown>>(statements: WorkerD1PreparedStatement[]): Promise<WorkerD1Result<T>[]>;
}

interface WorkerDurableObjectStub {
  fetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response>;
}

interface WorkerDurableObjectId {
  toString(): string;
}

interface WorkerDurableObjectNamespace {
  idFromName(name: string): WorkerDurableObjectId;
  get(id: WorkerDurableObjectId): WorkerDurableObjectStub;
}

interface WorkerDurableObjectStorage {
  get<T = unknown>(key: string): Promise<T | undefined>;
  put<T = unknown>(key: string, value: T): Promise<void>;
  delete(key: string): Promise<boolean>;
}

interface WorkerDurableObjectState {
  id: WorkerDurableObjectId;
  storage: WorkerDurableObjectStorage;
  blockConcurrencyWhile<T>(callback: () => Promise<T>): Promise<T>;
}

interface WorkerWebSocket extends WebSocket {
  accept(): void;
}

function createWebSocketPair(): { 0: WebSocket; 1: WorkerWebSocket } {
  const PairCtor = (globalThis as unknown as {
    WebSocketPair: new () => { 0: WebSocket; 1: WorkerWebSocket };
  }).WebSocketPair;
  return new PairCtor();
}

export interface Env {
  DB: WorkerD1Database;
  MATCHMAKER: WorkerDurableObjectNamespace;
  GAME_ROOM: WorkerDurableObjectNamespace;
  JWT_SECRET?: string;
  GUEST_HMAC_SECRET?: string;
  BALANCE_ENC_KEY?: string;
  LOCAL_SYNC_HMAC_SECRET?: string;
  ALLOWED_ORIGIN?: string;
  GOOGLE_CLIENT_ID?: string;
  RATE_LIMIT_KV?: WorkerKVNamespace;
}

interface UserRow {
  id: string;
  username: string;
  password_hash: string | null;
  google_sub?: string | null;
  avatar_url?: string | null;
  coins: number;
  encrypted_balance?: string | null;
  is_guest: number;
  guest_hmac?: string | null;
  unlocked_balls: string;
  selected_character_id?: string | null;
  wins?: number | null;
  losses?: number | null;
  elo_rating?: number | null;
  created_at?: string;
  updated_at?: string;
}

interface PublicUser {
  _id: string;
  username: string;
  avatarUrl?: string;
  coins: number;
  isGuest: boolean;
  unlockedBalls: string[];
  selectedCharacterId: string;
  wins: number;
  losses: number;
  eloRating: number;
}

interface EloSideOutcome {
  userId: string;
  oldElo: number;
  newElo: number;
  delta: number;
  wins: number;
  losses: number;
  coinsEarned: number;
  coinsTotal: number;
}

interface JwtClaims {
  _id: string;
  id: string;
  username: string;
  isGuest: boolean;
  guestHmac?: string;
  iat: number;
  exp: number;
}

interface WsEnvelope<T = unknown> {
  type: string;
  payload?: T;
  requestId?: string;
}

const PBKDF2_ITERATIONS = 100_000;
const JWT_TTL_SECONDS = 60 * 60 * 24 * 30; // 30 days
const CHARACTER_UNLOCK_COST = 100;
const SAITAMA_UNLOCK_COST = 9999;
const DRAFT_REROLL_COST = 25;
const WINNER_COIN_REWARD = AUTHORITATIVE_WIN_COINS; // 50
const LOSER_COIN_REWARD = AUTHORITATIVE_LOSS_COINS; // 20
const KO_BONUS_REWARD = AUTHORITATIVE_KO_BONUS; // 15
const DEFAULT_ELO_RATING = 1000;
const ELO_MIN_FLOOR = 100;
const ELO_K_FACTOR = 32;
const MATCH_ROUND_MAX_SECONDS = 60;
const MATCH_WIN_SCORE_LIMIT = 3;

function getAuthoritativeCharacterCost(characterId: string): number {
  return characterId.trim() === 'capedbaldy' ? SAITAMA_UNLOCK_COST : CHARACTER_UNLOCK_COST;
}

// Arena geometry matching the HTML5 1280x720 Canvas (620x620 inner square)
const CANVAS_W = 1280;
const CANVAS_H = 720;
const ARENA_SIZE = 620;
const WALL_THICKNESS = 20;
const ARENA_INNER_LEFT = (CANVAS_W - ARENA_SIZE) / 2 + WALL_THICKNESS;
const ARENA_INNER_RIGHT = (CANVAS_W + ARENA_SIZE) / 2 - WALL_THICKNESS;
const ARENA_INNER_TOP = (CANVAS_H - ARENA_SIZE) / 2 + WALL_THICKNESS;
const ARENA_INNER_BOTTOM = (CANVAS_H + ARENA_SIZE) / 2 - WALL_THICKNESS;
const BALL_RADIUS = 38.4 * 1.3; // 49.92px
const BALL_MASS = 32;
const LAUNCH_SPEED = 17.8;
const BASE_FRICTION = 0.9964;
const ICE_FRICTION = 0.9993;
const ROAD_FRICTION = 0.9942;
const BASE_WALL_RESTITUTION = 0.92;
const ICE_WALL_RESTITUTION = 0.96;
const PHASE3_WALL_RESTITUTION = 1.12;
const WALL_TANGENTIAL_FRICTION = 0.985;
const ICE_WALL_TANGENTIAL_FRICTION = 0.9995;
const NORMAL_BASE_SPEED = 17.8;
const NORMAL_MIN_SPEED = 5.8;
const TICK_HZ = 30;
const TICK_MS = Math.round(1000 / TICK_HZ);

// ============================================================================
// CORS & HTTP RESPONSE HELPERS (HARDENED WITH SECURITY HEADERS)
// ============================================================================
function jsonResponse(
  request: Request,
  env: Env,
  data: unknown,
  status = 200
): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: buildSecurityHeaders(request, env, {
      'Content-Type': 'application/json',
    }),
  });
}

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

function sendWs(ws: WebSocket | null | undefined, type: string, payload?: unknown, requestId?: string): void {
  if (!ws || ws.readyState !== 1) return;
  try {
    const msg: WsEnvelope = requestId ? { type, payload, requestId } : { type, payload };
    ws.send(JSON.stringify(msg));
  } catch {
    // Socket closed mid-send
  }
}

// ============================================================================
// NATIVE WEB CRYPTO API: PBKDF2 PASSWORD HASHING & HMAC-SHA256 JWT
// ============================================================================
const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder();

function toHex(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i++) {
    out += bytes[i].toString(16).padStart(2, '0');
  }
  return out;
}

function fromHex(hex: string): Uint8Array {
  const len = Math.floor(hex.length / 2);
  const out = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

function base64UrlEncode(input: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < input.length; i++) {
    binary += String.fromCharCode(input[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function base64UrlDecode(str: string): Uint8Array {
  const padded = str.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((str.length + 3) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function timingSafeEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a[i] ^ b[i];
  }
  return diff === 0;
}

async function hashPassword(password: string): Promise<string> {
  const salt = new Uint8Array(16);
  crypto.getRandomValues(salt);
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    textEncoder.encode(password) as unknown as BufferSource,
    'PBKDF2',
    false,
    ['deriveBits']
  );
  const derivedBits = await crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: salt as unknown as BufferSource,
      iterations: PBKDF2_ITERATIONS,
      hash: 'SHA-256',
    },
    keyMaterial,
    256
  );
  return `${toHex(salt)}:${toHex(new Uint8Array(derivedBits))}`;
}

async function verifyPassword(password: string, storedHash: string): Promise<boolean> {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [saltHex, expectedHex] = parts;
  if (!saltHex || !expectedHex) return false;

  const salt = fromHex(saltHex);
  const expected = fromHex(expectedHex);

  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    textEncoder.encode(password) as unknown as BufferSource,
    'PBKDF2',
    false,
    ['deriveBits']
  );
  const derivedBits = await crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: salt as unknown as BufferSource,
      iterations: PBKDF2_ITERATIONS,
      hash: 'SHA-256',
    },
    keyMaterial,
    256
  );
  return timingSafeEqual(new Uint8Array(derivedBits), expected);
}

async function getHmacKey(secret: string, usage: 'sign' | 'verify'): Promise<CryptoKey> {
  return crypto.subtle.importKey(
    'raw',
    textEncoder.encode(secret) as unknown as BufferSource,
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    [usage]
  );
}

async function signJwt(
  user: { _id: string; username: string; isGuest: boolean; guestHmac?: string },
  secret: string
): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  const claims: JwtClaims = {
    _id: user._id,
    id: user._id,
    username: user.username,
    isGuest: user.isGuest,
    ...(user.guestHmac ? { guestHmac: user.guestHmac } : {}),
    iat: now,
    exp: now + JWT_TTL_SECONDS,
  };
  const headerB64 = base64UrlEncode(textEncoder.encode(JSON.stringify({ alg: 'HS256', typ: 'JWT' })));
  const payloadB64 = base64UrlEncode(textEncoder.encode(JSON.stringify(claims)));
  const signingInput = `${headerB64}.${payloadB64}`;

  const key = await getHmacKey(secret, 'sign');
  const signature = await crypto.subtle.sign(
    'HMAC',
    key,
    textEncoder.encode(signingInput) as unknown as BufferSource
  );
  const signatureB64 = base64UrlEncode(new Uint8Array(signature));
  return `${signingInput}.${signatureB64}`;
}

async function verifyJwt(token: string, secret: string, env?: Env): Promise<JwtClaims | null> {
  const parts = token.trim().split('.');
  if (parts.length !== 3) return null;
  const [headerB64, payloadB64, signatureB64] = parts;
  if (!headerB64 || !payloadB64 || !signatureB64) return null;

  try {
    const signingInput = `${headerB64}.${payloadB64}`;
    const key = await getHmacKey(secret, 'verify');
    const signature = base64UrlDecode(signatureB64);
    const valid = await crypto.subtle.verify(
      'HMAC',
      key,
      signature as unknown as BufferSource,
      textEncoder.encode(signingInput) as unknown as BufferSource
    );
    if (!valid) return null;

    const claimsJson = textDecoder.decode(base64UrlDecode(payloadB64));
    const claims = JSON.parse(claimsJson) as JwtClaims;
    const now = Math.floor(Date.now() / 1000);
    if (typeof claims.exp === 'number' && claims.exp < now) return null;
    if (!claims._id && !claims.id) return null;
    const normalizedId = String(claims._id || claims.id);

    // For guest sessions containing a guestHmac signature, verify HMAC against server key
    if (env && claims.isGuest && typeof claims.guestHmac === 'string' && claims.guestHmac.length > 0) {
      const guestOk = await verifyGuestUuid(normalizedId, claims.guestHmac, env);
      if (!guestOk) return null;
    }

    return {
      ...claims,
      _id: normalizedId,
      id: normalizedId,
    };
  } catch {
    return null;
  }
}

// ============================================================================
// CLOUDFLARE D1 DATABASE HELPERS
// ============================================================================
function parseUnlockedBalls(raw: string | null | undefined): string[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

function normalizeSelectedCharacterId(raw?: string | null): string {
  const clean = typeof raw === 'string' ? raw.trim().toLowerCase() : '';
  if (
    clean === 'cyberstriker' ||
    clean === 'moltenbrawler' ||
    clean === 'voidphantom' ||
    clean === 'teslaspark'
  ) {
    return clean;
  }
  return clean && /^[a-z0-9_-]{2,32}$/.test(clean) ? clean : 'cyberstriker';
}

function toPublicUser(row: UserRow): PublicUser {
  const safeAvatar = sanitizeAvatarUrl(row.avatar_url);
  return {
    _id: row.id,
    username: row.username,
    ...(safeAvatar ? { avatarUrl: safeAvatar } : {}),
    coins: Math.max(0, Number(row.coins) || 0),
    isGuest: Boolean(row.is_guest),
    unlockedBalls: parseUnlockedBalls(row.unlocked_balls),
    selectedCharacterId: normalizeSelectedCharacterId(row.selected_character_id),
    wins: Math.max(0, Number(row.wins) || 0),
    losses: Math.max(0, Number(row.losses) || 0),
    eloRating:
      Number.isFinite(Number(row.elo_rating)) && Number(row.elo_rating) > 0
        ? Math.round(Number(row.elo_rating))
        : DEFAULT_ELO_RATING,
  };
}

let usersGoogleSchemaEnsured = false;

async function ensureUserColumn(
  db: WorkerD1Database,
  cols: Set<string>,
  name: string,
  statement: string,
): Promise<void> {
  if (cols.has(name)) return;

  try {
    await db.prepare(statement).run();
    cols.add(name);
  } catch (error) {
    const info = await db.prepare('PRAGMA table_info(users)').all<{ name?: string }>();
    const columnExists = (info.results || []).some((column) => column.name === name);
    if (!columnExists) throw error;
    cols.add(name);
  }
}

async function ensureUsersGoogleSchema(db: WorkerD1Database): Promise<void> {
  if (usersGoogleSchemaEnsured) return;
  const info = await db.prepare('PRAGMA table_info(users)').all<{ name?: string }>();
  const cols = new Set((info.results || []).map((column) => String(column.name || '')));

  await ensureUserColumn(db, cols, 'google_sub', 'ALTER TABLE users ADD COLUMN google_sub TEXT');
  await ensureUserColumn(db, cols, 'avatar_url', 'ALTER TABLE users ADD COLUMN avatar_url TEXT');
  await ensureUserColumn(db, cols, 'encrypted_balance', 'ALTER TABLE users ADD COLUMN encrypted_balance TEXT');
  await ensureUserColumn(db, cols, 'guest_hmac', 'ALTER TABLE users ADD COLUMN guest_hmac TEXT');
  await ensureUserColumn(
    db,
    cols,
    'selected_character_id',
    "ALTER TABLE users ADD COLUMN selected_character_id TEXT NOT NULL DEFAULT 'cyberstriker'",
  );
  await ensureUserColumn(db, cols, 'wins', 'ALTER TABLE users ADD COLUMN wins INTEGER NOT NULL DEFAULT 0');
  await ensureUserColumn(db, cols, 'losses', 'ALTER TABLE users ADD COLUMN losses INTEGER NOT NULL DEFAULT 0');
  await ensureUserColumn(
    db,
    cols,
    'elo_rating',
    `ALTER TABLE users ADD COLUMN elo_rating INTEGER NOT NULL DEFAULT ${DEFAULT_ELO_RATING}`,
  );

  await db.prepare('CREATE UNIQUE INDEX IF NOT EXISTS idx_users_google_sub ON users(google_sub)').run();
  await db.prepare('CREATE INDEX IF NOT EXISTS idx_users_elo_rating ON users(elo_rating DESC, wins DESC)').run();
  await db
    .prepare(
      `CREATE TABLE IF NOT EXISTS matches (
        id TEXT PRIMARY KEY,
        room_key_hash TEXT NOT NULL,
        p1_user_id TEXT NOT NULL,
        p2_user_id TEXT NOT NULL,
        arena_id TEXT NOT NULL,
        match_seed INTEGER NOT NULL DEFAULT 1337,
        status TEXT NOT NULL DEFAULT 'ACTIVE',
        started_at TEXT NOT NULL DEFAULT (datetime('now')),
        ended_at TEXT,
        duration_sec REAL NOT NULL DEFAULT 0,
        winner_user_id TEXT,
        winner_reward INTEGER NOT NULL DEFAULT 0,
        loser_reward INTEGER NOT NULL DEFAULT 0,
        p1_telemetry TEXT,
        p2_telemetry TEXT
      )`
    )
    .run();
  await db
    .prepare(
      `CREATE TABLE IF NOT EXISTS local_sync_ledger (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        match_id TEXT NOT NULL,
        coins_awarded INTEGER NOT NULL DEFAULT 0 CHECK (coins_awarded >= 0),
        duration_sec REAL NOT NULL DEFAULT 0,
        did_win INTEGER NOT NULL DEFAULT 0,
        had_ko INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      )`
    )
    .run();
  await db
    .prepare('CREATE UNIQUE INDEX IF NOT EXISTS idx_local_sync_user_match ON local_sync_ledger(user_id, match_id)')
    .run();
  await db
    .prepare('CREATE INDEX IF NOT EXISTS idx_local_sync_user_created ON local_sync_ledger(user_id, created_at DESC)')
    .run();
  usersGoogleSchemaEnsured = true;
}

const USER_SELECT_COLUMNS =
  'id, username, password_hash, google_sub, avatar_url, coins, encrypted_balance, is_guest, guest_hmac, unlocked_balls, selected_character_id, wins, losses, elo_rating';

async function findUserById(db: WorkerD1Database, id: string): Promise<UserRow | null> {
  if (!id) return null;
  await ensureUsersGoogleSchema(db);
  return db
    .prepare(`SELECT ${USER_SELECT_COLUMNS} FROM users WHERE id = ?`)
    .bind(id)
    .first<UserRow>();
}

async function findUserByUsername(db: WorkerD1Database, username: string): Promise<UserRow | null> {
  await ensureUsersGoogleSchema(db);
  return db
    .prepare(`SELECT ${USER_SELECT_COLUMNS} FROM users WHERE username = ? COLLATE NOCASE`)
    .bind(username.trim())
    .first<UserRow>();
}

async function findUserByGoogleSub(db: WorkerD1Database, googleSub: string): Promise<UserRow | null> {
  if (!googleSub) return null;
  await ensureUsersGoogleSchema(db);
  return db
    .prepare(`SELECT ${USER_SELECT_COLUMNS} FROM users WHERE google_sub = ?`)
    .bind(googleSub)
    .first<UserRow>();
}

async function registerActiveMatchInD1(
  db: WorkerD1Database,
  params: {
    matchId: string;
    roomKeyHash: string;
    p1UserId: string;
    p2UserId: string;
    arenaId: string;
    matchSeed: number;
  }
): Promise<void> {
  try {
    await ensureUsersGoogleSchema(db);
    await db
      .prepare(
        `INSERT OR REPLACE INTO matches (id, room_key_hash, p1_user_id, p2_user_id, arena_id, match_seed, status, started_at)
         VALUES (?, ?, ?, ?, ?, ?, 'ACTIVE', datetime('now'))`
      )
      .bind(
        params.matchId,
        params.roomKeyHash,
        params.p1UserId,
        params.p2UserId,
        params.arenaId,
        params.matchSeed
      )
      .run();
  } catch {
    // Non-fatal if D1 is transiently unavailable
  }
}

function calculateEloRatings(
  winnerEloRaw: number,
  loserEloRaw: number
): {
  winnerNewElo: number;
  loserNewElo: number;
  winnerDelta: number;
  loserDelta: number;
} {
  const winnerElo = Number.isFinite(winnerEloRaw) ? Math.max(ELO_MIN_FLOOR, Math.round(winnerEloRaw)) : DEFAULT_ELO_RATING;
  const loserElo = Number.isFinite(loserEloRaw) ? Math.max(ELO_MIN_FLOOR, Math.round(loserEloRaw)) : DEFAULT_ELO_RATING;
  const expectedWinner = 1 / (1 + Math.pow(10, (loserElo - winnerElo) / 400));
  const rawGain = Math.max(1, Math.round(ELO_K_FACTOR * (1 - expectedWinner)));
  const rawLoss = Math.max(1, Math.round(ELO_K_FACTOR * expectedWinner));
  const winnerNewElo = winnerElo + rawGain;
  const loserNewElo = Math.max(ELO_MIN_FLOOR, loserElo - rawLoss);
  return {
    winnerNewElo,
    loserNewElo,
    winnerDelta: winnerNewElo - winnerElo,
    loserDelta: loserNewElo - loserElo,
  };
}

async function settleMatchOutcomeInD1(
  db: WorkerD1Database,
  env: Env,
  params: {
    matchId?: string;
    winnerUserId: string;
    loserUserId: string;
    elapsedSec: number;
    hadKo: boolean;
  }
): Promise<{
  winnerOutcome: EloSideOutcome | null;
  loserOutcome: EloSideOutcome | null;
  winnerUser: PublicUser | null;
  loserUser: PublicUser | null;
}> {
  await ensureUsersGoogleSchema(db);

  // Verify active match ledger if matchId is tracked (prevents double settlement / spoofing)
  if (params.matchId) {
    const matchRow = await db
      .prepare('SELECT id, status FROM matches WHERE id = ?')
      .bind(params.matchId)
      .first<{ id: string; status: string }>();
    if (matchRow && matchRow.status !== 'ACTIVE') {
      return { winnerOutcome: null, loserOutcome: null, winnerUser: null, loserUser: null };
    }
  }

  const winnerRow = params.winnerUserId ? await findUserById(db, params.winnerUserId) : null;
  const loserRow =
    params.loserUserId && params.loserUserId !== params.winnerUserId
      ? await findUserById(db, params.loserUserId)
      : null;

  const winnerOldElo =
    winnerRow && Number.isFinite(Number(winnerRow.elo_rating)) && Number(winnerRow.elo_rating) > 0
      ? Math.round(Number(winnerRow.elo_rating))
      : DEFAULT_ELO_RATING;
  const loserOldElo =
    loserRow && Number.isFinite(Number(loserRow.elo_rating)) && Number(loserRow.elo_rating) > 0
      ? Math.round(Number(loserRow.elo_rating))
      : DEFAULT_ELO_RATING;

  const { winnerNewElo, loserNewElo, winnerDelta, loserDelta } = calculateEloRatings(
    winnerOldElo,
    loserOldElo
  );

  // Authoritative reward calculation enforcing elapsedSec >= 15.0 anti-cheat threshold
  const winnerReward = computeAuthoritativeMatchReward(true, params.hadKo, params.elapsedSec);
  const loserReward = computeAuthoritativeMatchReward(false, false, params.elapsedSec);

  const statements: WorkerD1PreparedStatement[] = [];

  if (winnerRow) {
    const nextCoins = Math.max(0, (Number(winnerRow.coins) || 0) + winnerReward);
    const encBal = await encryptBalance(nextCoins, winnerRow.id, env);
    statements.push(
      db
        .prepare(
          `UPDATE users
           SET wins = COALESCE(wins, 0) + 1,
               elo_rating = ?,
               coins = COALESCE(coins, 0) + ?,
               encrypted_balance = ?,
               updated_at = datetime('now')
           WHERE id = ? AND COALESCE(coins, 0) + ? >= 0`
        )
        .bind(winnerNewElo, winnerReward, encBal, winnerRow.id, winnerReward)
    );
  }

  if (loserRow) {
    const nextCoins = Math.max(0, (Number(loserRow.coins) || 0) + loserReward);
    const encBal = await encryptBalance(nextCoins, loserRow.id, env);
    statements.push(
      db
        .prepare(
          `UPDATE users
           SET losses = COALESCE(losses, 0) + 1,
               elo_rating = ?,
               coins = COALESCE(coins, 0) + ?,
               encrypted_balance = ?,
               updated_at = datetime('now')
           WHERE id = ? AND COALESCE(coins, 0) + ? >= 0`
        )
        .bind(loserNewElo, loserReward, encBal, loserRow.id, loserReward)
    );
  }

  if (params.matchId) {
    statements.push(
      db
        .prepare(
          `UPDATE matches
           SET status = 'SETTLED',
               ended_at = datetime('now'),
               duration_sec = ?,
               winner_user_id = ?,
               winner_reward = ?,
               loser_reward = ?
           WHERE id = ? AND status = 'ACTIVE'`
        )
        .bind(
          Number(Math.max(0, params.elapsedSec).toFixed(2)),
          params.winnerUserId,
          winnerReward,
          loserReward,
          params.matchId
        )
    );
  }

  if (statements.length > 0) {
    await db.batch(statements);
  }

  const updatedWinnerRow = winnerRow ? await findUserById(db, winnerRow.id) : null;
  const updatedLoserRow = loserRow ? await findUserById(db, loserRow.id) : null;
  const updatedWinner = updatedWinnerRow ? toPublicUser(updatedWinnerRow) : null;
  const updatedLoser = updatedLoserRow ? toPublicUser(updatedLoserRow) : null;

  return {
    winnerUser: updatedWinner,
    loserUser: updatedLoser,
    winnerOutcome: updatedWinner
      ? {
          userId: updatedWinner._id,
          oldElo: winnerOldElo,
          newElo: updatedWinner.eloRating,
          delta: winnerDelta,
          wins: updatedWinner.wins,
          losses: updatedWinner.losses,
          coinsEarned: winnerReward,
          coinsTotal: updatedWinner.coins,
        }
      : null,
    loserOutcome: updatedLoser
      ? {
          userId: updatedLoser._id,
          oldElo: loserOldElo,
          newElo: updatedLoser.eloRating,
          delta: loserDelta,
          wins: updatedLoser.wins,
          losses: updatedLoser.losses,
          coinsEarned: loserReward,
          coinsTotal: updatedLoser.coins,
        }
      : null,
  };
}

async function applyLocalSyncMatchesInD1(
  db: WorkerD1Database,
  env: Env,
  userId: string,
  items: LocalSyncMatchItem[]
): Promise<{
  ok: boolean;
  user?: PublicUser;
  awarded: number;
  acceptedCount: number;
  rejectedCount: number;
  capped: boolean;
  hourlyRemaining: number;
}> {
  await ensureUsersGoogleSchema(db);
  const row = await findUserById(db, userId);
  if (!row) {
    return {
      ok: false,
      awarded: 0,
      acceptedCount: 0,
      rejectedCount: items.length,
      capped: false,
      hourlyRemaining: 0,
    };
  }

  const hourlyRow = await db
    .prepare(
      `SELECT COALESCE(SUM(coins_awarded), 0) AS earned
       FROM local_sync_ledger
       WHERE user_id = ? AND created_at >= datetime('now', '-1 hour')`
    )
    .bind(userId)
    .first<{ earned: number }>();

  let earnedThisHour = Math.max(0, Number(hourlyRow?.earned) || 0);
  let totalCoinsToAdd = 0;
  let winsToAdd = 0;
  let lossesToAdd = 0;
  let acceptedCount = 0;
  let rejectedCount = 0;
  let capped = false;
  const ledgerStmts: WorkerD1PreparedStatement[] = [];
  const seenInBatch = new Set<string>();

  for (const item of items) {
    const cleanMatchId = String(item.matchId || '').trim().slice(0, 64);
    if (
      !cleanMatchId ||
      seenInBatch.has(cleanMatchId) ||
      !Number.isFinite(item.durationSec) ||
      item.durationSec < MIN_PLAUSIBLE_MATCH_DURATION_SEC
    ) {
      rejectedCount++;
      continue;
    }
    seenInBatch.add(cleanMatchId);

    const existing = await db
      .prepare('SELECT id FROM local_sync_ledger WHERE user_id = ? AND match_id = ?')
      .bind(userId, cleanMatchId)
      .first<{ id: string }>();
    if (existing) {
      rejectedCount++;
      continue;
    }

    const rawReward = computeAuthoritativeMatchReward(item.didWin, item.hadKo, item.durationSec);
    const remainingBudget = Math.max(0, MAX_LOCAL_SYNC_COINS_PER_HOUR - earnedThisHour);
    const granted = Math.min(rawReward, remainingBudget);
    if (granted < rawReward) {
      capped = true;
    }
    earnedThisHour += granted;
    totalCoinsToAdd += granted;
    if (item.didWin) winsToAdd++;
    else lossesToAdd++;
    acceptedCount++;

    ledgerStmts.push(
      db
        .prepare(
          `INSERT INTO local_sync_ledger (id, user_id, match_id, coins_awarded, duration_sec, did_win, had_ko)
           VALUES (?, ?, ?, ?, ?, ?, ?)`
        )
        .bind(
          crypto.randomUUID(),
          userId,
          cleanMatchId,
          granted,
          Number(item.durationSec.toFixed(2)),
          item.didWin ? 1 : 0,
          item.hadKo ? 1 : 0
        )
    );
  }

  if (ledgerStmts.length > 0) {
    const nextCoins = Math.max(0, (Number(row.coins) || 0) + totalCoinsToAdd);
    const encBal = await encryptBalance(nextCoins, userId, env);
    ledgerStmts.push(
      db
        .prepare(
          `UPDATE users
           SET coins = COALESCE(coins, 0) + ?,
               encrypted_balance = ?,
               wins = COALESCE(wins, 0) + ?,
               losses = COALESCE(losses, 0) + ?,
               updated_at = datetime('now')
           WHERE id = ? AND COALESCE(coins, 0) + ? >= 0`
        )
        .bind(totalCoinsToAdd, encBal, winsToAdd, lossesToAdd, userId, totalCoinsToAdd)
    );
    await db.batch(ledgerStmts);
  }

  const updated = await findUserById(db, userId);
  return {
    ok: true,
    user: updated ? toPublicUser(updated) : toPublicUser(row),
    awarded: totalCoinsToAdd,
    acceptedCount,
    rejectedCount,
    capped,
    hourlyRemaining: Math.max(0, MAX_LOCAL_SYNC_COINS_PER_HOUR - earnedThisHour),
  };
}

async function purchaseCharacterInD1(
  db: WorkerD1Database,
  env: Env,
  userId: string,
  characterId: string,
  cost: number
): Promise<{ ok: boolean; user?: PublicUser; alreadyUnlocked?: boolean; error?: string }> {
  const row = await findUserById(db, userId);
  if (!row) return { ok: false, error: 'Account not found.' };

  const cleanId = characterId.trim();
  if (!cleanId) return { ok: false, error: 'Invalid character ID.' };

  const unlocked = parseUnlockedBalls(row.unlocked_balls);
  if (unlocked.includes(cleanId)) {
    return { ok: true, user: toPublicUser(row), alreadyUnlocked: true };
  }

  const currentCoins = Number(row.coins) || 0;
  if (currentCoins < cost) {
    return { ok: false, error: 'Insufficient coins to purchase character.' };
  }

  const nextUnlocked = [...unlocked, cleanId];
  const nextEncBal = await encryptBalance(currentCoins - cost, userId, env);
  const res = await db
    .prepare(
      `UPDATE users
       SET coins = coins - ?, encrypted_balance = ?, unlocked_balls = ?, updated_at = datetime('now')
       WHERE id = ? AND coins >= ?`
    )
    .bind(cost, nextEncBal, JSON.stringify(nextUnlocked), userId, cost)
    .run();

  if ((res.meta?.changes ?? 0) === 0) {
    return { ok: false, error: 'Insufficient coins to purchase character.' };
  }

  const updated = await findUserById(db, userId);
  return updated
    ? { ok: true, user: toPublicUser(updated) }
    : { ok: false, error: 'Failed to reload account.' };
}

async function rerollDraftInD1(
  db: WorkerD1Database,
  env: Env,
  userId: string
): Promise<{ ok: boolean; user?: PublicUser; error?: string }> {
  const row = await findUserById(db, userId);
  if (!row) return { ok: false, error: 'Account not found.' };
  const currentCoins = Number(row.coins) || 0;
  if (currentCoins < DRAFT_REROLL_COST) {
    return { ok: false, error: 'Not enough coins to re-roll (25 Coins required).' };
  }

  const nextEncBal = await encryptBalance(currentCoins - DRAFT_REROLL_COST, userId, env);
  const res = await db
    .prepare(
      `UPDATE users
       SET coins = coins - ?, encrypted_balance = ?, updated_at = datetime('now')
       WHERE id = ? AND coins >= ?`
    )
    .bind(DRAFT_REROLL_COST, nextEncBal, userId, DRAFT_REROLL_COST)
    .run();

  if ((res.meta?.changes ?? 0) === 0) {
    return { ok: false, error: 'Not enough coins to re-roll (25 Coins required).' };
  }
  const updated = await findUserById(db, userId);
  return updated
    ? { ok: true, user: toPublicUser(updated) }
    : { ok: false, error: 'Account not found.' };
}

// ============================================================================
// HTTP AUTHENTICATION & WALLET WEBSOCKET HANDLERS
// ============================================================================
function extractBearerToken(request: Request): string {
  const authHeader = request.headers.get('Authorization') || '';
  if (authHeader.startsWith('Bearer ')) {
    return authHeader.slice(7).trim();
  }
  const url = new URL(request.url);
  return (url.searchParams.get('token') || '').trim();
}

async function handleRegister(request: Request, env: Env): Promise<Response> {
  const body = (await request.json().catch(() => ({}))) as {
    username?: string;
    password?: string;
  };
  const username = typeof body.username === 'string' ? body.username.trim().slice(0, 24) : '';
  const password = typeof body.password === 'string' ? body.password : '';

  if (username.length < 2) {
    return jsonResponse(request, env, { error: 'Username must be at least 2 characters.' }, 400);
  }
  if (password.length < 4) {
    return jsonResponse(request, env, { error: 'Password must be at least 4 characters.' }, 400);
  }

  const existing = await findUserByUsername(env.DB, username);
  if (existing) {
    return jsonResponse(request, env, { error: 'Username already exists.' }, 409);
  }

  const id = crypto.randomUUID();
  const passwordHash = await hashPassword(password);
  const encBal = await encryptBalance(0, id, env);
  await ensureUsersGoogleSchema(env.DB);
  await env.DB
    .prepare(
      `INSERT INTO users (id, username, password_hash, coins, encrypted_balance, is_guest, unlocked_balls, selected_character_id, wins, losses, elo_rating)
       VALUES (?, ?, ?, 0, ?, 0, '[]', 'cyberstriker', 0, 0, ?)`
    )
    .bind(id, username, passwordHash, encBal, DEFAULT_ELO_RATING)
    .run();

  const publicUser: PublicUser = {
    _id: id,
    username,
    coins: 0,
    isGuest: false,
    unlockedBalls: [],
    selectedCharacterId: 'cyberstriker',
    wins: 0,
    losses: 0,
    eloRating: DEFAULT_ELO_RATING,
  };
  const token = await signJwt(publicUser, getJwtSecret(env));
  const syncSecret = await deriveUserSyncSecret(id, env);
  return jsonResponse(request, env, { token, user: publicUser, syncSecret }, 201);
}

async function handleLogin(request: Request, env: Env): Promise<Response> {
  const body = (await request.json().catch(() => ({}))) as {
    username?: string;
    password?: string;
  };
  const username = typeof body.username === 'string' ? body.username.trim() : '';
  const password = typeof body.password === 'string' ? body.password : '';

  if (!username || !password) {
    return jsonResponse(request, env, { error: 'Username and password are required.' }, 400);
  }

  const row = await findUserByUsername(env.DB, username);
  if (!row || !row.password_hash) {
    return jsonResponse(request, env, { error: 'Invalid username or password.' }, 401);
  }

  const valid = await verifyPassword(password, row.password_hash);
  if (!valid) {
    return jsonResponse(request, env, { error: 'Invalid username or password.' }, 401);
  }

  const publicUser = toPublicUser(row);
  const token = await signJwt(publicUser, getJwtSecret(env));
  const syncSecret = await deriveUserSyncSecret(row.id, env);
  return jsonResponse(request, env, { token, user: publicUser, syncSecret });
}

async function handleGuest(request: Request, env: Env): Promise<Response> {
  for (let attempt = 0; attempt < 8; attempt++) {
    const randBytes = new Uint16Array(1);
    crypto.getRandomValues(randBytes);
    const num = 1000 + (randBytes[0] % 9000);
    const guestName = `Guest_${num}`;
    const existing = await findUserByUsername(env.DB, guestName);
    if (existing) continue;

    const id = crypto.randomUUID();
    const guestHmac = await signGuestUuid(id, env);
    const encBal = await encryptBalance(0, id, env);
    await ensureUsersGoogleSchema(env.DB);
    await env.DB
      .prepare(
        `INSERT INTO users (id, username, password_hash, coins, encrypted_balance, is_guest, guest_hmac, unlocked_balls, selected_character_id, wins, losses, elo_rating)
         VALUES (?, ?, NULL, 0, ?, 1, ?, '[]', 'cyberstriker', 0, 0, ?)`
      )
      .bind(id, guestName, encBal, guestHmac, DEFAULT_ELO_RATING)
      .run();

    const publicUser: PublicUser = {
      _id: id,
      username: guestName,
      coins: 0,
      isGuest: true,
      unlockedBalls: [],
      selectedCharacterId: 'cyberstriker',
      wins: 0,
      losses: 0,
      eloRating: DEFAULT_ELO_RATING,
    };
    const token = await signJwt({ ...publicUser, guestHmac }, getJwtSecret(env));
    const syncSecret = await deriveUserSyncSecret(id, env);
    return jsonResponse(request, env, { token, user: publicUser, syncSecret }, 201);
  }

  return jsonResponse(request, env, { error: 'Could not allocate guest username.' }, 500);
}

async function handleLinkAccount(request: Request, env: Env): Promise<Response> {
  const token = extractBearerToken(request);
  const claims = await verifyJwt(token, getJwtSecret(env), env);
  if (!claims) {
    return jsonResponse(request, env, { error: 'Unauthorized.' }, 401);
  }

  const body = (await request.json().catch(() => ({}))) as {
    username?: string;
    password?: string;
  };
  const username = typeof body.username === 'string' ? body.username.trim().slice(0, 24) : '';
  const password = typeof body.password === 'string' ? body.password : '';

  if (username.length < 2 || password.length < 4) {
    return jsonResponse(
      request,
      env,
      { error: 'Username (min 2 chars) and password (min 4 chars) are required.' },
      400
    );
  }

  const conflict = await findUserByUsername(env.DB, username);
  if (conflict && conflict.id !== claims._id) {
    return jsonResponse(request, env, { error: 'Username already taken.' }, 409);
  }

  const passwordHash = await hashPassword(password);
  await env.DB
    .prepare(
      `UPDATE users
       SET username = ?, password_hash = ?, is_guest = 0, guest_hmac = NULL, updated_at = datetime('now')
       WHERE id = ?`
    )
    .bind(username, passwordHash, claims._id)
    .run();

  const updated = await findUserById(env.DB, claims._id);
  if (!updated) {
    return jsonResponse(request, env, { error: 'Account not found.' }, 404);
  }

  const publicUser = toPublicUser(updated);
  const nextToken = await signJwt(publicUser, getJwtSecret(env));
  const syncSecret = await deriveUserSyncSecret(updated.id, env);
  return jsonResponse(request, env, { token: nextToken, user: publicUser, syncSecret });
}

async function handleAuthMe(request: Request, env: Env): Promise<Response> {
  const token = extractBearerToken(request);
  const claims = await verifyJwt(token, getJwtSecret(env), env);
  if (!claims) {
    return jsonResponse(request, env, { error: 'Unauthorized.' }, 401);
  }

  const row = await findUserById(env.DB, claims._id);
  if (!row) {
    return jsonResponse(request, env, { error: 'User not found.' }, 404);
  }

  const syncSecret = await deriveUserSyncSecret(row.id, env);
  return jsonResponse(request, env, { user: toPublicUser(row), syncSecret });
}

async function handleAuthProgress(request: Request, env: Env): Promise<Response> {
  const token = extractBearerToken(request);
  const claims = await verifyJwt(token, getJwtSecret(env), env);
  if (!claims) {
    return jsonResponse(request, env, { error: 'Unauthorized.' }, 401);
  }

  await ensureUsersGoogleSchema(env.DB);
  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;

  // Reject any client-side coin/stat spoofing payload
  if ('coins' in body || 'addCoins' in body || 'eloRating' in body || 'wins' in body || 'losses' in body) {
    return jsonResponse(request, env, { error: 'Currency and career stats are strictly server-authoritative.' }, 403);
  }

  const requestedName = typeof body.username === 'string' ? body.username.trim().slice(0, 12) : '';
  const requestedCharacter =
    typeof body.selectedCharacterId === 'string' && body.selectedCharacterId.trim()
      ? normalizeSelectedCharacterId(body.selectedCharacterId)
      : '';

  if (requestedName.length >= 2) {
    const conflict = await findUserByUsername(env.DB, requestedName);
    if (!conflict || conflict.id === claims._id) {
      await env.DB
        .prepare(`UPDATE users SET username = ?, updated_at = datetime('now') WHERE id = ?`)
        .bind(requestedName, claims._id)
        .run();
    }
  }

  if (requestedCharacter) {
    await env.DB
      .prepare(
        `UPDATE users SET selected_character_id = ?, updated_at = datetime('now') WHERE id = ?`
      )
      .bind(requestedCharacter, claims._id)
      .run();
  }

  const updated = await findUserById(env.DB, claims._id);
  if (!updated) {
    return jsonResponse(request, env, { error: 'User not found.' }, 404);
  }
  const publicUser = toPublicUser(updated);
  const refreshedToken = await signJwt(
    { ...publicUser, guestHmac: updated.guest_hmac || undefined },
    getJwtSecret(env)
  );
  return jsonResponse(request, env, { token: refreshedToken, user: publicUser });
}

interface GoogleJwk extends JsonWebKey {
  kid?: string;
}

interface GoogleIdTokenPayload {
  sub?: string;
  name?: string;
  given_name?: string;
  picture?: string;
  aud?: string;
  iss?: string;
  exp?: number;
}

let cachedGoogleCerts: { keys: GoogleJwk[]; fetchedAt: number } | null = null;

async function fetchGoogleJwks(forceRefresh = false): Promise<GoogleJwk[]> {
  const now = Date.now();
  if (!forceRefresh && cachedGoogleCerts && now - cachedGoogleCerts.fetchedAt < 1000 * 60 * 30) {
    return cachedGoogleCerts.keys;
  }
  const res = await fetch('https://www.googleapis.com/oauth2/v3/certs');
  if (!res.ok) {
    throw new Error('Failed to fetch Google public keys.');
  }
  const body = (await res.json()) as { keys?: GoogleJwk[] };
  const keys = Array.isArray(body.keys) ? body.keys : [];
  cachedGoogleCerts = { keys, fetchedAt: now };
  return keys;
}

async function verifyGoogleIdToken(
  credential: string,
  expectedClientId?: string
): Promise<GoogleIdTokenPayload | null> {
  const parts = credential.trim().split('.');
  if (parts.length !== 3) return null;
  const [headerB64, payloadB64, sigB64] = parts;
  if (!headerB64 || !payloadB64 || !sigB64) return null;

  try {
    const header = JSON.parse(textDecoder.decode(base64UrlDecode(headerB64))) as {
      alg?: string;
      kid?: string;
    };
    if (header.alg !== 'RS256' || !header.kid) return null;

    let keys = await fetchGoogleJwks(false);
    let jwk = keys.find((k) => k.kid === header.kid);
    if (!jwk) {
      keys = await fetchGoogleJwks(true);
      jwk = keys.find((k) => k.kid === header.kid);
    }
    if (!jwk) return null;

    const cryptoKey = await crypto.subtle.importKey(
      'jwk',
      jwk,
      { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
      false,
      ['verify']
    );
    const sigBytes = base64UrlDecode(sigB64);
    const signedInput = textEncoder.encode(`${headerB64}.${payloadB64}`);
    const valid = await crypto.subtle.verify(
      'RSASSA-PKCS1-v1_5',
      cryptoKey,
      sigBytes as unknown as BufferSource,
      signedInput as unknown as BufferSource
    );
    if (!valid) return null;

    const claims = JSON.parse(
      textDecoder.decode(base64UrlDecode(payloadB64))
    ) as GoogleIdTokenPayload;
    const nowSec = Math.floor(Date.now() / 1000);
    if (typeof claims.exp !== 'number' || claims.exp < nowSec) return null;
    if (claims.iss !== 'https://accounts.google.com' && claims.iss !== 'accounts.google.com') {
      return null;
    }
    if (!claims.sub) return null;
    if (expectedClientId && expectedClientId.trim() && claims.aud !== expectedClientId.trim()) {
      return null;
    }
    return claims;
  } catch {
    return null;
  }
}

async function allocateUniqueGoogleUsername(
  db: WorkerD1Database,
  rawName?: string
): Promise<string> {
  const sanitized = (rawName || 'Fighter').replace(/[^a-zA-Z0-9_]/g, '').slice(0, 12);
  const base = sanitized.length >= 2 ? sanitized : 'Fighter';

  if (!(await findUserByUsername(db, base))) {
    return base;
  }
  for (let i = 0; i < 12; i++) {
    const rand = new Uint16Array(1);
    crypto.getRandomValues(rand);
    const suffix = String(100 + (rand[0] % 900));
    const candidate = `${base.slice(0, 8)}_${suffix}`;
    if (!(await findUserByUsername(db, candidate))) {
      return candidate;
    }
  }
  const fallback = new Uint32Array(1);
  crypto.getRandomValues(fallback);
  return `G_${100000 + (fallback[0] % 899999)}`;
}

async function handleGoogleAuth(request: Request, env: Env): Promise<Response> {
  const body = (await request.json().catch(() => ({}))) as {
    credential?: string;
    offlineCareer?: { wins?: number; losses?: number };
  };
  const credential = typeof body.credential === 'string' ? body.credential.trim() : '';
  if (!credential) {
    return jsonResponse(request, env, { error: 'Missing Google ID credential token.' }, 400);
  }

  const googleClaims = await verifyGoogleIdToken(credential, env.GOOGLE_CLIENT_ID);
  if (!googleClaims || !googleClaims.sub) {
    return jsonResponse(
      request,
      env,
      { error: 'Invalid or expired Google Sign-In token.' },
      401
    );
  }

  // Minimal PII: store only hashed Google `sub` and validated HTTPS avatar URL (never store raw email)
  const hashedSub = await hashGoogleSub(googleClaims.sub, env);
  const safeAvatarUrl = sanitizeAvatarUrl(googleClaims.picture);

  // Bounded offline guest career delta (wins/losses only; never trusts client-supplied coins!)
  const offlineWins = clamp(Math.floor(Number(body.offlineCareer?.wins) || 0), 0, 50);
  const offlineLosses = clamp(Math.floor(Number(body.offlineCareer?.losses) || 0), 0, 50);

  // Check if caller currently holds a verified Guest JWT for atomic account merge/upgrade
  let guestRow: UserRow | null = null;
  const bearerToken = extractBearerToken(request);
  if (bearerToken) {
    const callerClaims = await verifyJwt(bearerToken, getJwtSecret(env), env);
    if (callerClaims) {
      const candidate = await findUserById(env.DB, callerClaims._id);
      if (candidate && Boolean(candidate.is_guest) && !candidate.google_sub) {
        guestRow = candidate;
      }
    }
  }

  // 1. Existing Google-linked account (supports transparent migration from legacy unhashed sub -> hashedSub)
  let existingGoogleUser = await findUserByGoogleSub(env.DB, hashedSub);
  if (!existingGoogleUser) {
    const legacyGoogleUser = await findUserByGoogleSub(env.DB, googleClaims.sub);
    if (legacyGoogleUser) {
      await env.DB
        .prepare(`UPDATE users SET google_sub = ?, avatar_url = ?, updated_at = datetime('now') WHERE id = ?`)
        .bind(hashedSub, safeAvatarUrl, legacyGoogleUser.id)
        .run();
      existingGoogleUser = await findUserById(env.DB, legacyGoogleUser.id);
    }
  }

  if (existingGoogleUser) {
    if (guestRow && guestRow.id !== existingGoogleUser.id) {
      // Atomic D1 transaction: merge Guest coins, wins, losses, and unlocks into the Google account & delete guest row
      const mergedCoins = Math.max(0, (Number(existingGoogleUser.coins) || 0) + (Number(guestRow.coins) || 0));
      const mergedUnlocks = Array.from(
        new Set([
          ...parseUnlockedBalls(existingGoogleUser.unlocked_balls),
          ...parseUnlockedBalls(guestRow.unlocked_balls),
        ])
      );
      const guestWins = Math.max(0, Number(guestRow.wins) || 0);
      const guestLosses = Math.max(0, Number(guestRow.losses) || 0);
      const mergedEncBal = await encryptBalance(mergedCoins, existingGoogleUser.id, env);

      await env.DB.batch([
        env.DB
          .prepare(
            `UPDATE users
             SET coins = COALESCE(coins, 0) + ?,
                 encrypted_balance = ?,
                 unlocked_balls = ?,
                 wins = COALESCE(wins, 0) + ?,
                 losses = COALESCE(losses, 0) + ?,
                 avatar_url = COALESCE(?, avatar_url),
                 updated_at = datetime('now')
             WHERE id = ? AND COALESCE(coins, 0) + ? >= 0`
          )
          .bind(
            Math.max(0, Number(guestRow.coins) || 0),
            mergedEncBal,
            JSON.stringify(mergedUnlocks),
            guestWins,
            guestLosses,
            safeAvatarUrl,
            existingGoogleUser.id,
            Math.max(0, Number(guestRow.coins) || 0)
          ),
        env.DB.prepare('DELETE FROM users WHERE id = ? AND is_guest = 1').bind(guestRow.id),
      ]);
      const reloaded = await findUserById(env.DB, existingGoogleUser.id);
      if (reloaded) existingGoogleUser = reloaded;
    } else if (safeAvatarUrl && safeAvatarUrl !== existingGoogleUser.avatar_url) {
      await env.DB
        .prepare(`UPDATE users SET avatar_url = ?, updated_at = datetime('now') WHERE id = ?`)
        .bind(safeAvatarUrl, existingGoogleUser.id)
        .run();
      existingGoogleUser.avatar_url = safeAvatarUrl;
    }

    const pub = toPublicUser(existingGoogleUser);
    const token = await signJwt(pub, getJwtSecret(env));
    const syncSecret = await deriveUserSyncSecret(existingGoogleUser.id, env);
    return jsonResponse(request, env, { token, user: pub, syncSecret });
  }

  // 2. Promote verified Guest row atomically into a permanent Google account
  if (guestRow) {
    const nextName = guestRow.username.startsWith('Guest_')
      ? await allocateUniqueGoogleUsername(env.DB, googleClaims.given_name || googleClaims.name)
      : guestRow.username;
    const encBal = await encryptBalance(Math.max(0, Number(guestRow.coins) || 0), guestRow.id, env);

    await env.DB.batch([
      env.DB
        .prepare(
          `UPDATE users
           SET username = ?,
               google_sub = ?,
               avatar_url = ?,
               encrypted_balance = ?,
               is_guest = 0,
               guest_hmac = NULL,
               wins = COALESCE(wins, 0) + ?,
               losses = COALESCE(losses, 0) + ?,
               updated_at = datetime('now')
           WHERE id = ? AND is_guest = 1`
        )
        .bind(nextName, hashedSub, safeAvatarUrl, encBal, offlineWins, offlineLosses, guestRow.id),
    ]);

    const linked = await findUserById(env.DB, guestRow.id);
    if (linked) {
      const pub = toPublicUser(linked);
      const nextToken = await signJwt(pub, getJwtSecret(env));
      const syncSecret = await deriveUserSyncSecret(linked.id, env);
      return jsonResponse(request, env, { token: nextToken, user: pub, syncSecret });
    }
  }

  // 3. Create new verified Google player account
  const id = crypto.randomUUID();
  const username = await allocateUniqueGoogleUsername(
    env.DB,
    googleClaims.given_name || googleClaims.name
  );
  const encBal = await encryptBalance(0, id, env);
  await ensureUsersGoogleSchema(env.DB);
  await env.DB
    .prepare(
      `INSERT INTO users (id, username, password_hash, google_sub, avatar_url, coins, encrypted_balance, is_guest, unlocked_balls, selected_character_id, wins, losses, elo_rating)
       VALUES (?, ?, NULL, ?, ?, 0, ?, 0, '[]', 'cyberstriker', ?, ?, ?)`
    )
    .bind(id, username, hashedSub, safeAvatarUrl, encBal, offlineWins, offlineLosses, DEFAULT_ELO_RATING)
    .run();

  const publicUser: PublicUser = {
    _id: id,
    username,
    ...(safeAvatarUrl ? { avatarUrl: safeAvatarUrl } : {}),
    coins: 0,
    isGuest: false,
    unlockedBalls: [],
    selectedCharacterId: 'cyberstriker',
    wins: offlineWins,
    losses: offlineLosses,
    eloRating: DEFAULT_ELO_RATING,
  };
  const token = await signJwt(publicUser, getJwtSecret(env));
  const syncSecret = await deriveUserSyncSecret(id, env);
  return jsonResponse(request, env, { token, user: publicUser, syncSecret }, 201);
}

async function handleLocalEconomySync(request: Request, env: Env): Promise<Response> {
  const token = extractBearerToken(request);
  const claims = await verifyJwt(token, getJwtSecret(env), env);
  if (!claims) {
    return jsonResponse(request, env, { error: 'Unauthorized.' }, 401);
  }

  const body = (await request.json().catch(() => null)) as {
    nonce?: string;
    matches?: unknown[];
    checksum?: string;
    addCoins?: unknown;
    coins?: unknown;
  } | null;

  if (!body || typeof body !== 'object') {
    return jsonResponse(request, env, { error: 'Invalid sync payload.' }, 400);
  }

  // Explicitly block direct client-side currency injection
  if ('addCoins' in body || 'coins' in body) {
    return jsonResponse(request, env, { error: 'Direct client coin minting is forbidden.' }, 403);
  }

  const nonce = typeof body.nonce === 'string' ? body.nonce.trim() : '';
  const checksum =
    (request.headers.get('X-Sync-Signature') || '').trim() ||
    (typeof body.checksum === 'string' ? body.checksum.trim() : '');
  const rawMatches = Array.isArray(body.matches) ? body.matches : [];

  if (!nonce || rawMatches.length === 0 || rawMatches.length > MAX_LOCAL_SYNC_BATCH_SIZE) {
    return jsonResponse(request, env, { error: 'Invalid match batch or nonce.' }, 400);
  }

  const sanitizedItems: LocalSyncMatchItem[] = [];
  for (const raw of rawMatches) {
    if (!raw || typeof raw !== 'object') {
      return jsonResponse(request, env, { error: 'Malformed match record in batch.' }, 400);
    }
    const r = raw as Record<string, unknown>;
    const matchId = typeof r.matchId === 'string' ? r.matchId.trim().slice(0, 64) : '';
    const durationSec = Number(r.durationSec);
    const hitsLanded = Number(r.hitsLanded);
    const roundsWon = Number(r.roundsWon);
    const playedAt = Number(r.playedAt);
    if (
      !matchId ||
      !Number.isFinite(durationSec) ||
      durationSec < 0 ||
      durationSec > 3600 ||
      !Number.isFinite(hitsLanded) ||
      !Number.isFinite(roundsWon) ||
      !Number.isFinite(playedAt)
    ) {
      return jsonResponse(request, env, { error: 'Invalid telemetry bounds in match record.' }, 400);
    }
    sanitizedItems.push({
      matchId,
      didWin: Boolean(r.didWin),
      hadKo: Boolean(r.hadKo),
      durationSec,
      hitsLanded: clamp(Math.floor(hitsLanded), 0, 500),
      roundsWon: clamp(Math.floor(roundsWon), 0, 10),
      playedAt: Math.floor(playedAt),
    });
  }

  const validSig = await verifyLocalSyncBatchChecksum(
    claims._id,
    nonce,
    sanitizedItems,
    checksum,
    env
  );
  if (!validSig) {
    return jsonResponse(request, env, { error: 'Invalid HMAC checksum.' }, 403);
  }

  const result = await applyLocalSyncMatchesInD1(env.DB, env, claims._id, sanitizedItems);
  if (!result.ok || !result.user) {
    return jsonResponse(request, env, { error: 'Account not found.' }, 404);
  }

  return jsonResponse(request, env, {
    ok: true,
    coins: result.user.coins,
    awarded: result.awarded,
    acceptedCount: result.acceptedCount,
    rejectedCount: result.rejectedCount,
    capped: result.capped,
    hourlyRemaining: result.hourlyRemaining,
    user: result.user,
  });
}

async function handleMatchTelemetry(request: Request, env: Env): Promise<Response> {
  const token = extractBearerToken(request);
  const claims = await verifyJwt(token, getJwtSecret(env), env);
  if (!claims) {
    return jsonResponse(request, env, { error: 'Unauthorized.' }, 401);
  }

  const body = (await request.json().catch(() => null)) as Partial<SignedOnlineTelemetryPayload> | null;
  if (!body || typeof body.matchId !== 'string' || typeof body.signature !== 'string') {
    return jsonResponse(request, env, { error: 'Invalid telemetry payload.' }, 400);
  }

  const telemetry: SignedOnlineTelemetryPayload = {
    matchId: body.matchId.trim().slice(0, 64),
    durationSec: clamp(Number(body.durationSec) || 0, 0, 3600),
    roundsWon: clamp(Math.floor(Number(body.roundsWon) || 0), 0, 10),
    hitsLanded: clamp(Math.floor(Number(body.hitsLanded) || 0), 0, 1000),
    koCount: clamp(Math.floor(Number(body.koCount) || 0), 0, 10),
    signature: body.signature.trim(),
  };

  const valid = await verifyOnlineTelemetrySignature(claims._id, telemetry, env);
  if (!valid) {
    return jsonResponse(request, env, { error: 'Invalid telemetry signature.' }, 403);
  }

  await ensureUsersGoogleSchema(env.DB);
  const matchRow = await env.DB
    .prepare('SELECT id, p1_user_id, p2_user_id, status FROM matches WHERE id = ?')
    .bind(telemetry.matchId)
    .first<{ id: string; p1_user_id: string; p2_user_id: string; status: string }>();

  if (!matchRow) {
    return jsonResponse(request, env, { error: 'Unregistered match.' }, 404);
  }
  if (matchRow.p1_user_id !== claims._id && matchRow.p2_user_id !== claims._id) {
    return jsonResponse(request, env, { error: 'Forbidden: not a participant in this match.' }, 403);
  }

  const col = matchRow.p1_user_id === claims._id ? 'p1_telemetry' : 'p2_telemetry';
  await env.DB
    .prepare(`UPDATE matches SET ${col} = ? WHERE id = ?`)
    .bind(JSON.stringify({ ...telemetry, submittedAt: Date.now() }), telemetry.matchId)
    .run();

  return jsonResponse(request, env, { ok: true, matchId: telemetry.matchId });
}

async function handleLeaderboard(request: Request, env: Env): Promise<Response> {
  await ensureUsersGoogleSchema(env.DB);
  const res = await env.DB
    .prepare(
      `SELECT id, username, avatar_url, wins, losses, elo_rating, is_guest
       FROM users
       ORDER BY COALESCE(elo_rating, 1000) DESC, COALESCE(wins, 0) DESC, COALESCE(losses, 0) ASC, username ASC
       LIMIT 50`
    )
    .all<{
      id: string;
      username: string;
      avatar_url: string | null;
      wins: number | null;
      losses: number | null;
      elo_rating: number | null;
      is_guest: number | null;
    }>();

  const leaderboard = (res.results || []).map((row, idx) => {
    const safeAvatar = sanitizeAvatarUrl(row.avatar_url);
    return {
      rank: idx + 1,
      id: row.id,
      username: row.username,
      ...(safeAvatar ? { avatarUrl: safeAvatar } : {}),
      wins: Math.max(0, Number(row.wins) || 0),
      losses: Math.max(0, Number(row.losses) || 0),
      eloRating:
        Number.isFinite(Number(row.elo_rating)) && Number(row.elo_rating) > 0
          ? Math.round(Number(row.elo_rating))
          : DEFAULT_ELO_RATING,
      isGuest: Boolean(row.is_guest),
    };
  });

  return jsonResponse(request, env, {
    leaderboard,
    updatedAt: new Date().toISOString(),
  });
}

// ============================================================================
// WORKER WALLET WEBSOCKET (Hardened: 4KB frame cap, schema validation, no blind minting)
// ============================================================================
async function handleWalletWebSocket(env: Env, claims: JwtClaims): Promise<Response> {
  const pair = createWebSocketPair();
  const client = pair[0];
  const server = pair[1];
  server.accept();

  const user = await findUserById(env.DB, claims._id);
  if (user) {
    const pub = toPublicUser(user);
    sendWs(server, 'wallet_updated', pub.coins);
    sendWs(server, 'unlocked_balls_updated', pub.unlockedBalls);
  }

  server.addEventListener('message', (event: MessageEvent) => {
    void (async () => {
      const check = validateWsFrame(event.data, WALLET_WS_ALLOWED_COMMANDS);
      if (!check.ok) {
        try {
          server.close(check.closeCode, check.reason);
        } catch {
          // Socket already closed
        }
        return;
      }
      const msg = check.msg;
      try {
        if (msg.type === 'ping_check') {
          sendWs(server, 'pong_check', msg.payload, msg.requestId);
          return;
        }
        if (msg.type === 'purchase_character') {
          const charId = String(msg.payload?.characterId || msg.payload?.ballId || '').trim();
          const cost = getAuthoritativeCharacterCost(charId);
          const result = await purchaseCharacterInD1(env.DB, env, claims._id, charId, cost);
          if (!result.ok || !result.user) {
            sendWs(server, 'purchase_error', { characterId: charId, error: result.error }, msg.requestId);
            return;
          }
          sendWs(server, 'wallet_updated', result.user.coins, msg.requestId);
          sendWs(server, 'unlocked_balls_updated', result.user.unlockedBalls);
          sendWs(server, 'purchase_success', {
            ok: true,
            coins: result.user.coins,
            unlockedBalls: result.user.unlockedBalls,
          }, msg.requestId);
          return;
        }
        if (msg.type === 'reroll_draft') {
          const result = await rerollDraftInD1(env.DB, env, claims._id);
          if (!result.ok || !result.user) {
            sendWs(server, 'purchase_error', { error: result.error }, msg.requestId);
            return;
          }
          sendWs(server, 'wallet_updated', result.user.coins, msg.requestId);
          sendWs(server, 'reroll_success', { ok: true, coins: result.user.coins }, msg.requestId);
          return;
        }
        if (msg.type === 'report_match_result') {
          // Strict anti-cheat enforcement even on legacy WS route: require matchId + durationSec >= 15s + hourly ledger cap
          const matchId = typeof msg.payload?.matchId === 'string' ? msg.payload.matchId.trim().slice(0, 64) : '';
          const durationSec = Number(msg.payload?.durationSec);
          if (!matchId || !Number.isFinite(durationSec) || durationSec < MIN_PLAUSIBLE_MATCH_DURATION_SEC) {
            sendWs(server, 'purchase_error', { error: 'Match result rejected: invalid duration or matchId.' }, msg.requestId);
            return;
          }
          const result = await applyLocalSyncMatchesInD1(env.DB, env, claims._id, [
            {
              matchId,
              didWin: Boolean(msg.payload?.didWin),
              hadKo: Boolean(msg.payload?.hadKo),
              durationSec,
              hitsLanded: clamp(Math.floor(Number(msg.payload?.hitsLanded) || 0), 0, 500),
              roundsWon: clamp(Math.floor(Number(msg.payload?.roundsWon) || 0), 0, 10),
              playedAt: Date.now(),
            },
          ]);
          if (result.ok && result.user) {
            sendWs(server, 'wallet_updated', result.user.coins, msg.requestId);
          }
        }
      } catch {
        try {
          server.close(1008, 'Malformed wallet request');
        } catch {
          // Socket already closed
        }
      }
    })();
  });

  return new Response(null, {
    status: 101,
    headers: BASE_SECURITY_HEADERS,
    webSocket: client,
  } as ResponseInit & { webSocket: WebSocket });
}

// ============================================================================
// CLOUDFLARE WORKER ENTRYPOINT (index.ts)
// Enforces Origin/CORS lockdown, security headers, IP token-bucket rate limits,
// authenticated REST routes, and hashed-room WebSocket Durable Object routing.
// ============================================================================
export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    const origin = request.headers.get('Origin');

    // 1. Strict Origin & CORS Lockdown (HTTP 403 for unauthorized origins on preflights, HTTP, and WS)
    if (origin && !isOriginAllowed(origin, env)) {
      return forbiddenOriginResponse(request, env);
    }

    if (request.method === 'OPTIONS') {
      return new Response(null, {
        status: 204,
        headers: buildSecurityHeaders(request, env),
      });
    }

    const isWsUpgrade = request.headers.get('Upgrade')?.toLowerCase() === 'websocket';
    const clientIp = extractClientIp(request);

    // 2. Token-Bucket IP Rate Limiter (5 WS upgrades/min, 30 HTTP API/sync requests/min)
    if (isWsUpgrade) {
      const rl = await checkIpRateLimit(clientIp, 'ws', env.RATE_LIMIT_KV);
      if (!rl.allowed) {
        return rateLimitExceededResponse(request, env, rl.retryAfterSec);
      }
    } else if (url.pathname.startsWith('/api/') && url.pathname !== '/api/health') {
      const rl = await checkIpRateLimit(clientIp, 'http', env.RATE_LIMIT_KV);
      if (!rl.allowed) {
        return rateLimitExceededResponse(request, env, rl.retryAfterSec);
      }
    }

    // 3. REST API Routes (Auth, Economy Sync, Telemetry, Leaderboard, Health)
    if (url.pathname === '/api/health') {
      return jsonResponse(request, env, { ok: true, runtime: 'cloudflare-worker' });
    }
    if (url.pathname === '/api/auth/register' && request.method === 'POST') {
      return handleRegister(request, env);
    }
    if (url.pathname === '/api/auth/login' && request.method === 'POST') {
      return handleLogin(request, env);
    }
    if (url.pathname === '/api/auth/google' && request.method === 'POST') {
      return handleGoogleAuth(request, env);
    }
    if (url.pathname === '/api/auth/guest' && (request.method === 'POST' || request.method === 'GET')) {
      return handleGuest(request, env);
    }
    if (url.pathname === '/api/auth/link' && request.method === 'POST') {
      return handleLinkAccount(request, env);
    }
    if (url.pathname === '/api/auth/me' && request.method === 'GET') {
      return handleAuthMe(request, env);
    }
    if (url.pathname === '/api/auth/progress' && request.method === 'POST') {
      return handleAuthProgress(request, env);
    }
    if (url.pathname === '/api/economy/sync-local' && request.method === 'POST') {
      return handleLocalEconomySync(request, env);
    }
    if (url.pathname === '/api/match/telemetry' && request.method === 'POST') {
      return handleMatchTelemetry(request, env);
    }
    if (url.pathname === '/api/leaderboard' && request.method === 'GET') {
      return handleLeaderboard(request, env);
    }

    // 4. Native WebSocket Upgrade Requests
    if (isWsUpgrade) {
      const token = extractBearerToken(request);
      const claims = await verifyJwt(token, getJwtSecret(env), env);
      if (!claims) {
        return jsonResponse(request, env, { error: 'Unauthorized: Invalid or missing JWT' }, 401);
      }

      if (url.pathname === '/ws/wallet') {
        return handleWalletWebSocket(env, claims);
      }

      if (url.pathname === '/ws/matchmaker') {
        const matchmakerId = env.MATCHMAKER.idFromName('global-matchmaker');
        const stub = env.MATCHMAKER.get(matchmakerId);
        const forwardedHeaders = new Headers(request.headers);
        forwardedHeaders.set('X-User-Id', claims._id);
        forwardedHeaders.set('X-Username', claims.username);
        const res = await stub.fetch(new Request(request.url, { headers: forwardedHeaders }));
        return applySecurityHeadersToResponse(res, request, env);
      }

      if (url.pathname.startsWith('/ws/room/')) {
        const rawRoomId = decodeURIComponent(url.pathname.slice('/ws/room/'.length)).trim();
        const roomCode = normalizeAndValidateRoomCode(rawRoomId);
        if (!roomCode) {
          return jsonResponse(
            request,
            env,
            { error: 'Invalid room code. Must be 4 to 8 uppercase alphanumeric characters.' },
            400
          );
        }
        const hashedKey = await deriveHashedRoomKey(roomCode, env);
        const roomObjId = env.GAME_ROOM.idFromName(hashedKey);
        const stub = env.GAME_ROOM.get(roomObjId);
        const forwardedHeaders = new Headers(request.headers);
        forwardedHeaders.set('X-User-Id', claims._id);
        forwardedHeaders.set('X-Username', claims.username);
        forwardedHeaders.set('X-Room-Id', roomCode);
        forwardedHeaders.set('X-Room-Key-Hash', hashedKey);
        const res = await stub.fetch(new Request(request.url, { headers: forwardedHeaders }));
        return applySecurityHeadersToResponse(res, request, env);
      }
    }

    return jsonResponse(request, env, { error: 'Not Found' }, 404);
  },
};

// ============================================================================
// DURABLE OBJECT 1: DEDICATED MATCHMAKER DO
// Manages the global matchmaking queue and passworded custom rooms, then
// initializes an isolated GameRoomDO and notifies both players.
// ============================================================================
interface QueuedPlayer {
  socket: WorkerWebSocket;
  userId: string;
  username: string;
  characterId: string;
  ballType: string;
  preselectedCharacter: boolean;
  arena: string;
  startingHealth: number;
}

interface CustomLobbyEntry {
  roomId: string;
  password: string;
  host: QueuedPlayer;
  createdAt: number;
  lastActivityAt: number;
}

export class MatchmakerDO {
  private env: Env;
  private waitingQueue: QueuedPlayer[] = [];
  private customRooms = new Map<string, CustomLobbyEntry>();

  constructor(_state: WorkerDurableObjectState, env: Env) {
    this.env = env;
  }

  private pruneStaleCustomRooms(): void {
    const now = Date.now();
    for (const [roomId, lobby] of this.customRooms.entries()) {
      const inactive = now - lobby.lastActivityAt > ROOM_INACTIVITY_TTL_MS;
      const disconnected = lobby.host.socket.readyState !== 1;
      if (inactive || disconnected) {
        if (!disconnected && inactive) {
          sendWs(lobby.host.socket, 'lobby_error', 'Lobby expired due to 5 minutes of inactivity');
        }
        this.customRooms.delete(roomId);
      }
    }
  }

  async fetch(request: Request): Promise<Response> {
    if (request.headers.get('Upgrade')?.toLowerCase() !== 'websocket') {
      return new Response('Expected WebSocket upgrade', { status: 426 });
    }

    this.pruneStaleCustomRooms();

    const url = new URL(request.url);
    const userId = request.headers.get('X-User-Id') || '';
    const jwtUsername = request.headers.get('X-Username') || 'Fighter';
    const queryUsername = (url.searchParams.get('username') || jwtUsername).trim().slice(0, 12) || 'Fighter';
    const initialChar = (
      url.searchParams.get('characterId') ||
      url.searchParams.get('ballType') ||
      'cyberstriker'
    ).trim();
    const initialArena = (url.searchParams.get('arena') || '').trim();
    const initialHp = clamp(Number(url.searchParams.get('startingHealth')) || 100, 50, 200);
    const customOnly = url.searchParams.get('customLobby') === 'true';
    const awaitJoinQueue = url.searchParams.get('awaitJoinQueue') === 'true';

    const pair = createWebSocketPair();
    const client = pair[0];
    const server = pair[1];
    server.accept();

    const player: QueuedPlayer = {
      socket: server,
      userId,
      username: queryUsername,
      characterId: initialChar,
      ballType: initialChar,
      preselectedCharacter: url.searchParams.has('characterId'),
      arena: initialArena,
      startingHealth: initialHp,
    };

    if (!customOnly && !awaitJoinQueue) {
      this.enqueuePlayer(player);
    }

    server.addEventListener('message', (event: MessageEvent) => {
      void this.handleMessage(player, event.data);
    });

    server.addEventListener('close', () => {
      this.removePlayer(player);
    });

    server.addEventListener('error', () => {
      this.removePlayer(player);
    });

    return new Response(null, {
      status: 101,
      headers: BASE_SECURITY_HEADERS,
      webSocket: client,
    } as ResponseInit & { webSocket: WebSocket });
  }

  private removePlayer(player: QueuedPlayer): void {
    this.waitingQueue = this.waitingQueue.filter(
      (p) => p.socket !== player.socket && p.socket.readyState === 1
    );
    for (const [roomId, lobby] of this.customRooms.entries()) {
      if (lobby.host.socket === player.socket) {
        this.customRooms.delete(roomId);
      }
    }
  }

  private enqueuePlayer(player: QueuedPlayer): void {
    this.pruneStaleCustomRooms();
    this.waitingQueue = this.waitingQueue.filter(
      (p) => p.socket.readyState === 1 && p.userId !== player.userId
    );
    this.waitingQueue.push(player);

    if (this.waitingQueue.length < 2) {
      sendWs(player.socket, 'waiting_for_opponent', {
        status: 'waiting',
        queuePosition: this.waitingQueue.length,
        characterId: player.characterId,
      });
      return;
    }

    void this.tryPairWaitingPlayers();
  }

  private async tryPairWaitingPlayers(): Promise<void> {
    this.waitingQueue = this.waitingQueue.filter((p) => p.socket.readyState === 1);
    while (this.waitingQueue.length >= 2) {
      const p1 = this.waitingQueue.shift();
      const p2 = this.waitingQueue.shift();
      if (!p1 || !p2 || p1.socket.readyState !== 1 || p2.socket.readyState !== 1) {
        if (p1 && p1.socket.readyState === 1) this.waitingQueue.unshift(p1);
        if (p2 && p2.socket.readyState === 1) this.waitingQueue.unshift(p2);
        break;
      }

      const roomId = this.generateUniqueRoomCode();
      await this.pairPlayersIntoGameRoom(roomId, p1, p2, false);
    }
  }

  private generateUniqueRoomCode(): string {
    let code = '';
    do {
      code = generateSecureRoomCode();
    } while (this.customRooms.has(code));
    return code;
  }

  private async pairPlayersIntoGameRoom(
    roomId: string,
    p1: QueuedPlayer,
    p2: QueuedPlayer,
    isCustomLobby: boolean
  ): Promise<void> {
    const preselectedCharacters = Boolean(p1.preselectedCharacter && p2.preselectedCharacter);
    const matchId = crypto.randomUUID();
    const matchSeed = hashWorkerSeed(`${roomId}:${matchId}:${Date.now()}`);
    const seedRng = createWorkerSeededRng(matchSeed);
    const initialObstacleVariant = Math.floor(seedRng() * WORKER_ARENA_LAYOUT_COUNT);
    // Deterministic authoritative arena selection from all 10 supported arenas
    const authoritativeArenaId = pickAuthoritativeArena(
      matchSeed,
      isCustomLobby ? p1.arena : null
    );
    const roomKeyHash = await deriveHashedRoomKey(roomId, this.env);

    // Register active online match in D1 for server-authoritative anti-cheat settlement
    await registerActiveMatchInD1(this.env.DB, {
      matchId,
      roomKeyHash,
      p1UserId: p1.userId,
      p2UserId: p2.userId,
      arenaId: authoritativeArenaId,
      matchSeed,
    });

    const stub = this.env.GAME_ROOM.get(this.env.GAME_ROOM.idFromName(roomKeyHash));
    await stub.fetch('https://internal/init', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        matchId,
        roomId,
        roomKeyHash,
        matchSeed,
        arena: authoritativeArenaId,
        startingHealth: p1.startingHealth || 100,
        preselectedCharacters,
        obstacleVariant: initialObstacleVariant,
        p1: {
          userId: p1.userId,
          username: p1.username,
          ballType: p1.ballType,
          characterId: p1.characterId,
        },
        p2: {
          userId: p2.userId,
          username: p2.username,
          ballType: p2.ballType,
          characterId: p2.characterId,
        },
      }),
    });

    const shared = {
      matchId,
      room: roomId,
      roomId,
      arena: authoritativeArenaId,
      arenaId: authoritativeArenaId,
      matchSeed,
      startingHealth: p1.startingHealth || 100,
      skipDraft: preselectedCharacters,
      obstacleVariant: initialObstacleVariant,
      hearts: { p1: 3, p2: 3 },
      p1Username: p1.username,
      p2Username: p2.username,
      p1Character: p1.characterId,
      p2Character: p2.characterId,
      p1Info: {
        name: p1.username,
        username: p1.username,
        ballType: p1.ballType,
        characterId: p1.characterId,
      },
      p2Info: {
        name: p2.username,
        username: p2.username,
        ballType: p2.ballType,
        characterId: p2.characterId,
      },
    };

    const p1Payload = {
      ...shared,
      role: 'Player 1',
      playerRole: 'p1',
      side: 'left',
      playerNumber: 1,
    };
    const p2Payload = {
      ...shared,
      role: 'Player 2',
      playerRole: 'p2',
      side: 'right',
      playerNumber: 2,
    };

    // Broadcast authoritative match_start + backward-compatible match_found
    sendWs(p1.socket, 'match_start', p1Payload);
    sendWs(p2.socket, 'match_start', p2Payload);
    sendWs(p1.socket, 'match_found', p1Payload);
    sendWs(p2.socket, 'match_found', p2Payload);
  }

  private async handleMessage(player: QueuedPlayer, raw: unknown): Promise<void> {
    this.pruneStaleCustomRooms();
    const check = validateWsFrame(raw, MATCHMAKER_WS_ALLOWED_COMMANDS);
    if (!check.ok) {
      this.removePlayer(player);
      try {
        player.socket.close(check.closeCode, check.reason);
      } catch {
        // Socket already closed
      }
      return;
    }
    const msg = check.msg;

    if (msg.type === 'ping_check') {
      sendWs(player.socket, 'pong_check', msg.payload, msg.requestId);
      return;
    }

    if (msg.type === 'JOIN_QUEUE' || msg.type === 'queue_join' || msg.type === 'join_match') {
      if (typeof msg.payload?.username === 'string' && msg.payload.username.trim()) {
        player.username = msg.payload.username.trim().slice(0, 12);
      }
      const incomingCharId =
        typeof msg.payload?.characterId === 'string' && msg.payload.characterId.trim()
          ? msg.payload.characterId.trim().slice(0, 32)
          : typeof msg.payload?.ballType === 'string' && msg.payload.ballType.trim()
          ? msg.payload.ballType.trim().slice(0, 32)
          : '';
      if (incomingCharId) {
        player.characterId = incomingCharId;
        player.ballType = incomingCharId;
      }
      if (msg.type === 'JOIN_QUEUE' || Boolean(msg.payload?.characterId)) {
        player.preselectedCharacter = true;
      }
      if (typeof msg.payload?.arena === 'string' && msg.payload.arena.trim()) {
        player.arena = msg.payload.arena.trim().slice(0, 32);
      }
      if (Number.isFinite(Number(msg.payload?.startingHealth))) {
        player.startingHealth = clamp(Number(msg.payload?.startingHealth), 50, 200);
      }
      this.enqueuePlayer(player);
      return;
    }

    if (msg.type === 'CANCEL_QUEUE' || msg.type === 'cancel_queue') {
      this.removePlayer(player);
      sendWs(player.socket, 'queue_cancelled', { status: 'cancelled' });
      return;
    }

    if (msg.type === 'create_custom_lobby') {
      const roomId = normalizeAndValidateRoomCode(msg.payload?.roomId);
      if (!roomId) {
        sendWs(player.socket, 'lobby_error', 'Room code must be 4-8 uppercase letters or numbers');
        return;
      }
      if (this.customRooms.has(roomId)) {
        sendWs(player.socket, 'lobby_error', 'Room name taken');
        return;
      }

      this.removePlayer(player);
      if (typeof msg.payload?.username === 'string' && msg.payload.username.trim()) {
        player.username = msg.payload.username.trim().slice(0, 12);
      }
      const incomingCharId =
        typeof msg.payload?.characterId === 'string' && msg.payload.characterId.trim()
          ? msg.payload.characterId.trim().slice(0, 32)
          : typeof msg.payload?.ballType === 'string' && msg.payload.ballType.trim()
          ? msg.payload.ballType.trim().slice(0, 32)
          : '';
      if (incomingCharId) {
        player.characterId = incomingCharId;
        player.ballType = incomingCharId;
      }
      player.preselectedCharacter = false;
      if (typeof msg.payload?.arena === 'string' && msg.payload.arena.trim()) {
        player.arena = msg.payload.arena.trim().slice(0, 32);
      }
      if (Number.isFinite(Number(msg.payload?.startingHealth))) {
        player.startingHealth = clamp(Number(msg.payload?.startingHealth), 50, 200);
      }

      const password = typeof msg.payload?.password === 'string' ? msg.payload.password.slice(0, 32) : '';
      const now = Date.now();
      this.customRooms.set(roomId, {
        roomId,
        password,
        host: player,
        createdAt: now,
        lastActivityAt: now,
      });
      sendWs(player.socket, 'lobby_created', { roomId });
      return;
    }

    if (msg.type === 'join_custom_lobby') {
      const roomId = normalizeAndValidateRoomCode(msg.payload?.roomId);
      if (!roomId) {
        sendWs(player.socket, 'lobby_error', 'Invalid room code format (4-8 A-Z/0-9)');
        return;
      }
      const lobby = this.customRooms.get(roomId);
      if (!lobby || lobby.host.socket.readyState !== 1) {
        if (lobby) this.customRooms.delete(roomId);
        sendWs(player.socket, 'lobby_error', 'Room not found');
        return;
      }

      const providedPassword = typeof msg.payload?.password === 'string' ? msg.payload.password.slice(0, 32) : '';
      if (lobby.password !== providedPassword) {
        sendWs(player.socket, 'lobby_error', 'Incorrect password');
        return;
      }

      if (typeof msg.payload?.username === 'string' && msg.payload.username.trim()) {
        player.username = msg.payload.username.trim().slice(0, 12);
      }
      const incomingCharId =
        typeof msg.payload?.characterId === 'string' && msg.payload.characterId.trim()
          ? msg.payload.characterId.trim().slice(0, 32)
          : typeof msg.payload?.ballType === 'string' && msg.payload.ballType.trim()
          ? msg.payload.ballType.trim().slice(0, 32)
          : '';
      if (incomingCharId) {
        player.characterId = incomingCharId;
        player.ballType = incomingCharId;
      }
      player.preselectedCharacter = false;

      this.customRooms.delete(roomId);
      this.waitingQueue = this.waitingQueue.filter(
        (p) => p.socket !== player.socket && p.socket !== lobby.host.socket
      );
      await this.pairPlayersIntoGameRoom(roomId, lobby.host, player, true);
    }
  }
}

// ============================================================================
// DURABLE OBJECT 2: AUTHORITATIVE GAME ROOM DO (30Hz Physics + Active Abilities)
// ============================================================================
interface WorkerCharacterAttr {
  mass: number;
  restitution: number;
  speedMultiplier: number;
  launchSpeedMult: number;
  floorFrictionBonus: number;
  wallRestitutionBonus: number;
  magnusMult: number;
  spinTransferMult: number;
  staggerResistMult: number;
  directKnockbackMult: number;
  kineticHeatMult: number;
  abilityName: string;
  abilityCooldownMs: number;
  abilityDurationMs: number;
}

const WORKER_CHARACTER_ATTRIBUTES: Record<string, WorkerCharacterAttr> = {
  cyberstriker: {
    mass: 32,
    restitution: 0.96,
    speedMultiplier: 1.06,
    launchSpeedMult: 1.04,
    floorFrictionBonus: 0,
    wallRestitutionBonus: 0,
    magnusMult: 1.08,
    spinTransferMult: 1.52,
    staggerResistMult: 1.0,
    directKnockbackMult: 1.0,
    kineticHeatMult: 1.05,
    abilityName: 'Cyber Slash',
    abilityCooldownMs: 2500,
    abilityDurationMs: 1800,
  },
  moltenbrawler: {
    mass: 40,
    restitution: 0.91,
    speedMultiplier: 0.92,
    launchSpeedMult: 0.90,
    floorFrictionBonus: -0.0005,
    wallRestitutionBonus: -0.02,
    magnusMult: 0.85,
    spinTransferMult: 0.90,
    staggerResistMult: 0.42,
    directKnockbackMult: 1.26,
    kineticHeatMult: 0.95,
    abilityName: 'Magma Eruption',
    abilityCooldownMs: 3200,
    abilityDurationMs: 4200,
  },
  voidphantom: {
    mass: 28,
    restitution: 0.97,
    speedMultiplier: 1.04,
    launchSpeedMult: 1.03,
    floorFrictionBonus: 0.0023,
    wallRestitutionBonus: 0.01,
    magnusMult: 1.48,
    spinTransferMult: 1.15,
    staggerResistMult: 1.05,
    directKnockbackMult: 0.94,
    kineticHeatMult: 1.0,
    abilityName: 'Phase Shift',
    abilityCooldownMs: 4800,
    abilityDurationMs: 1400,
  },
  teslaspark: {
    mass: 28,
    restitution: 1.0,
    speedMultiplier: 1.14,
    launchSpeedMult: 1.14,
    floorFrictionBonus: 0.0005,
    wallRestitutionBonus: 0.065,
    magnusMult: 1.05,
    spinTransferMult: 1.10,
    staggerResistMult: 1.08,
    directKnockbackMult: 0.96,
    kineticHeatMult: 1.48,
    abilityName: 'Chain Lightning',
    abilityCooldownMs: 2800,
    abilityDurationMs: 450,
  },
};

function getWorkerCharacterAttr(ballType?: string): WorkerCharacterAttr | null {
  if (!ballType) return null;
  return WORKER_CHARACTER_ATTRIBUTES[ballType] || null;
}

interface RoomBallPhysics {
  x: number;
  y: number;
  vx: number;
  vy: number;
  angularVelocity: number;
  radius: number;
  mass: number;
  baseMass: number;
  restitution: number;
  characterId: string;
  ballType?: string;
  speedMultiplier: number;
  health: number;
  maxHealth: number;
  hitbox: number;
  parryActive: boolean;
  dodgeActive: boolean;
  phaseActive?: boolean;
  clientPhaseActive?: boolean;
  phaseUntil?: number;
  stunUntil?: number;
  staggerUntil?: number;
  boostUntil?: number;
  magmaSlowUntil?: number;
  chainCooldownUntil?: number;
  slashCooldownUntil?: number;
  abilityCooldownMs: number;
  abilityNextReadyAt: number;
  abilityActiveUntil: number;
  isDead: boolean;
  launchAngle: number;
  launchSpin?: number;
  launchLocked: boolean;
  hasPerfectLaunch?: boolean;
  abilityProgress?: number;
  abilityRemaining?: number;
  abilityActive?: boolean;
  abilityStatusText?: string;
}

const WORKER_ARENA_CORNER_RADIUS = 58;
const WORKER_MAGNUS_COEFFICIENT = 0.0046;
const WORKER_SPIN_DRAG_PER_STEP = 0.9962;
const WORKER_SPIN_TRANSFER_RATIO = 0.34;
const WORKER_SPIN_TANGENTIAL_KICK = 0.12;
const WORKER_BALL_SURFACE_FRICTION = 0.22;

function hashWorkerSeed(input: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0) || 1;
}

function deriveWorkerRoundSeed(matchSeed: number, roundNumber: number): number {
  let x = ((matchSeed >>> 0) ^ Math.imul((roundNumber | 0) + 1, 0x9e3779b1)) >>> 0;
  x = Math.imul(x ^ (x >>> 16), 0x85ebca6b) >>> 0;
  x = Math.imul(x ^ (x >>> 13), 0xc2b2ae35) >>> 0;
  return ((x ^ (x >>> 16)) >>> 0) || 1;
}

function createWorkerSeededRng(seed: number): () => number {
  let state = (seed >>> 0) || 0x9e3779b9;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function getCharacterPhysicsMass(ballType?: string): number {
  const attr = getWorkerCharacterAttr(ballType);
  return attr ? attr.mass : BALL_MASS;
}

function getCharacterRestitution(ballType?: string): number {
  const attr = getWorkerCharacterAttr(ballType);
  return attr ? attr.restitution : 0.96;
}

function getCharacterSpeedMultiplier(ballType?: string): number {
  const attr = getWorkerCharacterAttr(ballType);
  return attr ? attr.speedMultiplier : 1.0;
}

function computeWorkerSweptCircleTOI(
  p1x: number,
  p1y: number,
  d1x: number,
  d1y: number,
  r1: number,
  p2x: number,
  p2y: number,
  d2x: number,
  d2y: number,
  r2: number
): number | null {
  const rx = p2x - p1x;
  const ry = p2y - p1y;
  const minDist = r1 + r2;
  const c = rx * rx + ry * ry - minDist * minDist;
  if (c <= 0) return 0;

  const rvx = d2x - d1x;
  const rvy = d2y - d1y;
  const a = rvx * rvx + rvy * rvy;
  if (a <= 1e-8) return null;

  const b = rx * rvx + ry * rvy;
  if (b >= 0) return null;

  const discriminant = b * b - a * c;
  if (discriminant < 0) return null;

  const t = (-b - Math.sqrt(discriminant)) / a;
  return t >= 0 && t <= 1 ? t : null;
}

function resolveWorkerElasticBallCollision(
  b1: RoomBallPhysics,
  b2: RoomBallPhysics,
  b1Immobile: boolean,
  b2Immobile: boolean,
  restitutionBoost: number = 0
): { collided: boolean; nx: number; ny: number; relativeImpactSpeed: number } {
  let dx = b2.x - b1.x;
  let dy = b2.y - b1.y;
  let dist = Math.hypot(dx, dy);
  const minDist = b1.radius + b2.radius;

  if (dist >= minDist) {
    return { collided: false, nx: 1, ny: 0, relativeImpactSpeed: 0 };
  }

  if (dist < 1e-4) {
    dx = 1;
    dy = 0;
    dist = 1;
  }

  const nx = dx / dist;
  const ny = dy / dist;

  const invMass1 = b1Immobile ? 0 : 1 / Math.max(1, b1.mass);
  const invMass2 = b2Immobile ? 0 : 1 / Math.max(1, b2.mass);
  const totalInvMass = invMass1 + invMass2;

  const overlap = minDist - dist;
  if (overlap > 0 && totalInvMass > 0) {
    const correction = overlap + 0.01;
    b1.x -= nx * correction * (invMass1 / totalInvMass);
    b1.y -= ny * correction * (invMass1 / totalInvMass);
    b2.x += nx * correction * (invMass2 / totalInvMass);
    b2.y += ny * correction * (invMass2 / totalInvMass);
  }

  const v1x = b1Immobile ? 0 : b1.vx;
  const v1y = b1Immobile ? 0 : b1.vy;
  const v2x = b2Immobile ? 0 : b2.vx;
  const v2y = b2Immobile ? 0 : b2.vy;
  const rvx = v1x - v2x;
  const rvy = v1y - v2y;
  const vRelNormal = rvx * nx + rvy * ny;
  const relativeImpactSpeed = Math.hypot(rvx, rvy);

  if (vRelNormal <= 0 || totalInvMass <= 0) {
    return { collided: false, nx, ny, relativeImpactSpeed };
  }

  const tx = -ny;
  const ty = nx;
  const vRelTangent = rvx * tx + rvy * ty;
  const normalRatio = relativeImpactSpeed > 1e-4 ? clamp(vRelNormal / relativeImpactSpeed, 0, 1) : 1;
  const isGlancing = normalRatio < 0.56 && Math.abs(vRelTangent) > 2.2;
  const a1 = getWorkerCharacterAttr(b1.ballType);
  const a2 = getWorkerCharacterAttr(b2.ballType);

  const e = clamp((b1.restitution + b2.restitution) * 0.5 + restitutionBoost, 0.72, 1.16);
  const j = ((1 + e) * vRelNormal) / totalInvMass;
  const b1Kb = !isGlancing ? (a1?.directKnockbackMult ?? 1.0) : 1.0;
  const b2Kb = !isGlancing ? (a2?.directKnockbackMult ?? 1.0) : 1.0;

  if (!b1Immobile) {
    b1.vx -= j * b2Kb * invMass1 * nx;
    b1.vy -= j * b2Kb * invMass1 * ny;
  }
  if (!b2Immobile) {
    b2.vx += j * b1Kb * invMass2 * nx;
    b2.vy += j * b1Kb * invMass2 * ny;
  }

  // Oblique tangential friction & spin transfer matching client physics
  const spinSurfaceSlip = ((b1.angularVelocity || 0) * b1.radius + (b2.angularVelocity || 0) * b2.radius) * 0.014;
  const totalTangentialSlip = vRelTangent + spinSurfaceSlip;
  if (Math.abs(totalTangentialSlip) > 0.15) {
    const pairSpinMult = Math.max(a1?.spinTransferMult ?? 1.0, a2?.spinTransferMult ?? 1.0);
    const glanceKick = isGlancing ? 1.45 : 1.0;
    const maxTangentImpulse = j * WORKER_BALL_SURFACE_FRICTION * (isGlancing ? 1.12 : 1.0);
    const rawTangentImpulse = (-totalTangentialSlip / totalInvMass) * clamp(WORKER_SPIN_TANGENTIAL_KICK * 3.2 * pairSpinMult, 0, 1.45);
    const jt = clamp(rawTangentImpulse, -maxTangentImpulse, maxTangentImpulse);
    if (!b1Immobile) {
      b1.vx += jt * invMass1 * tx;
      b1.vy += jt * invMass1 * ty;
    }
    if (!b2Immobile) {
      b2.vx -= jt * invMass2 * tx;
      b2.vy -= jt * invMass2 * ty;
    }
    const transferRatio = clamp(WORKER_SPIN_TRANSFER_RATIO * pairSpinMult * (isGlancing ? 1.18 : 1.0), 0, 0.88);
    const prevOmega1 = b1.angularVelocity || 0;
    const prevOmega2 = b2.angularVelocity || 0;
    const rollTorque = clamp(vRelTangent * 0.22 * glanceKick * pairSpinMult, -18, 18);
    if (!b1Immobile) {
      b1.angularVelocity = clamp(
        prevOmega1 * (1 - transferRatio * 0.45) - prevOmega2 * transferRatio + rollTorque * (invMass1 / totalInvMass),
        -36,
        36
      );
    }
    if (!b2Immobile) {
      b2.angularVelocity = clamp(
        prevOmega2 * (1 - transferRatio * 0.45) - prevOmega1 * transferRatio - rollTorque * (invMass2 / totalInvMass),
        -36,
        36
      );
    }
  }

  return { collided: true, nx, ny, relativeImpactSpeed };
}

const WORKER_SUDDEN_DEATH_START_SEC = 20.0;
const WORKER_SUDDEN_DEATH_SHRINK_RATE = 14.0;
const WORKER_SUDDEN_DEATH_MIN_SIZE = 270;
const WORKER_DAMAGE_SINGLE_HIT_CAP = 26;

interface WorkerArenaBounds {
  innerLeft: number;
  innerRight: number;
  innerTop: number;
  innerBottom: number;
}

function computeWorkerContractedBounds(roundTimer: number): {
  bounds: WorkerArenaBounds;
  insetPx: number;
} {
  const baseW = ARENA_INNER_RIGHT - ARENA_INNER_LEFT;
  const baseH = ARENA_INNER_BOTTOM - ARENA_INNER_TOP;
  const maxInset = Math.max(0, (Math.min(baseW, baseH) - WORKER_SUDDEN_DEATH_MIN_SIZE) * 0.5);
  const insetPx =
    roundTimer > WORKER_SUDDEN_DEATH_START_SEC
      ? clamp((roundTimer - WORKER_SUDDEN_DEATH_START_SEC) * WORKER_SUDDEN_DEATH_SHRINK_RATE, 0, maxInset)
      : 0;
  return {
    insetPx,
    bounds: {
      innerLeft: ARENA_INNER_LEFT + insetPx,
      innerRight: ARENA_INNER_RIGHT - insetPx,
      innerTop: ARENA_INNER_TOP + insetPx,
      innerBottom: ARENA_INNER_BOTTOM - insetPx,
    },
  };
}

function sanitizeWorkerBall(b: RoomBallPhysics, bounds: WorkerArenaBounds): void {
  const cx = (bounds.innerLeft + bounds.innerRight) * 0.5;
  const cy = (bounds.innerTop + bounds.innerBottom) * 0.5;
  if (!Number.isFinite(b.radius) || b.radius <= 4) b.radius = BALL_RADIUS;
  if (!Number.isFinite(b.mass) || b.mass <= 0.5) b.mass = BALL_MASS;
  if (!Number.isFinite(b.x) || !Number.isFinite(b.y)) {
    b.x = cx;
    b.y = cy;
  }
  if (!Number.isFinite(b.vx) || !Number.isFinite(b.vy)) {
    b.vx = 0;
    b.vy = 0;
  }
  if (!Number.isFinite(b.angularVelocity)) b.angularVelocity = 0;
  const spd = Math.hypot(b.vx, b.vy);
  if (spd > 56) {
    b.vx = (b.vx / spd) * 56;
    b.vy = (b.vy / spd) * 56;
  }
  const minX = Math.min(cx, bounds.innerLeft + b.radius);
  const maxX = Math.max(cx, bounds.innerRight - b.radius);
  const minY = Math.min(cy, bounds.innerTop + b.radius);
  const maxY = Math.max(cy, bounds.innerBottom - b.radius);
  if (b.x < minX) {
    b.x = minX;
    if (b.vx < 0) b.vx = Math.abs(b.vx) * 0.9;
  } else if (b.x > maxX) {
    b.x = maxX;
    if (b.vx > 0) b.vx = -Math.abs(b.vx) * 0.9;
  }
  if (b.y < minY) {
    b.y = minY;
    if (b.vy < 0) b.vy = Math.abs(b.vy) * 0.9;
  } else if (b.y > maxY) {
    b.y = maxY;
    if (b.vy > 0) b.vy = -Math.abs(b.vy) * 0.9;
  }
}

function resolveWorkerRoundedCorner(
  b: RoomBallPhysics,
  wallRestitution: number,
  wallTangentialFriction: number,
  bounds: WorkerArenaBounds
): boolean {
  const maxCorner = Math.min(
    (bounds.innerRight - bounds.innerLeft) * 0.32,
    (bounds.innerBottom - bounds.innerTop) * 0.32
  );
  const effectiveCornerR = clamp(WORKER_ARENA_CORNER_RADIUS, 0, maxCorner);
  const innerArcR = effectiveCornerR - b.radius;
  if (innerArcR <= 2) return false;
  const leftCx = bounds.innerLeft + effectiveCornerR;
  const rightCx = bounds.innerRight - effectiveCornerR;
  const topCy = bounds.innerTop + effectiveCornerR;
  const bottomCy = bounds.innerBottom - effectiveCornerR;

  let cornerCx: number | null = null;
  let cornerCy: number | null = null;
  if (b.x < leftCx && b.y < topCy) {
    cornerCx = leftCx;
    cornerCy = topCy;
  } else if (b.x > rightCx && b.y < topCy) {
    cornerCx = rightCx;
    cornerCy = topCy;
  } else if (b.x < leftCx && b.y > bottomCy) {
    cornerCx = leftCx;
    cornerCy = bottomCy;
  } else if (b.x > rightCx && b.y > bottomCy) {
    cornerCx = rightCx;
    cornerCy = bottomCy;
  }
  if (cornerCx === null || cornerCy === null) return false;

  const ox = b.x - cornerCx;
  const oy = b.y - cornerCy;
  const dist = Math.hypot(ox, oy);
  if (dist <= innerArcR || dist < 1e-4) return false;

  const outX = ox / dist;
  const outY = oy / dist;
  const nx = -outX;
  const ny = -outY;
  b.x = cornerCx + outX * innerArcR;
  b.y = cornerCy + outY * innerArcR;

  const preSpeed = Math.hypot(b.vx, b.vy);
  const vDotN = b.vx * nx + b.vy * ny;
  if (vDotN < 0) {
    const tx = -ny;
    const ty = nx;
    const vDotT = b.vx * tx + b.vy * ty;
    const impactNormalSpeed = -vDotN;
    const absVt = Math.abs(vDotT);
    const isShallowCarve = absVt > 2.2 && impactNormalSpeed < absVt * 0.68;

    let newVn: number;
    let newVt: number;
    if (isShallowCarve) {
      const tangentSign = vDotT >= 0 ? 1 : -1;
      const targetSpeed = preSpeed * clamp(Math.max(0.996, Math.min(1.03, wallRestitution)), 0.992, 1.035);
      newVn = Math.min(impactNormalSpeed * wallRestitution, Math.max(1.15, impactNormalSpeed * 0.52 + preSpeed * 0.14));
      newVt = tangentSign * Math.sqrt(Math.max(0, targetSpeed * targetSpeed - newVn * newVn));
    } else {
      newVn = impactNormalSpeed * wallRestitution;
      newVt = vDotT * Math.min(0.999, wallTangentialFriction + 0.008);
      const postSpeed = Math.hypot(newVn, newVt);
      const minConservedSpeed = preSpeed * clamp(wallRestitution, 0.88, 1.02);
      if (postSpeed > 0.05 && postSpeed < minConservedSpeed) {
        const boost = minConservedSpeed / postSpeed;
        newVn *= boost;
        newVt *= boost;
      }
    }

    b.vx = nx * newVn + tx * newVt;
    b.vy = ny * newVn + ty * newVt;
    b.angularVelocity = clamp((newVt / Math.max(20, b.radius)) * 18, -34, 34);
    return true;
  }
  return false;
}

function advanceWorkerBallWithSweptWalls(
  b: RoomBallPhysics,
  subStepScale: number,
  wallRestitution: number,
  wallTangentialFriction: number,
  isPhaseShift: boolean,
  isImmobile: boolean,
  bounds: WorkerArenaBounds
): void {
  if (b.isDead || isImmobile || subStepScale <= 0) return;

  const minX = bounds.innerLeft + b.radius;
  const maxX = bounds.innerRight - b.radius;
  const minY = bounds.innerTop + b.radius;
  const maxY = bounds.innerBottom - b.radius;

  if (isPhaseShift) {
    b.x += b.vx * subStepScale;
    b.y += b.vy * subStepScale;
    if (b.x + b.radius < bounds.innerLeft && b.vx < 0) b.x = maxX;
    else if (b.x - b.radius > bounds.innerRight && b.vx > 0) b.x = minX;
    if (b.y + b.radius < bounds.innerTop && b.vy < 0) b.y = maxY;
    else if (b.y - b.radius > bounds.innerBottom && b.vy > 0) b.y = minY;
    return;
  }

  let remainingFraction = 1.0;
  for (let iter = 0; iter < 2 && remainingFraction > 1e-4; iter++) {
    const dx = b.vx * subStepScale * remainingFraction;
    const dy = b.vy * subStepScale * remainingFraction;

    let earliestT = 1.0;
    let hitAxis: 'left' | 'right' | 'top' | 'bottom' | null = null;

    if (dx < -1e-6 && b.x + dx < minX) {
      const t = Math.max(0, (minX - b.x) / dx);
      if (t < earliestT) {
        earliestT = t;
        hitAxis = 'left';
      }
    } else if (dx > 1e-6 && b.x + dx > maxX) {
      const t = Math.max(0, (maxX - b.x) / dx);
      if (t < earliestT) {
        earliestT = t;
        hitAxis = 'right';
      }
    }

    if (dy < -1e-6 && b.y + dy < minY) {
      const t = Math.max(0, (minY - b.y) / dy);
      if (t < earliestT) {
        earliestT = t;
        hitAxis = 'top';
      }
    } else if (dy > 1e-6 && b.y + dy > maxY) {
      const t = Math.max(0, (maxY - b.y) / dy);
      if (t < earliestT) {
        earliestT = t;
        hitAxis = 'bottom';
      }
    }

    b.x += dx * earliestT;
    b.y += dy * earliestT;

    if (resolveWorkerRoundedCorner(b, wallRestitution, wallTangentialFriction, bounds)) {
      remainingFraction *= Math.max(0, 1 - earliestT * 0.85);
      continue;
    }

    if (!hitAxis) break;

    if (hitAxis === 'left' || hitAxis === 'right') {
      b.x = hitAxis === 'left' ? minX : maxX;
      b.vx = (hitAxis === 'left' ? Math.abs(b.vx) : -Math.abs(b.vx)) * wallRestitution;
      b.vy *= wallTangentialFriction;
      if (Math.abs(b.vy) < 0.4) {
        b.vy += (b.y < (minY + maxY) * 0.5 ? 1 : -1) * 0.65;
      }
      b.angularVelocity = clamp((b.vy / Math.max(20, b.radius)) * 18, -32, 32);
    } else {
      b.y = hitAxis === 'top' ? minY : maxY;
      b.vy = (hitAxis === 'top' ? Math.abs(b.vy) : -Math.abs(b.vy)) * wallRestitution;
      b.vx *= wallTangentialFriction;
      if (Math.abs(b.vx) < 0.4) {
        b.vx += (b.x < (minX + maxX) * 0.5 ? 1 : -1) * 0.65;
      }
      b.angularVelocity = clamp((-b.vx / Math.max(20, b.radius)) * 18, -32, 32);
    }

    remainingFraction *= 1 - earliestT;
  }

  // Hard invariant clamp
  if (b.x < minX) {
    b.x = minX;
    if (b.vx < 0) b.vx = Math.abs(b.vx) * wallRestitution;
  } else if (b.x > maxX) {
    b.x = maxX;
    if (b.vx > 0) b.vx = -Math.abs(b.vx) * wallRestitution;
  }
  if (b.y < minY) {
    b.y = minY;
    if (b.vy < 0) b.vy = Math.abs(b.vy) * wallRestitution;
  } else if (b.y > maxY) {
    b.y = maxY;
    if (b.vy > 0) b.vy = -Math.abs(b.vy) * wallRestitution;
  }
  resolveWorkerRoundedCorner(b, wallRestitution, wallTangentialFriction, bounds);
}

interface RoomPlayerSlot {
  side: 'p1' | 'p2';
  role: 'Player 1' | 'Player 2';
  userId: string;
  username: string;
  characterId: string;
  ballType: string;
  socket: WorkerWebSocket | null;
  readyForRematch: boolean;
  ball: RoomBallPhysics;
}

interface WorkerPinballBumper {
  id: string;
  x: number;
  y: number;
  radius: number;
  restitution: number;
  minBounceSpeed: number;
  flashTimer: number;
}

interface WorkerSpeedPad {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
  dirX: number;
  dirY: number;
  boostMultiplier: number;
  minExitSpeed: number;
  flashTimer: number;
  cooldownLeftP1: number;
  cooldownLeftP2: number;
}

const WORKER_ARENA_LAYOUT_COUNT = 5;

interface WorkerRoundObstacles {
  variant: number;
  presetName: string;
  bumpers: WorkerPinballBumper[];
  bumper: WorkerPinballBumper | null;
  speedPads: WorkerSpeedPad[];
  p1Spawn: { x: number; y: number };
  p2Spawn: { x: number; y: number };
}

function generateWorkerRoundObstacles(variantOverride?: number): WorkerRoundObstacles {
  const w = ARENA_INNER_RIGHT - ARENA_INNER_LEFT;
  const cx = (ARENA_INNER_LEFT + ARENA_INNER_RIGHT) * 0.5;
  const cy = (ARENA_INNER_TOP + ARENA_INNER_BOTTOM) * 0.5;
  const variant =
    typeof variantOverride === 'number'
      ? Math.abs(Math.floor(variantOverride)) % WORKER_ARENA_LAYOUT_COUNT
      : Math.floor(Math.random() * WORKER_ARENA_LAYOUT_COUNT);

  const makeBumper = (id: string, x: number, y: number, radius: number = 30): WorkerPinballBumper => ({
    id,
    x,
    y,
    radius,
    restitution: 1.32,
    minBounceSpeed: 15.2,
    flashTimer: 0,
  });

  const makePad = (
    id: string,
    x: number,
    y: number,
    width: number,
    height: number,
    dirX: number,
    dirY: number,
    boostMultiplier: number = 1.48,
    minExitSpeed: number = 22.5
  ): WorkerSpeedPad => ({
    id,
    x,
    y,
    width,
    height,
    dirX,
    dirY,
    boostMultiplier,
    minExitSpeed,
    flashTimer: 0,
    cooldownLeftP1: 0,
    cooldownLeftP2: 0,
  });

  let presetName = 'CENTER BUMPER';
  let bumpers: WorkerPinballBumper[] = [];
  let speedPads: WorkerSpeedPad[] = [];
  let p1Spawn = { x: ARENA_INNER_LEFT + w * 0.22, y: cy };
  let p2Spawn = { x: ARENA_INNER_LEFT + w * 0.78, y: cy };

  if (variant === 0) {
    presetName = 'CENTER BUMPER';
    bumpers = [makeBumper('bumper_center', cx, cy, 31)];
    speedPads = [
      makePad('pad_top', cx, cy - 178, 134, 46, 1, 0, 1.48, 22.5),
      makePad('pad_bottom', cx, cy + 178, 134, 46, -1, 0, 1.48, 22.5),
    ];
  } else if (variant === 1) {
    presetName = 'DUAL OFFSET BUMPERS';
    bumpers = [
      makeBumper('bumper_north', cx, cy - 115, 27),
      makeBumper('bumper_south', cx, cy + 115, 27),
    ];
    speedPads = [
      makePad('pad_west_flank', cx - 195, cy, 46, 124, 0, -1, 1.48, 22.8),
      makePad('pad_east_flank', cx + 195, cy, 46, 124, 0, 1, 1.48, 22.8),
    ];
  } else if (variant === 2) {
    presetName = 'SIDE SPEED LANES';
    bumpers = [makeBumper('bumper_slalom', cx, cy, 29)];
    speedPads = [
      makePad('pad_top_rail', cx, cy - 198, 178, 44, 1, 0, 1.54, 23.8),
      makePad('pad_bottom_rail', cx, cy + 198, 178, 44, -1, 0, 1.54, 23.8),
    ];
    p1Spawn = { x: ARENA_INNER_LEFT + w * 0.22, y: cy - 68 };
    p2Spawn = { x: ARENA_INNER_LEFT + w * 0.78, y: cy + 68 };
  } else if (variant === 3) {
    presetName = 'DIAGONAL TWIN BUMPERS';
    bumpers = [
      makeBumper('bumper_nw', cx - 84, cy - 86, 26),
      makeBumper('bumper_se', cx + 84, cy + 86, 26),
    ];
    speedPads = [
      makePad('pad_ne', cx + 112, cy - 148, 128, 44, -1, 0, 1.5, 23.0),
      makePad('pad_sw', cx - 112, cy + 148, 128, 44, 1, 0, 1.5, 23.0),
    ];
    p1Spawn = { x: ARENA_INNER_LEFT + w * 0.22, y: cy + 64 };
    p2Spawn = { x: ARENA_INNER_LEFT + w * 0.78, y: cy - 64 };
  } else {
    presetName = 'OPEN DUEL';
    bumpers = [];
    speedPads = [
      makePad('pad_open_top', cx, cy - 165, 148, 46, 1, 0, 1.52, 23.2),
      makePad('pad_open_bottom', cx, cy + 165, 148, 46, -1, 0, 1.52, 23.2),
    ];
    p1Spawn = { x: ARENA_INNER_LEFT + w * 0.22, y: cy - 40 };
    p2Spawn = { x: ARENA_INNER_LEFT + w * 0.78, y: cy + 40 };
  }

  return { variant, presetName, bumpers, bumper: bumpers[0] ?? null, speedPads, p1Spawn, p2Spawn };
}

function resolveWorkerBallVsPinballBumper(
  b: RoomBallPhysics,
  bumper: WorkerPinballBumper,
  isImmobile: boolean
): boolean {
  if (b.isDead || isImmobile || b.phaseActive) return false;
  let dx = b.x - bumper.x;
  let dy = b.y - bumper.y;
  let dist = Math.hypot(dx, dy);
  const minDist = b.radius + bumper.radius;
  if (dist >= minDist) return false;

  if (dist < 1e-4) {
    dx = 1;
    dy = 0;
    dist = 1;
  }
  const nx = dx / dist;
  const ny = dy / dist;
  b.x = bumper.x + nx * (minDist + 0.35);
  b.y = bumper.y + ny * (minDist + 0.35);

  const vDotN = b.vx * nx + b.vy * ny;
  if (vDotN < 0) {
    const e = Math.max(1.15, bumper.restitution);
    b.vx -= (1 + e) * vDotN * nx;
    b.vy -= (1 + e) * vDotN * ny;
  } else {
    b.vx += nx * 6.5;
    b.vy += ny * 6.5;
  }

  const postSpeed = Math.hypot(b.vx, b.vy);
  if (postSpeed < bumper.minBounceSpeed) {
    const scale = bumper.minBounceSpeed / Math.max(0.1, postSpeed);
    b.vx *= scale;
    b.vy *= scale;
  }
  return true;
}

function applyWorkerSpeedPadBoost(
  b: RoomBallPhysics,
  pad: WorkerSpeedPad,
  ballSlot: 'p1' | 'p2',
  isImmobile: boolean
): boolean {
  if (b.isDead || isImmobile) return false;
  const cd = ballSlot === 'p1' ? pad.cooldownLeftP1 : pad.cooldownLeftP2;
  if (cd > 0) return false;

  const halfW = pad.width * 0.5 + b.radius * 0.48;
  const halfH = pad.height * 0.5 + b.radius * 0.48;
  if (Math.abs(b.x - pad.x) > halfW || Math.abs(b.y - pad.y) > halfH) {
    return false;
  }

  if (ballSlot === 'p1') pad.cooldownLeftP1 = 0.42;
  else pad.cooldownLeftP2 = 0.42;

  const curSpeed = Math.hypot(b.vx, b.vy);
  const velDirX = curSpeed > 0.2 ? b.vx / curSpeed : pad.dirX;
  const velDirY = curSpeed > 0.2 ? b.vy / curSpeed : pad.dirY;
  const blendX = velDirX * 0.62 + pad.dirX * 0.38;
  const blendY = velDirY * 0.62 + pad.dirY * 0.38;
  const blendMag = Math.hypot(blendX, blendY) || 1;
  const nextSpeed = Math.max(pad.minExitSpeed, curSpeed * pad.boostMultiplier);

  b.vx = (blendX / blendMag) * nextSpeed;
  b.vy = (blendY / blendMag) * nextSpeed;
  return true;
}

function resolveWorkerAntiStuckWatchdog(
  b: RoomBallPhysics,
  bumpers: WorkerPinballBumper[],
  isImmobile: boolean,
  bounds: WorkerArenaBounds
): boolean {
  if (b.isDead || isImmobile || b.phaseActive) return false;
  const minX = bounds.innerLeft + b.radius;
  const maxX = bounds.innerRight - b.radius;
  const minY = bounds.innerTop + b.radius;
  const maxY = bounds.innerBottom - b.radius;

  const nearLeft = b.x <= minX + 2.5;
  const nearRight = b.x >= maxX - 2.5;
  const nearTop = b.y <= minY + 2.5;
  const nearBottom = b.y >= maxY - 2.5;
  const touchingWall = nearLeft || nearRight || nearTop || nearBottom;

  for (let i = 0; i < bumpers.length; i++) {
    const bumper = bumpers[i];
    const dx = b.x - bumper.x;
    const dy = b.y - bumper.y;
    const dist = Math.hypot(dx, dy);
    const minBumperDist = b.radius + bumper.radius;
    const bumperOverlap = minBumperDist - dist;

    if ((bumperOverlap > -1.5 && touchingWall) || bumperOverlap > 3.5) {
      let wallNx = 0;
      let wallNy = 0;
      if (nearLeft) wallNx += 1;
      if (nearRight) wallNx -= 1;
      if (nearTop) wallNy += 1;
      if (nearBottom) wallNy -= 1;

      const bumpNx = dist > 1e-4 ? dx / dist : 1;
      const bumpNy = dist > 1e-4 ? dy / dist : 0;
      let escX = bumpNx + wallNx;
      let escY = bumpNy + wallNy;
      let escMag = Math.hypot(escX, escY);
      if (escMag < 0.25) {
        const cx = (bounds.innerLeft + bounds.innerRight) * 0.5;
        const cy = (bounds.innerTop + bounds.innerBottom) * 0.5;
        const tx = -bumpNy;
        const ty = bumpNx;
        const sideSign = (cx - b.x) * tx + (cy - b.y) * ty >= 0 ? 1 : -1;
        escX = tx * sideSign;
        escY = ty * sideSign;
        escMag = Math.hypot(escX, escY) || 1;
      }
      escX /= escMag;
      escY /= escMag;

      b.x = clamp(bumper.x + bumpNx * (minBumperDist + 3.0) + escX * 4.0, minX + 1, maxX - 1);
      b.y = clamp(bumper.y + bumpNy * (minBumperDist + 3.0) + escY * 4.0, minY + 1, maxY - 1);
      const escapeSpeed = Math.max(Math.hypot(b.vx, b.vy), 11.5);
      b.vx = escX * escapeSpeed;
      b.vy = escY * escapeSpeed;
      return true;
    }
  }
  return false;
}

export class GameRoomDO {
  private env: Env;
  private matchId = '';
  private roomId = '';
  private roomKeyHash = '';
  private arena = 'cyber_grid';
  private startingHealth = 100;
  private roundNumber = 1;
  private roundTimer = 0;
  private matchStartedAtMs = 0;
  private lastActivityAt = Date.now();
  private rallyHits = 0;
  private kineticHeat = 0;
  private stallTimer = 0;
  private arenaPulseCooldown = 0;
  private matchSeed = 1337;
  private roundSeed = 1337;
  private obstacleVariant: number = 0;
  private obstacles: WorkerRoundObstacles = generateWorkerRoundObstacles(0);
  private phase: 'DRAFT' | 'LAUNCH' | 'PLAYING' | 'FINISHER' | 'MATCH_OVER' = 'DRAFT';
  private preselectedCharacters = false;
  private hearts = { p1: 3, p2: 3 };
  private scores = { p1: 0, p2: 0 };
  private drafts: { p1: string | null; p2: string | null } = { p1: null, p2: null };
  private roundLossProcessed = false;
  private matchRewardsProcessed = false;
  private pendingAuthoritativeLoser: 'p1' | 'p2' | null = null;
  private roundFinishTimerId: ReturnType<typeof setTimeout> | null = null;
  private launchPulseTimerId: ReturnType<typeof setTimeout> | null = null;
  private inactivityTimerId: ReturnType<typeof setTimeout> | null = null;
  private physicsIntervalId: ReturnType<typeof setInterval> | null = null;
  private p1: RoomPlayerSlot | null = null;
  private p2: RoomPlayerSlot | null = null;

  constructor(_state: WorkerDurableObjectState, env: Env) {
    this.env = env;
  }

  private touchActivity(): void {
    this.lastActivityAt = Date.now();
    if (this.inactivityTimerId !== null) {
      clearTimeout(this.inactivityTimerId);
    }
    this.inactivityTimerId = setTimeout(() => {
      if (Date.now() - this.lastActivityAt >= ROOM_INACTIVITY_TTL_MS - 500) {
        this.pruneInactiveRoom();
      }
    }, ROOM_INACTIVITY_TTL_MS);
  }

  private pruneInactiveRoom(): void {
    this.stopPhysicsLoop();
    this.clearRoundFinishTimer();
    if (this.inactivityTimerId !== null) {
      clearTimeout(this.inactivityTimerId);
      this.inactivityTimerId = null;
    }
    for (const slot of [this.p1, this.p2]) {
      if (slot?.socket && slot.socket.readyState === 1) {
        try {
          slot.socket.close(1000, 'Room pruned after 5 minutes of inactivity');
        } catch {
          // Ignore close errors
        }
        slot.socket = null;
      }
    }
    this.phase = 'MATCH_OVER';
  }

  private createInitialBall(side: 'p1' | 'p2', maxHp: number, ballType?: string): RoomBallPhysics {
    const layoutSpawn = side === 'p1' ? this.obstacles.p1Spawn : this.obstacles.p2Spawn;
    const spawnX = layoutSpawn.x;
    const spawnY = layoutSpawn.y;
    const resolvedId = (ballType || (side === 'p1' ? 'cyberstriker' : 'moltenbrawler')).trim();
    const attr = getWorkerCharacterAttr(resolvedId);
    const baseMass = getCharacterPhysicsMass(resolvedId);
    return {
      x: spawnX,
      y: spawnY,
      vx: 0,
      vy: 0,
      angularVelocity: 0,
      radius: BALL_RADIUS,
      mass: baseMass,
      baseMass,
      restitution: getCharacterRestitution(resolvedId),
      characterId: resolvedId,
      ballType: resolvedId,
      speedMultiplier: getCharacterSpeedMultiplier(resolvedId),
      health: maxHp,
      maxHealth: maxHp,
      hitbox: BALL_RADIUS,
      parryActive: false,
      dodgeActive: false,
      phaseActive: false,
      clientPhaseActive: false,
      phaseUntil: 0,
      stunUntil: 0,
      staggerUntil: 0,
      boostUntil: 0,
      magmaSlowUntil: 0,
      chainCooldownUntil: 0,
      slashCooldownUntil: 0,
      abilityCooldownMs: attr ? attr.abilityCooldownMs : 3000,
      abilityNextReadyAt: 0,
      abilityActiveUntil: 0,
      isDead: false,
      launchAngle: side === 'p1' ? 0 : Math.PI,
      launchLocked: false,
      hasPerfectLaunch: false,
      abilityProgress: 1,
      abilityRemaining: 0,
      abilityActive: false,
      abilityStatusText: 'READY',
    };
  }

  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);

    // Internal setup call from MatchmakerDO
    if (url.pathname === '/init' && request.method === 'POST') {
      const data = (await request.json()) as {
        matchId?: string;
        roomId: string;
        roomKeyHash?: string;
        matchSeed?: number;
        arena?: string;
        startingHealth?: number;
        preselectedCharacters?: boolean;
        obstacleVariant?: number;
        p1: { userId: string; username: string; ballType: string; characterId?: string };
        p2: { userId: string; username: string; ballType: string; characterId?: string };
      };

      this.stopPhysicsLoop();
      this.clearRoundFinishTimer();
      this.matchId = (data.matchId || crypto.randomUUID()).trim();
      this.roomId = data.roomId;
      this.roomKeyHash = (data.roomKeyHash || '').trim();
      this.matchSeed =
        typeof data.matchSeed === 'number' && Number.isFinite(data.matchSeed)
          ? data.matchSeed >>> 0
          : hashWorkerSeed(`${this.roomId}:${this.matchId}:${Date.now()}`);
      this.arena = isAuthoritativeArenaId(data.arena)
        ? data.arena
        : pickAuthoritativeArena(this.matchSeed);
      this.startingHealth = clamp(Number(data.startingHealth) || 100, 50, 200);
      this.roundNumber = 1;
      this.roundTimer = 0;
      this.matchStartedAtMs = Date.now();
      this.rallyHits = 0;
      this.kineticHeat = 0;
      this.roundSeed = deriveWorkerRoundSeed(this.matchSeed, this.roundNumber);
      const initRng = createWorkerSeededRng(this.roundSeed);
      this.obstacleVariant =
        typeof data.obstacleVariant === 'number'
          ? Math.abs(Math.floor(data.obstacleVariant)) % WORKER_ARENA_LAYOUT_COUNT
          : Math.floor(initRng() * WORKER_ARENA_LAYOUT_COUNT);
      this.obstacles = generateWorkerRoundObstacles(this.obstacleVariant);
      this.preselectedCharacters = Boolean(data.preselectedCharacters);
      this.phase = this.preselectedCharacters ? 'LAUNCH' : 'DRAFT';
      this.hearts = { p1: 3, p2: 3 };
      this.scores = { p1: 0, p2: 0 };
      this.drafts = { p1: null, p2: null };
      this.roundLossProcessed = false;
      this.matchRewardsProcessed = false;
      this.pendingAuthoritativeLoser = null;
      this.touchActivity();

      const p1Char = (data.p1.characterId || data.p1.ballType || 'cyberstriker').trim();
      const p2Char = (data.p2.characterId || data.p2.ballType || 'moltenbrawler').trim();

      this.p1 = {
        side: 'p1',
        role: 'Player 1',
        userId: data.p1.userId,
        username: data.p1.username || 'Player 1',
        characterId: p1Char,
        ballType: p1Char,
        socket: null,
        readyForRematch: false,
        ball: this.createInitialBall('p1', this.startingHealth, p1Char),
      };
      this.p2 = {
        side: 'p2',
        role: 'Player 2',
        userId: data.p2.userId,
        username: data.p2.username || 'Player 2',
        characterId: p2Char,
        ballType: p2Char,
        socket: null,
        readyForRematch: false,
        ball: this.createInitialBall('p2', this.startingHealth, p2Char),
      };
      return new Response(JSON.stringify({ ok: true, matchId: this.matchId, arena: this.arena }), { status: 200 });
    }

    if (request.headers.get('Upgrade')?.toLowerCase() !== 'websocket') {
      return new Response('Expected WebSocket upgrade', { status: 426 });
    }

    // Prune stale rooms inactive for more than 5 minutes
    if (this.roomId && Date.now() - this.lastActivityAt > ROOM_INACTIVITY_TTL_MS) {
      this.pruneInactiveRoom();
      return new Response('Room expired due to inactivity', { status: 410 });
    }

    const userId = request.headers.get('X-User-Id') || '';
    const username = request.headers.get('X-Username') || 'Fighter';
    const roomIdHeader = request.headers.get('X-Room-Id') || this.roomId || 'ROOM';
    const roomKeyHashHeader = request.headers.get('X-Room-Key-Hash') || this.roomKeyHash || '';
    if (!this.roomId) this.roomId = roomIdHeader;
    if (!this.roomKeyHash && roomKeyHashHeader) this.roomKeyHash = roomKeyHashHeader;
    if (!this.matchId) this.matchId = crypto.randomUUID();
    if (!this.matchStartedAtMs) this.matchStartedAtMs = Date.now();
    if (!isAuthoritativeArenaId(this.arena)) {
      this.arena = pickAuthoritativeArena(this.matchSeed);
    }

    const slot = this.assignPlayerSlot(userId, username);
    if (!slot) {
      return new Response('Room is full', { status: 403 });
    }
    this.touchActivity();

    const pair = createWebSocketPair();
    const client = pair[0];
    const server = pair[1];
    server.accept();

    if (slot.socket && slot.socket !== server && slot.socket.readyState === 1) {
      try {
        slot.socket.close(1000, 'Replaced by new connection');
      } catch {
        // Ignore close errors
      }
    }
    slot.socket = server;

    // Push authoritative wallet balance immediately upon room join
    void this.pushWalletToSlot(slot);

    // Push synchronized authoritative room & arena metadata upon WebSocket connect
    if (this.p1 && this.p2) {
      const syncPayload = {
        matchId: this.matchId,
        room: this.roomId,
        roomId: this.roomId,
        phase: this.phase,
        arena: this.arena,
        arenaId: this.arena,
        matchSeed: this.matchSeed,
        startingHealth: this.startingHealth,
        obstacleVariant: this.obstacleVariant,
        roundSeed: this.roundSeed,
        p1Character: this.p1.characterId,
        p2Character: this.p2.characterId,
        p1Attr: getWorkerCharacterAttr(this.p1.characterId),
        p2Attr: getWorkerCharacterAttr(this.p2.characterId),
      };
      sendWs(server, 'match_start', syncPayload);
      if (this.preselectedCharacters) {
        sendWs(server, 'room_synced', syncPayload);
      }
    }

    server.addEventListener('message', (event: MessageEvent) => {
      void this.handleClientMessage(slot, event.data);
    });

    server.addEventListener('close', () => {
      void this.handleDisconnect(slot, server);
    });

    server.addEventListener('error', () => {
      void this.handleDisconnect(slot, server);
    });

    return new Response(null, {
      status: 101,
      headers: BASE_SECURITY_HEADERS,
      webSocket: client,
    } as ResponseInit & { webSocket: WebSocket });
  }

  private assignPlayerSlot(userId: string, username: string): RoomPlayerSlot | null {
    if (this.p1 && this.p1.userId === userId) return this.p1;
    if (this.p2 && this.p2.userId === userId) return this.p2;

    if (!this.p1) {
      this.p1 = {
        side: 'p1',
        role: 'Player 1',
        userId,
        username,
        characterId: 'cyberstriker',
        ballType: 'cyberstriker',
        socket: null,
        readyForRematch: false,
        ball: this.createInitialBall('p1', this.startingHealth, 'cyberstriker'),
      };
      return this.p1;
    }
    if (!this.p2) {
      this.p2 = {
        side: 'p2',
        role: 'Player 2',
        userId,
        username,
        characterId: 'moltenbrawler',
        ballType: 'moltenbrawler',
        socket: null,
        readyForRematch: false,
        ball: this.createInitialBall('p2', this.startingHealth, 'moltenbrawler'),
      };
      return this.p2;
    }
    return null;
  }

  private async pushWalletToSlot(slot: RoomPlayerSlot): Promise<void> {
    if (!slot.userId) return;
    const row = await findUserById(this.env.DB, slot.userId);
    if (!row || !slot.socket) return;
    const pub = toPublicUser(row);
    sendWs(slot.socket, 'wallet_updated', pub.coins);
    sendWs(slot.socket, 'unlocked_balls_updated', pub.unlockedBalls);
  }

  private broadcast(type: string, payload?: unknown): void {
    sendWs(this.p1?.socket, type, payload);
    sendWs(this.p2?.socket, type, payload);
  }

  private getOpponentSlot(slot: RoomPlayerSlot): RoomPlayerSlot | null {
    return slot.side === 'p1' ? this.p2 : this.p1;
  }

  private startPhysicsLoop(): void {
    this.stopPhysicsLoop();
    this.physicsIntervalId = setInterval(() => {
      this.stepPhysicsTick();
    }, TICK_MS);
  }

  private stopPhysicsLoop(): void {
    if (this.launchPulseTimerId !== null) {
      clearTimeout(this.launchPulseTimerId);
      this.launchPulseTimerId = null;
    }
    if (this.physicsIntervalId !== null) {
      clearInterval(this.physicsIntervalId);
      this.physicsIntervalId = null;
    }
  }

  private clearRoundFinishTimer(): void {
    if (this.roundFinishTimerId !== null) {
      clearTimeout(this.roundFinishTimerId);
      this.roundFinishTimerId = null;
    }
  }

  private computeBallCooldownTelemetry(b: RoomBallPhysics, nowMs: number) {
    const attr = getWorkerCharacterAttr(b.characterId);
    if (!attr) {
      return {
        cooldownMs: b.abilityCooldownMs || 3000,
        remainingMs: 0,
        progress: b.abilityProgress ?? 1,
        remaining: b.abilityRemaining ?? 0,
        active: Boolean(b.abilityActive),
        statusText: b.abilityStatusText || 'READY',
      };
    }

    const cooldownMs = attr.abilityCooldownMs;
    const remainingMs = Math.max(0, (b.abilityNextReadyAt || 0) - nowMs);
    const active = (b.abilityActiveUntil || 0) > nowMs;
    const stunRemMs = Math.max(0, (b.stunUntil || 0) - nowMs);
    if (b.isDead) {
      return { cooldownMs, remainingMs: 0, progress: 0, remaining: 0, active: false, statusText: 'KO' };
    }
    if (stunRemMs > 0) {
      const stunSec = Number((stunRemMs / 1000).toFixed(1));
      return {
        cooldownMs,
        remainingMs,
        progress: 0,
        remaining: stunSec,
        active: false,
        statusText: `STUN ${stunSec.toFixed(1)}s`,
      };
    }
    if (active) {
      return {
        cooldownMs,
        remainingMs,
        progress: 1,
        remaining: 0,
        active: true,
        statusText: 'ACTIVE',
      };
    }
    const progress = clamp(1 - remainingMs / Math.max(1, cooldownMs), 0, 1);
    const remainingSec = Number((remainingMs / 1000).toFixed(2));
    return {
      cooldownMs,
      remainingMs,
      progress,
      remaining: remainingSec,
      active: false,
      statusText: remainingMs <= 0 ? 'READY' : `${remainingSec.toFixed(1)}s`,
    };
  }

  // ==========================================================================
  // 30Hz AUTHORITATIVE PHYSICS LOOP (Momentum, Arena Walls, Collisions, HP)
  // Broadcasts state to all connected clients via server.send(JSON.stringify(data))
  // ==========================================================================
  private stepPhysicsTick(): void {
    if (this.phase !== 'PLAYING' || !this.p1 || !this.p2) return;

    const nowMs = Date.now();
    const dt = 1 / TICK_HZ;
    this.roundTimer += dt;
    const timeScale = this.roundTimer >= 10.0 ? 2.0 : 1.0;
    const isSuddenDeath = this.roundTimer >= WORKER_SUDDEN_DEATH_START_SEC;
    const { bounds: activeBounds, insetPx: arenaInset } = computeWorkerContractedBounds(this.roundTimer);
    const frameStepScale = dt * 60 * timeScale;

    for (const bumper of this.obstacles.bumpers) {
      bumper.flashTimer = Math.max(0, bumper.flashTimer - dt * timeScale);
    }
    for (const pad of this.obstacles.speedPads) {
      pad.flashTimer = Math.max(0, pad.flashTimer - dt * timeScale);
      pad.cooldownLeftP1 = Math.max(0, pad.cooldownLeftP1 - dt * timeScale);
      pad.cooldownLeftP2 = Math.max(0, pad.cooldownLeftP2 - dt * timeScale);
    }

    const friction =
      this.arena === 'Ice'
        ? ICE_FRICTION
        : this.arena === 'Road'
        ? ROAD_FRICTION
        : isSuddenDeath
        ? 1.0
        : BASE_FRICTION;

    const wallRestitution = clamp(
      (this.arena === 'Ice'
        ? ICE_WALL_RESTITUTION
        : isSuddenDeath
        ? PHASE3_WALL_RESTITUTION
        : BASE_WALL_RESTITUTION) + this.kineticHeat * 0.09,
      0.85,
      1.16
    );

    const wallTangentialFriction =
      this.arena === 'Ice' ? ICE_WALL_TANGENTIAL_FRICTION : WALL_TANGENTIAL_FRICTION;

    const baseSpeedCap =
      (isSuddenDeath ? NORMAL_BASE_SPEED * 1.5 : NORMAL_BASE_SPEED) *
      (1 + this.kineticHeat * 0.48);
    const baseSpeedMin = NORMAL_MIN_SPEED * (1 + this.kineticHeat * 0.35);

    const b1 = this.p1.ball;
    const b2 = this.p2.ball;

    b1.phaseActive = (b1.phaseUntil || 0) > nowMs || Boolean(b1.clientPhaseActive);
    b2.phaseActive = (b2.phaseUntil || 0) > nowMs || Boolean(b2.clientPhaseActive);

    const b1Stunned = (b1.stunUntil || 0) > nowMs;
    const b2Stunned = (b2.stunUntil || 0) > nowMs;
    const b1Staggered = (b1.staggerUntil || 0) > nowMs;
    const b2Staggered = (b2.staggerUntil || 0) > nowMs;
    if (!b1.isDead && b1Stunned) {
      b1.vx *= 0.72;
      b1.vy *= 0.72;
    }
    if (!b2.isDead && b2Stunned) {
      b2.vx *= 0.72;
      b2.vy *= 0.72;
    }

    const clampBallVelocity = (b: RoomBallPhysics, stunned: boolean, staggered: boolean) => {
      if (b.isDead || stunned) return;
      const boostMult = (b.boostUntil || 0) > nowMs ? 1.42 : 1.0;
      const slowMult = (b.magmaSlowUntil || 0) > nowMs ? 0.52 : 1.0;
      const perfectMult = b.hasPerfectLaunch ? 1.15 : 1.0;
      const charMult = getCharacterSpeedMultiplier(b.ballType) * boostMult * slowMult * perfectMult;
      const speedCap = baseSpeedCap * charMult;
      const speedMin = baseSpeedMin * charMult * (staggered ? 0.25 : 1.0);

      const speed = Math.hypot(b.vx, b.vy);
      if (speed > speedCap) {
        b.vx = (b.vx / speed) * speedCap;
        b.vy = (b.vy / speed) * speedCap;
      } else if (speed < speedMin && speed > 0.05) {
        b.vx = (b.vx / speed) * speedMin;
        b.vy = (b.vy / speed) * speedMin;
      }
    };

    const maxDisp = Math.max(
      b1.isDead ? 0 : Math.hypot(b1.vx, b1.vy) * frameStepScale,
      b2.isDead ? 0 : Math.hypot(b2.vx, b2.vy) * frameStepScale
    );
    const subSteps = clamp(Math.ceil(maxDisp / 8.0), 6, 18);
    const subStepScale = frameStepScale / subSteps;

    const dampPostCollision = (b: RoomBallPhysics, stunned: boolean) => {
      if (stunned) return;
      const s = Math.hypot(b.vx, b.vy);
      const maxHitSpeed = 19.5 + this.kineticHeat * 7.5;
      if (s > maxHitSpeed) {
        const target = maxHitSpeed + (s - maxHitSpeed) * 0.72;
        b.vx *= target / s;
        b.vy *= target / s;
      }
    };

    const applyWorkerAeroDrag = (b: RoomBallPhysics, staggered: boolean) => {
      const attr = getWorkerCharacterAttr(b.ballType);
      const baseDrag = staggered
        ? 0.955
        : clamp(friction + (attr?.floorFrictionBonus ?? 0), 0.985, 0.9996);
      const linearDrag = Math.pow(baseDrag, subStepScale);
      b.vx *= linearDrag;
      b.vy *= linearDrag;
      const spd = Math.hypot(b.vx, b.vy);
      if (spd > NORMAL_BASE_SPEED) {
        const excess = (spd - NORMAL_BASE_SPEED) / NORMAL_BASE_SPEED;
        const aero = 1 / (1 + 0.014 * excess * excess * subStepScale);
        b.vx *= aero;
        b.vy *= aero;
      }
    };

    let ballCollisionHandledThisTick = false;

    const applyCollisionCombat = (nx: number, ny: number, relativeImpactSpeed: number) => {
      if (ballCollisionHandledThisTick) return;
      ballCollisionHandledThisTick = true;

      const heatMult = Math.max(
        getWorkerCharacterAttr(b1.ballType)?.kineticHeatMult ?? 1.0,
        getWorkerCharacterAttr(b2.ballType)?.kineticHeatMult ?? 1.0
      );
      this.rallyHits += 1;
      this.kineticHeat = clamp(this.kineticHeat + 0.08 * heatMult, 0, 1);

      const preSpeed1 = Math.hypot(b1.vx, b1.vy);
      const preSpeed2 = Math.hypot(b2.vx, b2.vy);
      const b1Mom = preSpeed1 * b1.mass;
      const b2Mom = preSpeed2 * b2.mass;

      dampPostCollision(b1, b1Stunned);
      dampPostCollision(b2, b2Stunned);

      if (relativeImpactSpeed > 1.2) {
        const damageMult = isSuddenDeath ? 1.35 : 1.0;
        const kineticMult = 1 + this.kineticHeat * 0.45;
        const b1MassFactor = clamp(Math.sqrt(b1.mass / Math.max(1, b2.mass)), 0.72, 1.48);
        const b2MassFactor = clamp(Math.sqrt(b2.mass / Math.max(1, b1.mass)), 0.72, 1.48);
        const b1Perfect = b1.hasPerfectLaunch ? 1.15 : 1.0;
        const b2Perfect = b2.hasPerfectLaunch ? 1.15 : 1.0;
        const staggerBonusToP2 = b2Staggered ? 1.25 : 1.0;
        const staggerBonusToP1 = b1Staggered ? 1.25 : 1.0;
        const normSpd =
          relativeImpactSpeed <= 18
            ? relativeImpactSpeed * 0.56
            : 18 * 0.56 + Math.pow(relativeImpactSpeed - 18, 0.82) * 0.65;
        const capP2 =
          b2.health / Math.max(1, this.startingHealth) <= 0.28
            ? WORKER_DAMAGE_SINGLE_HIT_CAP * 1.65
            : WORKER_DAMAGE_SINGLE_HIT_CAP;
        const capP1 =
          b1.health / Math.max(1, this.startingHealth) <= 0.28
            ? WORKER_DAMAGE_SINGLE_HIT_CAP * 1.65
            : WORKER_DAMAGE_SINGLE_HIT_CAP;
        const dmgToP2 =
          b2.dodgeActive || b2.parryActive
            ? 0
            : Math.min(
                capP2,
                normSpd * 1.45 * b1MassFactor * kineticMult * b1Perfect * damageMult * staggerBonusToP2
              );
        const dmgToP1 =
          b1.dodgeActive || b1.parryActive
            ? 0
            : Math.min(
                capP1,
                normSpd * 1.45 * b2MassFactor * kineticMult * b2Perfect * damageMult * staggerBonusToP1
              );

        if (b1Mom >= b2Mom) {
          b2.health = Math.max(0, b2.health - Math.round(dmgToP2));
          b1.health = Math.max(0, b1.health - Math.round(dmgToP1 * 0.45));
        } else {
          b1.health = Math.max(0, b1.health - Math.round(dmgToP1));
          b2.health = Math.max(0, b2.health - Math.round(dmgToP2 * 0.45));
        }

        const applyWorkerStagger = (target: RoomBallPhysics) => {
          if (target.dodgeActive || target.parryActive) return;
          const resist = getWorkerCharacterAttr(target.ballType)?.staggerResistMult ?? 1.0;
          const reqSpeed = 15.5 / Math.max(0.62, resist);
          if (relativeImpactSpeed < reqSpeed) return;
          const durMs = Math.round(1500 * clamp(resist, 0.35, 1.25));
          target.staggerUntil = Math.max(target.staggerUntil || 0, nowMs + durMs);
        };
        if (relativeImpactSpeed >= 15.5) {
          if (Math.abs(b1Mom - b2Mom) >= Math.max(b1Mom, b2Mom) * 0.14) {
            applyWorkerStagger(b1Mom < b2Mom ? b1 : b2);
          } else if (relativeImpactSpeed >= 20.5) {
            applyWorkerStagger(preSpeed1 <= preSpeed2 ? b1 : b2);
          }
        }
      }

      const applyOnImpactEffects = (
        attacker: RoomBallPhysics,
        defender: RoomBallPhysics,
        dirX: number,
        dirY: number
      ) => {
        if (attacker.ballType === 'cyberstriker' && (attacker.slashCooldownUntil || 0) <= nowMs) {
          attacker.slashCooldownUntil = nowMs + 2000;
          attacker.boostUntil = nowMs + 1800;
          defender.vx += dirX * 15.5;
          defender.vy += dirY * 15.5;
          attacker.vx = -dirX * 11.5;
          attacker.vy = -dirY * 11.5;
          if (!defender.dodgeActive && !defender.parryActive) {
            defender.health = Math.max(0, defender.health - 7.5);
          }
        } else if (attacker.ballType === 'teslaspark' && (attacker.chainCooldownUntil || 0) <= nowMs) {
          attacker.chainCooldownUntil = nowMs + 1600;
          defender.stunUntil = Math.max(defender.stunUntil || 0, nowMs + 300);
          defender.vx *= 0.12;
          defender.vy *= 0.12;
          if (!defender.dodgeActive && !defender.parryActive) {
            defender.health = Math.max(0, defender.health - 5.5);
          }
        }
      };

      applyOnImpactEffects(b1, b2, nx, ny);
      applyOnImpactEffects(b2, b1, -nx, -ny);
    };

    const eitherPhaseShifted = Boolean(b1.phaseActive || b2.phaseActive);
    const pairHeatRestitutionBoost = this.kineticHeat * 0.14;
    const b1Attr = getWorkerCharacterAttr(b1.ballType);
    const b2Attr = getWorkerCharacterAttr(b2.ballType);
    const b1WallRest = clamp(wallRestitution + (b1Attr?.wallRestitutionBonus ?? 0), 0.85, 1.18);
    const b2WallRest = clamp(wallRestitution + (b2Attr?.wallRestitutionBonus ?? 0), 0.85, 1.18);
    const b1Magnus = WORKER_MAGNUS_COEFFICIENT * (b1Attr?.magnusMult ?? 1.0);
    const b2Magnus = WORKER_MAGNUS_COEFFICIENT * (b2Attr?.magnusMult ?? 1.0);

    for (let step = 0; step < subSteps; step++) {
      if (!b1.isDead && !b1Stunned) {
        if (Math.abs(b1.angularVelocity || 0) >= 0.15 && (b1.vx * b1.vx + b1.vy * b1.vy) >= 0.25) {
          b1.vx += -b1Magnus * b1.angularVelocity * b1.vy * subStepScale;
          b1.vy += b1Magnus * b1.angularVelocity * b1.vx * subStepScale;
          b1.angularVelocity *= Math.pow(WORKER_SPIN_DRAG_PER_STEP, subStepScale);
        }
        applyWorkerAeroDrag(b1, b1Staggered);
      }
      if (!b2.isDead && !b2Stunned) {
        if (Math.abs(b2.angularVelocity || 0) >= 0.15 && (b2.vx * b2.vx + b2.vy * b2.vy) >= 0.25) {
          b2.vx += -b2Magnus * b2.angularVelocity * b2.vy * subStepScale;
          b2.vy += b2Magnus * b2.angularVelocity * b2.vx * subStepScale;
          b2.angularVelocity *= Math.pow(WORKER_SPIN_DRAG_PER_STEP, subStepScale);
        }
        applyWorkerAeroDrag(b2, b2Staggered);
      }
      clampBallVelocity(b1, b1Stunned, b1Staggered);
      clampBallVelocity(b2, b2Stunned, b2Staggered);

      if (!b1.isDead && !b2.isDead && !eitherPhaseShifted) {
        const d1x = b1Stunned ? 0 : b1.vx * subStepScale;
        const d1y = b1Stunned ? 0 : b1.vy * subStepScale;
        const d2x = b2Stunned ? 0 : b2.vx * subStepScale;
        const d2y = b2Stunned ? 0 : b2.vy * subStepScale;

        const toi = computeWorkerSweptCircleTOI(
          b1.x,
          b1.y,
          d1x,
          d1y,
          b1.radius,
          b2.x,
          b2.y,
          d2x,
          d2y,
          b2.radius
        );

        if (toi !== null) {
          if (toi > 0) {
            advanceWorkerBallWithSweptWalls(
              b1,
              subStepScale * toi,
              b1WallRest,
              wallTangentialFriction,
              Boolean(b1.phaseActive),
              b1Stunned,
              activeBounds
            );
            advanceWorkerBallWithSweptWalls(
              b2,
              subStepScale * toi,
              b2WallRest,
              wallTangentialFriction,
              Boolean(b2.phaseActive),
              b2Stunned,
              activeBounds
            );
          }

          const hit = resolveWorkerElasticBallCollision(b1, b2, b1Stunned, b2Stunned, pairHeatRestitutionBoost);
          if (hit.collided) {
            applyCollisionCombat(hit.nx, hit.ny, hit.relativeImpactSpeed);
          }

          const remScale = subStepScale * (1 - toi);
          if (remScale > 1e-4) {
            advanceWorkerBallWithSweptWalls(
              b1,
              remScale,
              b1WallRest,
              wallTangentialFriction,
              Boolean(b1.phaseActive),
              b1Stunned,
              activeBounds
            );
            advanceWorkerBallWithSweptWalls(
              b2,
              remScale,
              b2WallRest,
              wallTangentialFriction,
              Boolean(b2.phaseActive),
              b2Stunned,
              activeBounds
            );
          }
        } else {
          advanceWorkerBallWithSweptWalls(
            b1,
            subStepScale,
            b1WallRest,
            wallTangentialFriction,
            Boolean(b1.phaseActive),
            b1Stunned,
            activeBounds
          );
          advanceWorkerBallWithSweptWalls(
            b2,
            subStepScale,
            b2WallRest,
            wallTangentialFriction,
            Boolean(b2.phaseActive),
            b2Stunned,
            activeBounds
          );
        }

        // Catch any overlap created immediately after a wall reflection
        const postHit = resolveWorkerElasticBallCollision(b1, b2, b1Stunned, b2Stunned, pairHeatRestitutionBoost);
        if (postHit.collided) {
          applyCollisionCombat(postHit.nx, postHit.ny, postHit.relativeImpactSpeed);
        }
      } else {
        advanceWorkerBallWithSweptWalls(
          b1,
          subStepScale,
          b1WallRest,
          wallTangentialFriction,
          Boolean(b1.phaseActive),
          b1Stunned,
          activeBounds
        );
        advanceWorkerBallWithSweptWalls(
          b2,
          subStepScale,
          b2WallRest,
          wallTangentialFriction,
          Boolean(b2.phaseActive),
          b2Stunned,
          activeBounds
        );
      }

      for (const bumper of this.obstacles.bumpers) {
        if (resolveWorkerBallVsPinballBumper(b1, bumper, b1Stunned)) {
          bumper.flashTimer = 0.24;
          this.kineticHeat = clamp(this.kineticHeat + 0.035, 0, 1);
        }
        if (resolveWorkerBallVsPinballBumper(b2, bumper, b2Stunned)) {
          bumper.flashTimer = 0.24;
          this.kineticHeat = clamp(this.kineticHeat + 0.035, 0, 1);
        }
      }
      for (const pad of this.obstacles.speedPads) {
        if (applyWorkerSpeedPadBoost(b1, pad, 'p1', b1Stunned)) {
          pad.flashTimer = 0.28;
        }
        if (applyWorkerSpeedPadBoost(b2, pad, 'p2', b2Stunned)) {
          pad.flashTimer = 0.28;
        }
      }

      resolveWorkerAntiStuckWatchdog(b1, this.obstacles.bumpers, b1Stunned, activeBounds);
      resolveWorkerAntiStuckWatchdog(b2, this.obstacles.bumpers, b2Stunned, activeBounds);

      clampBallVelocity(b1, b1Stunned, b1Staggered);
      clampBallVelocity(b2, b2Stunned, b2Staggered);
      sanitizeWorkerBall(b1, activeBounds);
      sanitizeWorkerBall(b2, activeBounds);
    }

    // Anti-Stall Failsafe: if both balls lose momentum simultaneously, trigger a subtle Arena Pulse toward center
    if (this.arenaPulseCooldown > 0) {
      this.arenaPulseCooldown = Math.max(0, this.arenaPulseCooldown - dt);
    }
    if (!b1.isDead && !b2.isDead && !b1Stunned && !b2Stunned) {
      const sp1 = Math.hypot(b1.vx, b1.vy);
      const sp2 = Math.hypot(b2.vx, b2.vy);
      if (sp1 < 4.8 && sp2 < 4.8) {
        this.stallTimer += dt;
        if (this.stallTimer >= 0.85 && this.arenaPulseCooldown <= 0) {
          this.stallTimer = 0;
          this.arenaPulseCooldown = 2.2;
          const cx = (ARENA_INNER_LEFT + ARENA_INNER_RIGHT) * 0.5;
          const cy = (ARENA_INNER_TOP + ARENA_INNER_BOTTOM) * 0.5;
          const nudge = (b: RoomBallPhysics, twist: number) => {
            const dx = cx - b.x;
            const dy = cy - b.y;
            const d = Math.hypot(dx, dy) || 1;
            const nx = dx / d;
            const ny = dy / d;
            const vxDir = nx * 0.88 - ny * twist * 0.28;
            const vyDir = ny * 0.88 + nx * twist * 0.28;
            const m = Math.hypot(vxDir, vyDir) || 1;
            b.vx = (vxDir / m) * 13.2;
            b.vy = (vyDir / m) * 13.2;
          };
          nudge(b1, 1);
          nudge(b2, -1);
        }
      } else {
        this.stallTimer = 0;
      }
    } else {
      this.stallTimer = 0;
    }

    if (b1.health <= 0) b1.isDead = true;
    if (b2.health <= 0) b2.isDead = true;

    let roundEndReason: 'knockout' | 'timeout' = 'knockout';
    if (!b1.isDead && !b2.isDead && this.roundTimer >= MATCH_ROUND_MAX_SECONDS) {
      roundEndReason = 'timeout';
      if (b1.health <= b2.health) {
        b1.health = 0;
        b1.isDead = true;
      } else {
        b2.health = 0;
        b2.isDead = true;
      }
    }

    const p1Cd = this.computeBallCooldownTelemetry(b1, nowMs);
    const p2Cd = this.computeBallCooldownTelemetry(b2, nowMs);
    b1.abilityProgress = p1Cd.progress;
    b1.abilityRemaining = p1Cd.remaining;
    b1.abilityActive = p1Cd.active;
    b1.abilityStatusText = p1Cd.statusText;
    b2.abilityProgress = p2Cd.progress;
    b2.abilityRemaining = p2Cd.remaining;
    b2.abilityActive = p2Cd.active;
    b2.abilityStatusText = p2Cd.statusText;

    const snapshot = {
      roundTimer: this.roundTimer,
      roundSeed: this.roundSeed,
      kineticHeat: this.kineticHeat,
      arenaInset,
      obstacleVariant: this.obstacleVariant,
      bumperFlash: this.obstacles.bumpers.reduce((maxF, b) => Math.max(maxF, b.flashTimer), 0),
      bumperFlashes: this.obstacles.bumpers.map((b) => b.flashTimer),
      padFlashes: this.obstacles.speedPads.map((p) => p.flashTimer),
      serverTime: nowMs,
      p1: {
        x: b1.x,
        y: b1.y,
        vx: b1.vx,
        vy: b1.vy,
        angularVelocity: b1.angularVelocity || 0,
        mass: b1.mass,
        characterId: b1.characterId,
        speedMultiplier: b1.speedMultiplier,
        health: b1.health,
        hitbox: b1.hitbox,
        parryActive: b1.parryActive,
        dodgeActive: b1.dodgeActive,
        phaseActive: Boolean(b1.phaseActive),
        stunActive: (b1.stunUntil || 0) > nowMs,
        staggerActive: (b1.staggerUntil || 0) > nowMs,
        perfectLaunch: Boolean(b1.hasPerfectLaunch),
        boostActive: (b1.boostUntil || 0) > nowMs,
        magmaSlowActive: (b1.magmaSlowUntil || 0) > nowMs,
        isDead: b1.isDead,
        abilityCooldownMs: p1Cd.cooldownMs,
        abilityRemainingMs: p1Cd.remainingMs,
        abilityProgress: p1Cd.progress,
        abilityRemaining: p1Cd.remaining,
        abilityActive: p1Cd.active,
        abilityStatusText: p1Cd.statusText,
      },
      p2: {
        x: b2.x,
        y: b2.y,
        vx: b2.vx,
        vy: b2.vy,
        angularVelocity: b2.angularVelocity || 0,
        mass: b2.mass,
        characterId: b2.characterId,
        speedMultiplier: b2.speedMultiplier,
        health: b2.health,
        hitbox: b2.hitbox,
        parryActive: b2.parryActive,
        dodgeActive: b2.dodgeActive,
        phaseActive: Boolean(b2.phaseActive),
        stunActive: (b2.stunUntil || 0) > nowMs,
        staggerActive: (b2.staggerUntil || 0) > nowMs,
        perfectLaunch: Boolean(b2.hasPerfectLaunch),
        boostActive: (b2.boostUntil || 0) > nowMs,
        magmaSlowActive: (b2.magmaSlowUntil || 0) > nowMs,
        isDead: b2.isDead,
        abilityCooldownMs: p2Cd.cooldownMs,
        abilityRemainingMs: p2Cd.remainingMs,
        abilityProgress: p2Cd.progress,
        abilityRemaining: p2Cd.remaining,
        abilityActive: p2Cd.active,
        abilityStatusText: p2Cd.statusText,
      },
    };

    // Broadcast authoritative 30Hz state to Player 1 and Player 2
    const packet = JSON.stringify({ type: 'game_state', payload: snapshot });
    if (this.p1.socket?.readyState === 1) {
      this.p1.socket.send(packet);
    }
    if (this.p2.socket?.readyState === 1) {
      this.p2.socket.send(packet);
    }

    if (b1.isDead || b2.isDead) {
      this.phase = 'FINISHER';
      this.stopPhysicsLoop();
      const authoritativeLoser: 'p1' | 'p2' =
        b1.isDead && !b2.isDead
          ? 'p1'
          : b2.isDead && !b1.isDead
          ? 'p2'
          : b1.health <= b2.health
          ? 'p1'
          : 'p2';
      this.pendingAuthoritativeLoser = authoritativeLoser;
      this.clearRoundFinishTimer();
      this.roundFinishTimerId = setTimeout(() => {
        void this.concludeRoundAuthoritatively(authoritativeLoser, roundEndReason);
      }, 2200);
    }
  }

  private async concludeRoundAuthoritatively(
    loserSide: 'p1' | 'p2',
    reason: 'knockout' | 'timeout' | 'forfeit' = 'knockout'
  ): Promise<void> {
    if (!this.p1 || !this.p2 || this.roundLossProcessed || this.phase === 'MATCH_OVER') {
      return;
    }
    this.roundLossProcessed = true;
    this.pendingAuthoritativeLoser = null;
    this.clearRoundFinishTimer();
    this.stopPhysicsLoop();

    const winnerSide: 'p1' | 'p2' = loserSide === 'p1' ? 'p2' : 'p1';
    this.scores[winnerSide] += 1;
    this.hearts[loserSide] = Math.max(0, this.hearts[loserSide] - 1);

    if (this.hearts[loserSide] > 0 && this.scores[winnerSide] < MATCH_WIN_SCORE_LIMIT) {
      this.drafts = { p1: null, p2: null };
      this.roundNumber += 1;
      this.roundTimer = 0;
      this.kineticHeat = 0;
      this.stallTimer = 0;
      this.arenaPulseCooldown = 0;
      this.roundSeed = deriveWorkerRoundSeed(this.matchSeed, this.roundNumber);
      this.obstacleVariant = Math.floor(createWorkerSeededRng(this.roundSeed)() * WORKER_ARENA_LAYOUT_COUNT);
      this.obstacles = generateWorkerRoundObstacles(this.obstacleVariant);
      this.p1.ball = this.createInitialBall('p1', this.startingHealth, this.p1.characterId);
      this.p2.ball = this.createInitialBall('p2', this.startingHealth, this.p2.characterId);

      if (this.preselectedCharacters) {
        this.phase = 'LAUNCH';
        this.roundLossProcessed = false;
        this.broadcast('enter_launch_phase', {
          p1Character: this.p1.characterId,
          p2Character: this.p2.characterId,
          room: this.roomId,
          roomId: this.roomId,
          arena: this.arena,
          startingHealth: this.startingHealth,
          obstacleVariant: this.obstacleVariant,
          roundSeed: this.roundSeed,
          hearts: { ...this.hearts },
          scores: { ...this.scores },
          roundNumber: this.roundNumber,
          winnerSide,
          loserSide,
          p1Username: this.p1.username,
          p2Username: this.p2.username,
          p1Info: {
            name: this.p1.username,
            username: this.p1.username,
            ballType: this.p1.characterId,
            characterId: this.p1.characterId,
          },
          p2Info: {
            name: this.p2.username,
            username: this.p2.username,
            ballType: this.p2.characterId,
            characterId: this.p2.characterId,
          },
        });
      } else {
        this.phase = 'DRAFT';
        this.broadcast('start_new_draft', {
          roomId: this.roomId,
          room: this.roomId,
          hearts: { ...this.hearts },
          scores: { ...this.scores },
          loserSide,
          winnerSide,
          roundNumber: this.roundNumber,
        });
      }
      return;
    }

    this.phase = 'MATCH_OVER';
    const winnerRole: 'Player 1' | 'Player 2' = winnerSide === 'p1' ? 'Player 1' : 'Player 2';
    const winnerUsername = winnerSide === 'p1' ? this.p1.username : this.p2.username;
    const eloResults = await this.finalizeMatchInD1(winnerSide, reason === 'knockout');

    this.broadcast('match_over', {
      matchId: this.matchId,
      roomId: this.roomId,
      room: this.roomId,
      arena: this.arena,
      arenaId: this.arena,
      hearts: { ...this.hearts },
      scores: { ...this.scores },
      loserSide,
      winnerSide,
      winnerRole,
      winnerUsername,
      reason,
      eloResults,
    });
  }

  private async finalizeMatchInD1(
    winnerSide: 'p1' | 'p2',
    hadKo: boolean = true
  ): Promise<{
    p1: EloSideOutcome | null;
    p2: EloSideOutcome | null;
  } | null> {
    if (this.matchRewardsProcessed || !this.p1 || !this.p2) return null;
    this.matchRewardsProcessed = true;

    const winnerSlot = winnerSide === 'p1' ? this.p1 : this.p2;
    const loserSlot = winnerSide === 'p1' ? this.p2 : this.p1;
    const elapsedSec =
      this.matchStartedAtMs > 0 ? Math.max(this.roundTimer, (Date.now() - this.matchStartedAtMs) / 1000) : this.roundTimer;

    const settlement = await settleMatchOutcomeInD1(this.env.DB, this.env, {
      matchId: this.matchId || undefined,
      winnerUserId: winnerSlot.userId,
      loserUserId: loserSlot.userId,
      elapsedSec,
      hadKo,
    });

    if (settlement.winnerUser && winnerSlot.socket) {
      sendWs(winnerSlot.socket, 'wallet_updated', settlement.winnerUser.coins);
      sendWs(winnerSlot.socket, 'unlocked_balls_updated', settlement.winnerUser.unlockedBalls);
      sendWs(winnerSlot.socket, 'progression_updated', {
        wins: settlement.winnerUser.wins,
        losses: settlement.winnerUser.losses,
        eloRating: settlement.winnerUser.eloRating,
      });
    }

    if (settlement.loserUser && loserSlot.socket) {
      sendWs(loserSlot.socket, 'wallet_updated', settlement.loserUser.coins);
      sendWs(loserSlot.socket, 'unlocked_balls_updated', settlement.loserUser.unlockedBalls);
      sendWs(loserSlot.socket, 'progression_updated', {
        wins: settlement.loserUser.wins,
        losses: settlement.loserUser.losses,
        eloRating: settlement.loserUser.eloRating,
      });
    }

    return {
      p1: winnerSide === 'p1' ? settlement.winnerOutcome : settlement.loserOutcome,
      p2: winnerSide === 'p2' ? settlement.winnerOutcome : settlement.loserOutcome,
    };
  }

  private async handleDisconnect(slot: RoomPlayerSlot, closedSocket: WorkerWebSocket): Promise<void> {
    if (slot.socket !== closedSocket) return;
    slot.socket = null;

    const opponent = this.getOpponentSlot(slot);
    if (!opponent) {
      this.stopPhysicsLoop();
      this.clearRoundFinishTimer();
      return;
    }

    this.clearRoundFinishTimer();
    this.stopPhysicsLoop();

    let eloResults: { p1: EloSideOutcome | null; p2: EloSideOutcome | null } | null = null;
    const matchWasActive = this.phase !== 'DRAFT' || this.roundNumber > 1;
    if (!this.matchRewardsProcessed && this.phase !== 'MATCH_OVER' && matchWasActive) {
      this.scores[opponent.side] = Math.max(this.scores[opponent.side], 1);
      this.hearts[slot.side] = 0;
      eloResults = await this.finalizeMatchInD1(opponent.side, false);
    }

    this.phase = 'MATCH_OVER';
    sendWs(opponent.socket, 'opponent_disconnected', {
      matchId: this.matchId,
      room: this.roomId,
      winnerSide: opponent.side,
      loserSide: slot.side,
      winnerRole: opponent.role,
      winnerUsername: opponent.username,
      scores: { ...this.scores },
      hearts: { ...this.hearts },
      eloResults,
    });
  }

  private async handleClientMessage(slot: RoomPlayerSlot, raw: unknown): Promise<void> {
    const check = validateWsFrame(raw, GAMEROOM_WS_ALLOWED_COMMANDS);
    if (!check.ok) {
      try {
        slot.socket?.close(check.closeCode, check.reason);
      } catch {
        // Socket already closed
      }
      return;
    }
    this.touchActivity();
    const msg = check.msg;
    const opponent = this.getOpponentSlot(slot);

    switch (msg.type) {
      case 'ping_check': {
        sendWs(slot.socket, 'pong_check', msg.payload, msg.requestId);
        return;
      }

      case 'purchase_character': {
        const charId = String(msg.payload?.characterId || msg.payload?.ballId || '').trim();
        const cost = getAuthoritativeCharacterCost(charId);
        const result = await purchaseCharacterInD1(this.env.DB, this.env, slot.userId, charId, cost);
        if (!result.ok || !result.user) {
          sendWs(slot.socket, 'purchase_error', { characterId: charId, error: result.error }, msg.requestId);
          return;
        }
        sendWs(slot.socket, 'wallet_updated', result.user.coins, msg.requestId);
        sendWs(slot.socket, 'unlocked_balls_updated', result.user.unlockedBalls);
        sendWs(slot.socket, 'purchase_success', {
          ok: true,
          coins: result.user.coins,
          unlockedBalls: result.user.unlockedBalls,
        }, msg.requestId);
        return;
      }

      case 'reroll_draft': {
        const result = await rerollDraftInD1(this.env.DB, this.env, slot.userId);
        if (!result.ok || !result.user) {
          sendWs(slot.socket, 'purchase_error', { error: result.error }, msg.requestId);
          return;
        }
        sendWs(slot.socket, 'wallet_updated', result.user.coins, msg.requestId);
        sendWs(slot.socket, 'reroll_success', { ok: true, coins: result.user.coins }, msg.requestId);
        return;
      }

      case 'lock_draft': {
        if (!this.p1 || !this.p2) return;
        const selectedBall = typeof msg.payload?.ballId === 'string' ? msg.payload.ballId.trim().slice(0, 32) : '';
        if (!selectedBall) return;

        const providedName =
          typeof msg.payload?.username === 'string' && msg.payload.username.trim()
            ? msg.payload.username.trim().slice(0, 12)
            : typeof msg.payload?.name === 'string' && msg.payload.name.trim()
            ? msg.payload.name.trim().slice(0, 12)
            : '';
        if (providedName) slot.username = providedName;
        slot.characterId = selectedBall;
        slot.ballType = selectedBall;

        if (slot.side === 'p1') {
          this.drafts.p1 = selectedBall;
          // Server owns arena authority: never allow client draft lock to overwrite server-rolled arena
          if (Number.isFinite(Number(msg.payload?.startingHealth))) {
            this.startingHealth = clamp(Number(msg.payload?.startingHealth), 50, 200);
          }
        } else {
          this.drafts.p2 = selectedBall;
        }

        sendWs(opponent?.socket, 'opponent_draft_locked', {
          roomId: this.roomId,
          playerSide: slot.side,
          ballId: selectedBall,
        });

        if (this.drafts.p1 !== null && this.drafts.p2 !== null) {
          const p1Character = this.drafts.p1;
          const p2Character = this.drafts.p2;
          this.p1.characterId = p1Character;
          this.p1.ballType = p1Character;
          this.p2.characterId = p2Character;
          this.p2.ballType = p2Character;
          this.roundLossProcessed = false;
          this.roundTimer = 0;
          this.kineticHeat = 0;
          this.roundSeed = deriveWorkerRoundSeed(this.matchSeed, this.roundNumber);
          this.obstacleVariant = Math.floor(createWorkerSeededRng(this.roundSeed)() * WORKER_ARENA_LAYOUT_COUNT);
          this.obstacles = generateWorkerRoundObstacles(this.obstacleVariant);
          this.p1.ball = this.createInitialBall('p1', this.startingHealth, p1Character);
          this.p2.ball = this.createInitialBall('p2', this.startingHealth, p2Character);
          this.phase = 'LAUNCH';

          this.broadcast('enter_launch_phase', {
            matchId: this.matchId,
            p1Character,
            p2Character,
            room: this.roomId,
            roomId: this.roomId,
            arena: this.arena,
            arenaId: this.arena,
            startingHealth: this.startingHealth,
            obstacleVariant: this.obstacleVariant,
            roundSeed: this.roundSeed,
            hearts: { ...this.hearts },
            roundNumber: this.roundNumber,
            p1Username: this.p1.username,
            p2Username: this.p2.username,
            p1Info: { name: this.p1.username, username: this.p1.username, ballType: p1Character, characterId: p1Character },
            p2Info: { name: this.p2.username, username: this.p2.username, ballType: p2Character, characterId: p2Character },
          });

          this.drafts = { p1: null, p2: null };
        }
        return;
      }

      case 'launch_lock': {
        if (!this.p1 || !this.p2) return;
        const rawAngle = Number(msg.payload?.angle ?? msg.payload?.launchAngle ?? 0);
        const angle = Number.isFinite(rawAngle) ? rawAngle : 0;
        const sweetAngle = Math.atan2(
          opponent ? opponent.ball.y - slot.ball.y : 0,
          opponent ? opponent.ball.x - slot.ball.x : slot.side === 'p1' ? 1 : -1
        );
        const angleDiff = Math.atan2(Math.sin(angle - sweetAngle), Math.cos(angle - sweetAngle));
        const isPerfectLaunch = Boolean(msg.payload?.isPerfectLaunch) && Math.abs(angleDiff) <= 0.14;
        const rawSpin = Number(msg.payload?.launchSpin ?? msg.payload?.spin ?? 0);
        const launchSpin = Number.isFinite(rawSpin) ? clamp(rawSpin, -28, 28) : 0;
        slot.ball.launchAngle = angle;
        slot.ball.launchSpin = launchSpin;
        slot.ball.launchLocked = true;
        slot.ball.hasPerfectLaunch = isPerfectLaunch;

        sendWs(opponent?.socket, 'opponent_launch_locked', {
          role: slot.role,
          angle,
          launchSpin,
          isPerfectLaunch,
        });

        if (this.p1.ball.launchLocked && this.p2.ball.launchLocked && this.phase === 'LAUNCH') {
          const p1Angle = this.p1.ball.launchAngle;
          const p2Angle = this.p2.ball.launchAngle;
          const p1Spin = this.p1.ball.launchSpin || 0;
          const p2Spin = this.p2.ball.launchSpin || 0;
          const p1Perfect = Boolean(this.p1.ball.hasPerfectLaunch);
          const p2Perfect = Boolean(this.p2.ball.hasPerfectLaunch);
          this.p1.ball = this.createInitialBall('p1', this.startingHealth, this.p1.characterId);
          this.p2.ball = this.createInitialBall('p2', this.startingHealth, this.p2.characterId);
          this.p1.ball.launchAngle = p1Angle;
          this.p1.ball.launchSpin = p1Spin;
          this.p1.ball.angularVelocity = p1Spin;
          this.p1.ball.launchLocked = true;
          this.p1.ball.hasPerfectLaunch = p1Perfect;
          if (p1Perfect) this.p1.ball.mass = this.p1.ball.baseMass * 1.15;
          const p1Speed = LAUNCH_SPEED * (p1Perfect ? 1.15 : 1.0);
          this.p1.ball.vx = Math.cos(p1Angle) * p1Speed;
          this.p1.ball.vy = Math.sin(p1Angle) * p1Speed;

          this.p2.ball.launchAngle = p2Angle;
          this.p2.ball.launchSpin = p2Spin;
          this.p2.ball.angularVelocity = p2Spin;
          this.p2.ball.launchLocked = true;
          this.p2.ball.hasPerfectLaunch = p2Perfect;
          if (p2Perfect) this.p2.ball.mass = this.p2.ball.baseMass * 1.15;
          const p2Speed = LAUNCH_SPEED * (p2Perfect ? 1.15 : 1.0);
          this.p2.ball.vx = Math.cos(p2Angle) * p2Speed;
          this.p2.ball.vy = Math.sin(p2Angle) * p2Speed;

          this.phase = 'PLAYING';
          this.roundTimer = 0;
          this.rallyHits = 0;
          this.kineticHeat = 0;
          this.obstacles = generateWorkerRoundObstacles(this.obstacleVariant);
          this.roundLossProcessed = false;

          this.broadcast('start_round', {
            matchId: this.matchId,
            room: this.roomId,
            arena: this.arena,
            arenaId: this.arena,
            roundNumber: this.roundNumber,
            obstacleVariant: this.obstacleVariant,
            roundSeed: this.roundSeed,
            hearts: { ...this.hearts },
            p1Angle: this.p1.ball.launchAngle,
            p2Angle: this.p2.ball.launchAngle,
            p1Spin,
            p2Spin,
            p1LaunchSpin: p1Spin,
            p2LaunchSpin: p2Spin,
            p1PerfectLaunch: p1Perfect,
            p2PerfectLaunch: p2Perfect,
            p1Character: this.p1.characterId,
            p2Character: this.p2.characterId,
            launchDelayMs: 250,
            serverTime: Date.now(),
          });

          // Hold physics tick for the synchronized 250ms "3-2-1 / GO" tension pulse so clients never experience a sudden teleport
          this.stopPhysicsLoop();
          this.launchPulseTimerId = setTimeout(() => {
            this.launchPulseTimerId = null;
            if (this.phase === 'PLAYING') {
              this.startPhysicsLoop();
            }
          }, 250);
        }
        return;
      }

      case 'USE_ABILITY':
      case 'use_ability': {
        if (!this.p1 || !this.p2 || this.phase !== 'PLAYING' || !opponent) return;
        if (slot.ball.isDead) return;
        const nowMs = Date.now();
        const stunRem = Math.max(0, (slot.ball.stunUntil || 0) - nowMs);
        if (stunRem > 0) {
          sendWs(slot.socket, 'ABILITY_COOLDOWN', {
            rejected: true,
            reason: 'STUNNED',
            characterId: slot.ball.characterId,
            remainingMs: stunRem,
            cooldownMs: slot.ball.abilityCooldownMs,
          });
          return;
        }

        const remainingMs = Math.max(0, (slot.ball.abilityNextReadyAt || 0) - nowMs);
        if (remainingMs > 0) {
          sendWs(slot.socket, 'ABILITY_COOLDOWN', {
            rejected: true,
            reason: 'ON_COOLDOWN',
            characterId: slot.ball.characterId,
            remainingMs,
            cooldownMs: slot.ball.abilityCooldownMs,
          });
          return;
        }

        const charId = slot.ball.characterId;
        const attr = getWorkerCharacterAttr(charId) || {
          mass: BALL_MASS,
          speedMultiplier: 1.0,
          abilityName: 'Special Surge',
          abilityCooldownMs: 3000,
          abilityDurationMs: 1200,
        };

        slot.ball.abilityCooldownMs = attr.abilityCooldownMs;
        slot.ball.abilityNextReadyAt = nowMs + attr.abilityCooldownMs;
        slot.ball.abilityActiveUntil = nowMs + attr.abilityDurationMs;

        const dx = opponent.ball.x - slot.ball.x;
        const dy = opponent.ball.y - slot.ball.y;
        const dist = Math.hypot(dx, dy) || 1;
        const dirX = dx / dist;
        const dirY = dy / dist;

        if (charId === 'cyberstriker') {
          slot.ball.boostUntil = nowMs + attr.abilityDurationMs;
          const speed = Math.hypot(slot.ball.vx, slot.ball.vy);
          const surgeAngle = speed > 1 ? Math.atan2(slot.ball.vy, slot.ball.vx) : Math.atan2(dy, dx);
          slot.ball.vx = Math.cos(surgeAngle) * 14.5;
          slot.ball.vy = Math.sin(surgeAngle) * 14.5;
          if (dist <= slot.ball.radius + opponent.ball.radius + 95) {
            opponent.ball.vx += dirX * 15.5;
            opponent.ball.vy += dirY * 15.5;
            if (!opponent.ball.dodgeActive && !opponent.ball.parryActive) {
              opponent.ball.health = Math.max(0, opponent.ball.health - 7.5);
            }
          }
        } else if (charId === 'moltenbrawler') {
          if (dist <= 135) {
            opponent.ball.magmaSlowUntil = Math.max(opponent.ball.magmaSlowUntil || 0, nowMs + 1600);
            if (!opponent.ball.dodgeActive && !opponent.ball.parryActive) {
              opponent.ball.health = Math.max(0, opponent.ball.health - 5.0);
            }
          }
        } else if (charId === 'voidphantom') {
          slot.ball.phaseUntil = nowMs + attr.abilityDurationMs;
          slot.ball.phaseActive = true;
        } else if (charId === 'teslaspark') {
          slot.ball.vx = dirX * 14.8;
          slot.ball.vy = dirY * 14.8;
          if (dist <= 220) {
            opponent.ball.stunUntil = Math.max(opponent.ball.stunUntil || 0, nowMs + 350);
            opponent.ball.vx *= 0.25;
            opponent.ball.vy *= 0.25;
            if (!opponent.ball.dodgeActive && !opponent.ball.parryActive) {
              opponent.ball.health = Math.max(0, opponent.ball.health - 5.5);
            }
          }
        }

        if (opponent.ball.health <= 0) {
          opponent.ball.isDead = true;
        }

        this.broadcast('ABILITY_USED', {
          side: slot.side,
          role: slot.role,
          characterId: charId,
          abilityName: attr.abilityName,
          cooldownMs: attr.abilityCooldownMs,
          durationMs: attr.abilityDurationMs,
          nextReadyAt: slot.ball.abilityNextReadyAt,
          casterX: slot.ball.x,
          casterY: slot.ball.y,
          targetX: opponent.ball.x,
          targetY: opponent.ball.y,
          serverTime: nowMs,
        });
        return;
      }

      case 'player_state': {
        if (!this.p1 || !this.p2 || this.phase !== 'PLAYING') return;
        const p = msg.payload || {};
        const nowMs = Date.now();

        // Update defensive stances & HUD telemetry for authoritative collision rules
        slot.ball.parryActive = Boolean(p.parryActive);
        slot.ball.dodgeActive = Boolean(p.dodgeActive);
        slot.ball.clientPhaseActive = Boolean(p.phaseActive);
        slot.ball.phaseActive = (slot.ball.phaseUntil || 0) > nowMs || Boolean(slot.ball.clientPhaseActive);
        if (opponent && p.magmaSlowApplied) {
          opponent.ball.magmaSlowUntil = Math.max(opponent.ball.magmaSlowUntil || 0, nowMs + 900);
        }
        if (Number.isFinite(Number(p.hitbox))) {
          slot.ball.hitbox = clamp(Number(p.hitbox), 16, 140);
        }
        if (!getWorkerCharacterAttr(slot.ball.characterId)) {
          if (Number.isFinite(Number(p.abilityProgress))) {
            slot.ball.abilityProgress = clamp(Number(p.abilityProgress), 0, 1);
          }
          if (Number.isFinite(Number(p.abilityRemaining))) {
            slot.ball.abilityRemaining = clamp(Number(p.abilityRemaining), 0, 30);
          }
          if (typeof p.abilityActive === 'boolean') {
            slot.ball.abilityActive = p.abilityActive;
          }
          if (typeof p.abilityStatusText === 'string') {
            slot.ball.abilityStatusText = p.abilityStatusText.slice(0, 12);
          }
        }

        // Apply bounded special ability damage reported against opponent (e.g. projectiles/slashes/lava burns)
        if (opponent && Number.isFinite(Number(p.abilityDamageDelta)) && Number(p.abilityDamageDelta) > 0) {
          const boundedDmg = clamp(Number(p.abilityDamageDelta), 0, 35);
          opponent.ball.health = Math.max(0, opponent.ball.health - boundedDmg);
          if (opponent.ball.health <= 0) {
            opponent.ball.isDead = true;
          }
        }

        const slotCd = this.computeBallCooldownTelemetry(slot.ball, nowMs);

        // Relay ability visual telemetry directly to opponent for smooth local VFX
        sendWs(opponent?.socket, 'opponent_state', {
          x: slot.ball.x,
          y: slot.ball.y,
          vx: slot.ball.vx,
          vy: slot.ball.vy,
          mass: slot.ball.mass,
          characterId: slot.ball.characterId,
          speedMultiplier: slot.ball.speedMultiplier,
          health: slot.ball.health,
          hitbox: slot.ball.hitbox,
          parryActive: slot.ball.parryActive,
          dodgeActive: slot.ball.dodgeActive,
          phaseActive: Boolean(slot.ball.phaseActive),
          stunActive: (slot.ball.stunUntil || 0) > nowMs,
          boostActive: (slot.ball.boostUntil || 0) > nowMs,
          magmaSlowActive: (slot.ball.magmaSlowUntil || 0) > nowMs,
          isDead: slot.ball.isDead,
          abilityCooldownMs: slotCd.cooldownMs,
          abilityRemainingMs: slotCd.remainingMs,
          abilityProgress: slotCd.progress,
          abilityRemaining: slotCd.remaining,
          abilityActive: slotCd.active,
          abilityStatusText: slotCd.statusText,
          timestamp: nowMs,
        });
        return;
      }

      case 'round_lost': {
        if (!this.p1 || !this.p2 || this.roundLossProcessed || this.phase === 'MATCH_OVER') return;

        const rawSide = typeof msg.payload?.loserSide === 'string' ? msg.payload.loserSide.trim().toLowerCase() : '';
        const requestedLoser: 'p1' | 'p2' | null =
          rawSide === 'p1' || rawSide === 'left' || rawSide === 'player 1'
            ? 'p1'
            : rawSide === 'p2' || rawSide === 'right' || rawSide === 'player 2'
            ? 'p2'
            : null;

        // Authoritative verification: never allow a client to spoof an alive opponent's defeat.
        let authoritativeLoser: 'p1' | 'p2' | null = this.pendingAuthoritativeLoser;
        if (!authoritativeLoser) {
          const b1Dead = this.p1.ball.isDead || this.p1.ball.health <= 0;
          const b2Dead = this.p2.ball.isDead || this.p2.ball.health <= 0;
          if (b1Dead && !b2Dead) {
            authoritativeLoser = 'p1';
          } else if (b2Dead && !b1Dead) {
            authoritativeLoser = 'p2';
          } else if (b1Dead && b2Dead) {
            authoritativeLoser = this.p1.ball.health <= this.p2.ball.health ? 'p1' : 'p2';
          } else if (this.roundTimer >= MATCH_ROUND_MAX_SECONDS) {
            authoritativeLoser = this.p1.ball.health <= this.p2.ball.health ? 'p1' : 'p2';
          } else if (requestedLoser === slot.side) {
            // Player can only concede their own side if both balls are still alive
            authoritativeLoser = slot.side;
          } else {
            // Reject spoofed claim against healthy opponent
            return;
          }
        }

        await this.concludeRoundAuthoritatively(
          authoritativeLoser,
          this.roundTimer >= MATCH_ROUND_MAX_SECONDS ? 'timeout' : 'knockout'
        );
        return;
      }

      case 'submit_match_telemetry': {
        if (!this.matchId || !msg.payload) return;
        const telemetry: SignedOnlineTelemetryPayload = {
          matchId: typeof msg.payload.matchId === 'string' ? msg.payload.matchId.trim().slice(0, 64) : '',
          durationSec: clamp(Number(msg.payload.durationSec) || 0, 0, 3600),
          roundsWon: clamp(Math.floor(Number(msg.payload.roundsWon) || 0), 0, 10),
          hitsLanded: clamp(Math.floor(Number(msg.payload.hitsLanded) || 0), 0, 1000),
          koCount: clamp(Math.floor(Number(msg.payload.koCount) || 0), 0, 10),
          signature: typeof msg.payload.signature === 'string' ? msg.payload.signature.trim() : '',
        };
        if (telemetry.matchId !== this.matchId) return;
        const valid = await verifyOnlineTelemetrySignature(slot.userId, telemetry, this.env);
        if (!valid) return;
        const col = slot.side === 'p1' ? 'p1_telemetry' : 'p2_telemetry';
        await ensureUsersGoogleSchema(this.env.DB);
        await this.env.DB
          .prepare(`UPDATE matches SET ${col} = ? WHERE id = ?`)
          .bind(JSON.stringify({ ...telemetry, submittedAt: Date.now() }), this.matchId)
          .run();
        sendWs(slot.socket, 'telemetry_ack', { ok: true, matchId: this.matchId }, msg.requestId);
        return;
      }

      case 'request_rematch': {
        if (!this.p1 || !this.p2) return;
        slot.readyForRematch = true;
        if (this.p1.readyForRematch && this.p2.readyForRematch) {
          this.clearRoundFinishTimer();
          this.stopPhysicsLoop();
          this.p1.readyForRematch = false;
          this.p2.readyForRematch = false;
          this.hearts = { p1: 3, p2: 3 };
          this.scores = { p1: 0, p2: 0 };
          this.roundNumber = 1;
          this.roundTimer = 0;
          this.matchStartedAtMs = Date.now();
          this.roundLossProcessed = false;
          this.matchRewardsProcessed = false;
          this.pendingAuthoritativeLoser = null;
          this.phase = 'LAUNCH';
          this.kineticHeat = 0;
          this.matchId = crypto.randomUUID();
          this.matchSeed = hashWorkerSeed(`${this.roomId}:rematch:${this.matchId}:${Date.now()}`);
          this.arena = pickAuthoritativeArena(this.matchSeed);
          this.roundSeed = deriveWorkerRoundSeed(this.matchSeed, this.roundNumber);
          this.obstacleVariant = Math.floor(createWorkerSeededRng(this.roundSeed)() * WORKER_ARENA_LAYOUT_COUNT);
          this.obstacles = generateWorkerRoundObstacles(this.obstacleVariant);
          this.p1.ball = this.createInitialBall('p1', this.startingHealth, this.p1.characterId);
          this.p2.ball = this.createInitialBall('p2', this.startingHealth, this.p2.characterId);

          await registerActiveMatchInD1(this.env.DB, {
            matchId: this.matchId,
            roomKeyHash: this.roomKeyHash || this.roomId,
            p1UserId: this.p1.userId,
            p2UserId: this.p2.userId,
            arenaId: this.arena,
            matchSeed: this.matchSeed,
          });

          const rematchPayload = {
            matchId: this.matchId,
            room: this.roomId,
            roomId: this.roomId,
            arena: this.arena,
            arenaId: this.arena,
            matchSeed: this.matchSeed,
            obstacleVariant: this.obstacleVariant,
            roundSeed: this.roundSeed,
            hearts: { ...this.hearts },
            scores: { ...this.scores },
            p1Character: this.p1.characterId,
            p2Character: this.p2.characterId,
          };
          this.broadcast('match_start', rematchPayload);
          this.broadcast('rematch_started', rematchPayload);
        } else {
          sendWs(opponent?.socket, 'opponent_rematch_ready', { role: slot.role });
        }
        return;
      }

      case 'chat_message': {
        const text = typeof msg.payload?.text === 'string' ? msg.payload.text.slice(0, 160) : '';
        if (text.trim()) {
          sendWs(opponent?.socket, 'opponent_chat', {
            text,
            senderName: slot.username,
            senderRole: slot.role,
          });
        }
        return;
      }

      case 'tactical_ping': {
        const x = Number.isFinite(Number(msg.payload?.x))
          ? clamp(Number(msg.payload?.x), ARENA_INNER_LEFT + 20, ARENA_INNER_RIGHT - 20)
          : CANVAS_W / 2;
        const y = Number.isFinite(Number(msg.payload?.y))
          ? clamp(Number(msg.payload?.y), ARENA_INNER_TOP + 20, ARENA_INNER_BOTTOM - 20)
          : CANVAS_H / 2;
        sendWs(opponent?.socket, 'opponent_ping', {
          x,
          y,
          sector: typeof msg.payload?.sector === 'string' ? msg.payload.sector.slice(0, 24) : 'ARENA',
          color: typeof msg.payload?.color === 'string' ? msg.payload.color.slice(0, 24) : '#f97316',
          senderName: slot.username,
          senderRole: slot.role,
        });
        return;
      }

      case 'player_emote': {
        const emoteId = typeof msg.payload?.emoteId === 'string' ? msg.payload.emoteId.slice(0, 24) : 'gg';
        sendWs(opponent?.socket, 'opponent_emote', {
          emoteId,
          senderName: slot.username,
          senderRole: slot.role,
        });
      }
    }
  }
}
