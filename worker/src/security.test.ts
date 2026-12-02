import test from 'node:test';
import assert from 'node:assert/strict';
import workerDefault, { type Env } from './index';
import {
  AUTHORITATIVE_ARENA_IDS,
  GAMEROOM_WS_ALLOWED_COMMANDS,
  MATCHMAKER_WS_ALLOWED_COMMANDS,
  MAX_LOCAL_SYNC_COINS_PER_HOUR,
  MAX_WS_FRAME_BYTES,
  ROOM_CODE_REGEX,
  SECURITY_CSP_HEADER,
  WALLET_WS_ALLOWED_COMMANDS,
  buildCanonicalLocalSyncMessage,
  buildCanonicalOnlineTelemetryMessage,
  checkIpRateLimit,
  clearRateLimitBucketsForTest,
  computeAuthoritativeMatchReward,
  decryptBalance,
  deriveHashedRoomKey,
  deriveUserSyncSecret,
  encryptBalance,
  generateSecureRoomCode,
  hashGoogleSub,
  hmacSha256Hex,
  isOriginAllowed,
  normalizeAndValidateRoomCode,
  pickAuthoritativeArena,
  sanitizeAvatarUrl,
  signGuestUuid,
  validateWsFrame,
  verifyGuestUuid,
  verifyLocalSyncBatchChecksum,
  verifyOnlineTelemetrySignature,
  type LocalSyncMatchItem,
  type SecurityEnv,
} from './security';

const TEST_ENV: SecurityEnv = {
  JWT_SECRET: 'unit_test_jwt_secret_key_32_bytes_min',
  GUEST_HMAC_SECRET: 'unit_test_guest_hmac_secret_32_bytes',
  BALANCE_ENC_KEY: 'unit_test_balance_enc_key_32_bytes_ok',
  LOCAL_SYNC_HMAC_SECRET: 'unit_test_local_sync_hmac_32_bytes_ok',
  ALLOWED_ORIGIN: 'https://stack-09017.github.io,https://custom.example.com',
};

function createMockWorkerEnv(): Env {
  const users = new Map<string, Record<string, unknown>>();
  const ledger: Record<string, unknown>[] = [];

  const createStatement = (query: string, bound: unknown[] = []) => {
    const stmt = {
      bind: (...values: unknown[]) => createStatement(query, values),
      first: async <T = Record<string, unknown>>(): Promise<T | null> => {
        if (query.startsWith('PRAGMA table_info(users)')) return null;
        if (query.includes('FROM users WHERE id = ?')) {
          return (users.get(String(bound[0])) as T | undefined) ?? null;
        }
        if (query.includes('FROM users WHERE username = ?')) {
          const target = String(bound[0]).toLowerCase();
          for (const u of users.values()) {
            if (String(u.username || '').toLowerCase() === target) return u as T;
          }
          return null;
        }
        if (query.includes('COALESCE(SUM(coins_awarded), 0) AS earned')) {
          const uid = String(bound[0]);
          const sum = ledger
            .filter((r) => r.user_id === uid)
            .reduce((acc, r) => acc + Number(r.coins_awarded || 0), 0);
          return { earned: sum } as unknown as T;
        }
        if (query.includes('FROM local_sync_ledger WHERE user_id = ? AND match_id = ?')) {
          const uid = String(bound[0]);
          const mid = String(bound[1]);
          const found = ledger.find((r) => r.user_id === uid && r.match_id === mid);
          return (found as T | undefined) ?? null;
        }
        return null;
      },
      all: async <T = Record<string, unknown>>() => {
        if (query.startsWith('PRAGMA table_info(users)')) {
          return {
            results: [
              'id',
              'username',
              'password_hash',
              'google_sub',
              'avatar_url',
              'coins',
              'encrypted_balance',
              'is_guest',
              'guest_hmac',
              'unlocked_balls',
              'selected_character_id',
              'wins',
              'losses',
              'elo_rating',
            ].map((name) => ({ name })) as unknown as T[],
            success: true,
            meta: {},
          };
        }
        return { results: [] as T[], success: true, meta: {} };
      },
      run: async () => {
        if (query.includes('INSERT INTO users') && query.includes('guest_hmac')) {
          const [id, username, encBal, guestHmac, elo] = bound;
          users.set(String(id), {
            id: String(id),
            username: String(username),
            password_hash: null,
            google_sub: null,
            avatar_url: null,
            coins: 0,
            encrypted_balance: String(encBal),
            is_guest: 1,
            guest_hmac: String(guestHmac),
            unlocked_balls: '[]',
            selected_character_id: 'cyberstriker',
            wins: 0,
            losses: 0,
            elo_rating: Number(elo) || 1000,
          });
          return { results: [], success: true, meta: { changes: 1 } };
        }
        if (query.includes('INSERT INTO local_sync_ledger')) {
          const [id, userId, matchId, coinsAwarded, durationSec, didWin, hadKo] = bound;
          ledger.push({
            id: String(id),
            user_id: String(userId),
            match_id: String(matchId),
            coins_awarded: Number(coinsAwarded),
            duration_sec: Number(durationSec),
            did_win: Number(didWin),
            had_ko: Number(hadKo),
          });
          return { results: [], success: true, meta: { changes: 1 } };
        }
        if (query.includes('UPDATE users') && query.includes('coins = COALESCE(coins, 0) + ?')) {
          const [delta, encBal, winsAdd, lossesAdd, uid] = bound;
          const row = users.get(String(uid));
          if (row) {
            row.coins = Math.max(0, Number(row.coins || 0) + Number(delta || 0));
            row.encrypted_balance = String(encBal);
            row.wins = Number(row.wins || 0) + Number(winsAdd || 0);
            row.losses = Number(row.losses || 0) + Number(lossesAdd || 0);
          }
          return { results: [], success: true, meta: { changes: row ? 1 : 0 } };
        }
        return { results: [], success: true, meta: { changes: 1 } };
      },
    };
    return stmt;
  };

  const mockNamespace = {
    idFromName: (name: string) => ({ toString: () => name }),
    get: () => ({
      fetch: async () => new Response(JSON.stringify({ ok: true }), { status: 200 }),
    }),
  };

  return {
    ...TEST_ENV,
    DB: {
      prepare: (query: string) => createStatement(query),
      batch: async (stmts) => {
        const results = [];
        for (const s of stmts) {
          results.push(await s.run());
        }
        return results;
      },
    },
    MATCHMAKER: mockNamespace,
    GAME_ROOM: mockNamespace,
  } as Env;
}

test('CORS lockdown rejects unauthorized origins with 403 and allows configured domains with full security headers', async () => {
  clearRateLimitBucketsForTest();
  const env = createMockWorkerEnv();

  assert.equal(isOriginAllowed('https://stack-09017.github.io', TEST_ENV), true);
  assert.equal(isOriginAllowed('https://custom.example.com', TEST_ENV), true);
  assert.equal(isOriginAllowed('http://localhost:3000', TEST_ENV), true);
  assert.equal(isOriginAllowed('https://evil-attacker.example', TEST_ENV), false);
  assert.equal(isOriginAllowed('null', TEST_ENV), false);

  const badPreflight = await workerDefault.fetch(
    new Request('https://api.test/api/health', {
      method: 'OPTIONS',
      headers: { Origin: 'https://evil-attacker.example' },
    }),
    env
  );
  assert.equal(badPreflight.status, 403);
  assert.equal(badPreflight.headers.get('Access-Control-Allow-Origin'), null);
  assert.equal(badPreflight.headers.get('X-Frame-Options'), 'DENY');
  assert.equal(badPreflight.headers.get('X-Content-Type-Options'), 'nosniff');
  assert.equal(badPreflight.headers.get('Referrer-Policy'), 'strict-origin-when-cross-origin');
  assert.equal(badPreflight.headers.get('Content-Security-Policy'), SECURITY_CSP_HEADER);

  const goodPreflight = await workerDefault.fetch(
    new Request('https://api.test/api/health', {
      method: 'OPTIONS',
      headers: { Origin: 'https://stack-09017.github.io' },
    }),
    env
  );
  assert.equal(goodPreflight.status, 204);
  assert.equal(goodPreflight.headers.get('Access-Control-Allow-Origin'), 'https://stack-09017.github.io');
  assert.equal(goodPreflight.headers.get('Content-Security-Policy'), SECURITY_CSP_HEADER);
});

test('Token-bucket IP rate limiter enforces 5 WS/min and 30 HTTP/min ceilings and returns HTTP 429', async () => {
  clearRateLimitBucketsForTest();
  const now = 1_700_000_000_000;

  for (let i = 0; i < 5; i++) {
    const res = await checkIpRateLimit('203.0.113.10', 'ws', undefined, now);
    assert.equal(res.allowed, true);
  }
  const blockedWs = await checkIpRateLimit('203.0.113.10', 'ws', undefined, now);
  assert.equal(blockedWs.allowed, false);
  assert.ok(blockedWs.retryAfterSec >= 1);

  // Refills after 60s
  const refilledWs = await checkIpRateLimit('203.0.113.10', 'ws', undefined, now + 60_000);
  assert.equal(refilledWs.allowed, true);

  // HTTP 30/min bucket via worker.fetch
  const env = createMockWorkerEnv();
  for (let i = 0; i < 30; i++) {
    const res = await workerDefault.fetch(
      new Request('https://api.test/api/auth/me', {
        method: 'GET',
        headers: {
          Origin: 'https://stack-09017.github.io',
          'CF-Connecting-IP': '198.51.100.77',
        },
      }),
      env
    );
    assert.equal(res.status, 401); // Unauthenticated but not rate-limited yet
  }
  const throttled = await workerDefault.fetch(
    new Request('https://api.test/api/auth/me', {
      method: 'GET',
      headers: {
        Origin: 'https://stack-09017.github.io',
        'CF-Connecting-IP': '198.51.100.77',
      },
    }),
    env
  );
  assert.equal(throttled.status, 429);
  assert.ok(Number(throttled.headers.get('Retry-After')) >= 1);
});

test('Minimal PII hashing, avatar XSS validation, Guest HMAC signing, and AES-256-GCM balance envelope work securely', async () => {
  const hashed = await hashGoogleSub('11223344556677889900', TEST_ENV);
  assert.equal(hashed.length, 64);
  assert.notEqual(hashed, '11223344556677889900');

  assert.equal(
    sanitizeAvatarUrl('https://lh3.googleusercontent.com/a/photo=s96-c'),
    'https://lh3.googleusercontent.com/a/photo=s96-c'
  );
  assert.equal(sanitizeAvatarUrl('javascript:alert(1)'), null);
  assert.equal(sanitizeAvatarUrl('data:image/svg+xml,<svg/>'), null);
  assert.equal(sanitizeAvatarUrl('http://insecure.example/avatar.png'), null);

  const guestId = crypto.randomUUID();
  const sig = await signGuestUuid(guestId, TEST_ENV);
  assert.equal(await verifyGuestUuid(guestId, sig, TEST_ENV), true);
  assert.equal(await verifyGuestUuid(crypto.randomUUID(), sig, TEST_ENV), false);

  const encrypted = await encryptBalance(1250, guestId, TEST_ENV);
  assert.ok(encrypted.startsWith('v1:'));
  assert.equal(await decryptBalance(encrypted, guestId, TEST_ENV), 1250);
  // Cross-user AAD check rejects balance replay onto another user
  assert.equal(await decryptBalance(encrypted, crypto.randomUUID(), TEST_ENV), null);
});

test('Server-authoritative economy rejects <15s matches, blocks direct coin minting, and caps local sync at 600/hr', async () => {
  clearRateLimitBucketsForTest();
  assert.equal(computeAuthoritativeMatchReward(true, true, 14.9), 0);
  assert.equal(computeAuthoritativeMatchReward(true, false, 15.0), 50);
  assert.equal(computeAuthoritativeMatchReward(true, true, 22.5), 65);
  assert.equal(computeAuthoritativeMatchReward(false, false, 18.0), 20);

  const env = createMockWorkerEnv();
  // Create a verified guest session
  const guestRes = await workerDefault.fetch(
    new Request('https://api.test/api/auth/guest', {
      method: 'POST',
      headers: {
        Origin: 'https://stack-09017.github.io',
        'CF-Connecting-IP': '198.51.100.88',
      },
    }),
    env
  );
  assert.equal(guestRes.status, 201);
  const guestJson = (await guestRes.json()) as {
    token: string;
    user: { _id: string; coins: number };
    syncSecret: string;
  };
  assert.ok(guestJson.token);
  assert.ok(guestJson.syncSecret);

  // Direct client coin minting must be rejected with 403
  const mintAttempt = await workerDefault.fetch(
    new Request('https://api.test/api/economy/sync-local', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: 'https://stack-09017.github.io',
        Authorization: `Bearer ${guestJson.token}`,
        'CF-Connecting-IP': '198.51.100.88',
      },
      body: JSON.stringify({ addCoins: 99999 }),
    }),
    env
  );
  assert.equal(mintAttempt.status, 403);

  // Valid signed batch of 10 wins w/ KO (10 * 65 = 650 raw -> capped to 600/hr)
  const items: LocalSyncMatchItem[] = Array.from({ length: 10 }, (_, idx) => ({
    matchId: `bot_match_${idx}`,
    didWin: true,
    hadKo: true,
    durationSec: 24.5,
    hitsLanded: 9,
    roundsWon: 3,
    playedAt: 1700000000000 + idx * 1000,
  }));
  const nonce = 'nonce_abc_123';
  const canonical = buildCanonicalLocalSyncMessage(guestJson.user._id, nonce, items);
  const checksum = await hmacSha256Hex(canonical, guestJson.syncSecret);
  assert.equal(
    await verifyLocalSyncBatchChecksum(guestJson.user._id, nonce, items, checksum, TEST_ENV),
    true
  );

  const syncRes = await workerDefault.fetch(
    new Request('https://api.test/api/economy/sync-local', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: 'https://stack-09017.github.io',
        Authorization: `Bearer ${guestJson.token}`,
        'X-Sync-Signature': checksum,
        'CF-Connecting-IP': '198.51.100.88',
      },
      body: JSON.stringify({ nonce, matches: items, checksum }),
    }),
    env
  );
  assert.equal(syncRes.status, 200);
  const syncBody = (await syncRes.json()) as {
    coins: number;
    awarded: number;
    capped: boolean;
    hourlyRemaining: number;
  };
  assert.equal(syncBody.awarded, MAX_LOCAL_SYNC_COINS_PER_HOUR);
  assert.equal(syncBody.coins, MAX_LOCAL_SYNC_COINS_PER_HOUR);
  assert.equal(syncBody.capped, true);
  assert.equal(syncBody.hourlyRemaining, 0);

  // Verify online match telemetry HMAC verification
  const userKey = await deriveUserSyncSecret(guestJson.user._id, TEST_ENV);
  const telBase = {
    matchId: 'match-uuid-1',
    durationSec: 42.3,
    roundsWon: 3,
    hitsLanded: 14,
    koCount: 3,
  };
  const telSig = await hmacSha256Hex(
    buildCanonicalOnlineTelemetryMessage(guestJson.user._id, telBase),
    userKey
  );
  assert.equal(
    await verifyOnlineTelemetrySignature(guestJson.user._id, { ...telBase, signature: telSig }, TEST_ENV),
    true
  );
  assert.equal(
    await verifyOnlineTelemetrySignature(
      guestJson.user._id,
      { ...telBase, roundsWon: 99, signature: telSig },
      TEST_ENV
    ),
    false
  );
});

test('WebSocket validation enforces 4KB cap, command allowlists, room sanitization, hashed keys, and 10-arena authority', async () => {
  // 4KB cap
  const oversized = JSON.stringify({ type: 'chat_message', payload: { text: 'A'.repeat(MAX_WS_FRAME_BYTES) } });
  const overRes = validateWsFrame(oversized, GAMEROOM_WS_ALLOWED_COMMANDS);
  assert.equal(overRes.ok, false);
  if (!overRes.ok) assert.equal(overRes.closeCode, 1009);

  // Forbidden coin minting & unknown commands
  const mintWs = validateWsFrame(JSON.stringify({ type: 'addCoins', payload: { amount: 500 } }), WALLET_WS_ALLOWED_COMMANDS);
  assert.equal(mintWs.ok, false);
  if (!mintWs.ok) assert.equal(mintWs.closeCode, 1008);

  const nestedMintWs = validateWsFrame(
    JSON.stringify({ type: 'player_state', payload: { addCoins: 500 } }),
    GAMEROOM_WS_ALLOWED_COMMANDS
  );
  assert.equal(nestedMintWs.ok, false);

  const validWs = validateWsFrame(
    JSON.stringify({ type: 'JOIN_QUEUE', payload: { characterId: 'cyberstriker' } }),
    MATCHMAKER_WS_ALLOWED_COMMANDS
  );
  assert.equal(validWs.ok, true);

  // Room code sanitization & secure code generation
  assert.equal(normalizeAndValidateRoomCode(' ab12cd '), 'AB12CD');
  assert.equal(normalizeAndValidateRoomCode('bad_room!'), null);
  assert.equal(normalizeAndValidateRoomCode('AB'), null);
  assert.equal(normalizeAndValidateRoomCode('ABCDEFGHI'), null);
  for (let i = 0; i < 20; i++) {
    assert.match(generateSecureRoomCode(), ROOM_CODE_REGEX);
  }

  const hashedKey1 = await deriveHashedRoomKey('AB12CD', TEST_ENV);
  const hashedKey2 = await deriveHashedRoomKey('AB12CD', TEST_ENV);
  const hashedKeyOther = await deriveHashedRoomKey('ZZ99YY', TEST_ENV);
  assert.equal(hashedKey1, hashedKey2);
  assert.notEqual(hashedKey1, hashedKeyOther);
  assert.ok(hashedKey1.startsWith('rm_'));
  assert.ok(!hashedKey1.includes('AB12CD'));

  // Deterministic 10-arena authority
  assert.equal(AUTHORITATIVE_ARENA_IDS.length, 10);
  const seenArenas = new Set<string>();
  for (let seed = 0; seed < 10; seed++) {
    seenArenas.add(pickAuthoritativeArena(seed));
  }
  assert.equal(seenArenas.size, 10);
  assert.equal(pickAuthoritativeArena(42, 'volcanic_core'), 'volcanic_core');
  // Legacy 'Default' / 'Random' never leaks into authoritative arena roll
  assert.ok(AUTHORITATIVE_ARENA_IDS.includes(pickAuthoritativeArena(42, 'Default')));
  assert.ok(AUTHORITATIVE_ARENA_IDS.includes(pickAuthoritativeArena(42, 'Random')));
});
