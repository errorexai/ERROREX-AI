/**
 * ERROREX AI — Native Cloudflare Workers Backend (D1 + KV + R2)
 * Deploy with: npx wrangler deploy
 */

interface D1PreparedStatementLike {
  bind(...values: unknown[]): D1PreparedStatementLike;
  first<T = Record<string, unknown>>(colName?: string): Promise<T | null>;
  all<T = Record<string, unknown>>(): Promise<{ results?: T[] }>;
  run(): Promise<{ success: boolean }>;
}

interface D1DatabaseLike {
  prepare(query: string): D1PreparedStatementLike;
}

interface KVNamespaceLike {
  get(key: string): Promise<string | null>;
  put(key: string, value: string): Promise<void>;
  delete(key: string): Promise<void>;
}

interface R2BucketLike {
  put(key: string, value: string, options?: { httpMetadata?: { contentType?: string } }): Promise<unknown>;
  get(key: string): Promise<{ text(): Promise<string> } | null>;
  delete(key: string): Promise<void>;
}

export interface CloudflareWorkerEnv {
  DB: D1DatabaseLike;
  KV?: KVNamespaceLike;
  R2?: R2BucketLike;
  WORKER_SECRET?: string;
}

function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function constantTimeEqual(a: string, b: string): boolean {
  const enc = new TextEncoder();
  const bufA = enc.encode(a);
  const bufB = enc.encode(b);
  if (bufA.length !== bufB.length) return false;
  let diff = 0;
  for (let i = 0; i < bufA.length; i++) {
    diff |= bufA[i] ^ bufB[i];
  }
  return diff === 0;
}

async function ensureSchema(db: D1DatabaseLike): Promise<void> {
  await db
    .prepare(
      `CREATE TABLE IF NOT EXISTS errorex_accounts (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        email TEXT NOT NULL UNIQUE,
        password_hash TEXT NOT NULL,
        created_at TEXT NOT NULL
      )`
    )
    .run();
  await db
    .prepare(
      `CREATE TABLE IF NOT EXISTS errorex_profiles (
        user_id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        email TEXT NOT NULL,
        appearance TEXT NOT NULL DEFAULT 'dark',
        shine_color TEXT NOT NULL DEFAULT 'royal-gold',
        default_language TEXT NOT NULL DEFAULT 'English',
        updated_at TEXT NOT NULL,
        FOREIGN KEY (user_id) REFERENCES errorex_accounts(id) ON DELETE CASCADE
      )`
    )
    .run();
  await db
    .prepare(
      `CREATE TABLE IF NOT EXISTS errorex_workspaces (
        user_id TEXT PRIMARY KEY,
        settings TEXT NOT NULL DEFAULT '{}',
        threads TEXT NOT NULL DEFAULT '[]',
        active_thread_id TEXT,
        history TEXT NOT NULL DEFAULT '[]',
        favorites TEXT NOT NULL DEFAULT '[]',
        drafts TEXT NOT NULL DEFAULT '[]',
        notifications TEXT NOT NULL DEFAULT '[]',
        updated_at TEXT NOT NULL,
        FOREIGN KEY (user_id) REFERENCES errorex_accounts(id) ON DELETE CASCADE
      )`
    )
    .run();
  await db
    .prepare(
      `CREATE TABLE IF NOT EXISTS errorex_backups (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        label TEXT NOT NULL,
        payload TEXT NOT NULL,
        summary TEXT NOT NULL DEFAULT '{}',
        created_at TEXT NOT NULL,
        FOREIGN KEY (user_id) REFERENCES errorex_accounts(id) ON DELETE CASCADE
      )`
    )
    .run();
}

function safeJson<T>(raw: unknown, fallback: T): T {
  if (typeof raw !== 'string') return (raw as T) ?? fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export default {
  async fetch(request: Request, env: CloudflareWorkerEnv): Promise<Response> {
    const url = new URL(request.url);
    const path = url.pathname;

    if (request.method === 'GET' && (path === '/' || path === '/health')) {
      return jsonResponse({ status: 'ok', service: 'ERROREX AI Cloudflare Backend' });
    }

    const expectedSecret = (env.WORKER_SECRET || '').trim();
    if (!expectedSecret) {
      return jsonResponse({ error: 'WORKER_SECRET is not configured on Cloudflare Worker.' }, 500);
    }

    const authHeader = request.headers.get('authorization') || '';
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    if (!token || !constantTimeEqual(token, expectedSecret)) {
      return jsonResponse({ error: 'Unauthorized.' }, 401);
    }

    if (request.method !== 'POST') {
      return jsonResponse({ error: 'Method not allowed.' }, 405);
    }

    await ensureSchema(env.DB);
    const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;

    if (path === '/accounts/find-by-email') {
      const email = String(body.email || '').trim().toLowerCase();
      if (!email) return jsonResponse({ account: null });
      const row = await env.DB.prepare(
        'SELECT id, name, email, password_hash, created_at FROM errorex_accounts WHERE email = ? LIMIT 1'
      )
        .bind(email)
        .first<{ id: string; name: string; email: string; password_hash: string; created_at: string }>();
      if (!row) return jsonResponse({ account: null });
      return jsonResponse({
        account: {
          id: row.id,
          name: row.name,
          email: row.email,
          passwordHash: row.password_hash,
          createdAt: row.created_at,
        },
      });
    }

    if (path === '/accounts/find-by-id') {
      const id = String(body.id || '').trim();
      if (!id) return jsonResponse({ account: null });
      const row = await env.DB.prepare(
        'SELECT id, name, email, password_hash, created_at FROM errorex_accounts WHERE id = ? LIMIT 1'
      )
        .bind(id)
        .first<{ id: string; name: string; email: string; password_hash: string; created_at: string }>();
      if (!row) return jsonResponse({ account: null });
      return jsonResponse({
        account: {
          id: row.id,
          name: row.name,
          email: row.email,
          passwordHash: row.password_hash,
          createdAt: row.created_at,
        },
      });
    }

    if (path === '/accounts/create') {
      const id = String(body.id || '');
      const name = String(body.name || '');
      const email = String(body.email || '').toLowerCase();
      const passwordHash = String(body.passwordHash || '');
      const createdAt = String(body.createdAt || new Date().toISOString());
      const existing = await env.DB.prepare('SELECT id FROM errorex_accounts WHERE email = ? LIMIT 1')
        .bind(email)
        .first<{ id: string }>();
      if (existing) {
        return jsonResponse({ status: 'conflict' }, 409);
      }
      await env.DB.prepare(
        `INSERT INTO errorex_accounts (id, name, email, password_hash, created_at)
         VALUES (?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET name = excluded.name, email = excluded.email, password_hash = excluded.password_hash`
      )
        .bind(id, name, email, passwordHash, createdAt)
        .run();
      if (env.KV) {
        const kvAccount = { id, name, email, passwordHash, createdAt };
        await env.KV.put(`account:id:${id}`, JSON.stringify(kvAccount));
        await env.KV.put(`account:email:${email}`, JSON.stringify(kvAccount));
      }
      return jsonResponse({ status: 'created' }, 201);
    }

    if (path === '/profiles/upsert') {
      const userId = String(body.userId || '');
      const name = String(body.name || '');
      const email = String(body.email || '');
      const appearance = String(body.appearance || 'dark');
      const shineColor = String(body.shineColor || 'royal-gold');
      const defaultLanguage = String(body.defaultLanguage || 'English');
      const updatedAt = String(body.updatedAt || new Date().toISOString());
      await env.DB.prepare(
        `INSERT INTO errorex_profiles (user_id, name, email, appearance, shine_color, default_language, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(user_id) DO UPDATE SET
           name = excluded.name,
           email = excluded.email,
           appearance = excluded.appearance,
           shine_color = excluded.shine_color,
           default_language = excluded.default_language,
           updated_at = excluded.updated_at`
      )
        .bind(userId, name, email, appearance, shineColor, defaultLanguage, updatedAt)
        .run();
      if (env.KV) {
        await env.KV.put(
          `profile:${userId}`,
          JSON.stringify({ userId, name, email, appearance, shineColor, defaultLanguage, updatedAt })
        );
      }
      return jsonResponse({ ok: true });
    }

    if (path === '/workspaces/get') {
      const userId = String(body.userId || '');
      const row = await env.DB.prepare('SELECT * FROM errorex_workspaces WHERE user_id = ? LIMIT 1')
        .bind(userId)
        .first<Record<string, unknown>>();
      if (!row) {
        if (env.KV) {
          const kvRaw = await env.KV.get(`workspace:${userId}`);
          if (kvRaw) return jsonResponse({ workspace: safeJson(kvRaw, null) });
        }
        return jsonResponse({ workspace: null });
      }
      return jsonResponse({
        workspace: {
          settings: safeJson(row.settings, {}),
          threads: safeJson(row.threads, []),
          activeThreadId: typeof row.active_thread_id === 'string' ? row.active_thread_id : null,
          history: safeJson(row.history, []),
          favorites: safeJson(row.favorites, []),
          drafts: safeJson(row.drafts, []),
          notifications: safeJson(row.notifications, []),
          updatedAt: String(row.updated_at || new Date().toISOString()),
        },
      });
    }

    if (path === '/workspaces/save') {
      const userId = String(body.userId || '');
      const ws = (body.workspace && typeof body.workspace === 'object' ? body.workspace : {}) as Record<string, unknown>;
      const updatedAt = String(ws.updatedAt || new Date().toISOString());
      await env.DB.prepare(
        `INSERT INTO errorex_workspaces (user_id, settings, threads, active_thread_id, history, favorites, drafts, notifications, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(user_id) DO UPDATE SET
           settings = excluded.settings,
           threads = excluded.threads,
           active_thread_id = excluded.active_thread_id,
           history = excluded.history,
           favorites = excluded.favorites,
           drafts = excluded.drafts,
           notifications = excluded.notifications,
           updated_at = excluded.updated_at`
      )
        .bind(
          userId,
          JSON.stringify(ws.settings || {}),
          JSON.stringify(ws.threads || []),
          typeof ws.activeThreadId === 'string' ? ws.activeThreadId : null,
          JSON.stringify(ws.history || []),
          JSON.stringify(ws.favorites || []),
          JSON.stringify(ws.drafts || []),
          JSON.stringify(ws.notifications || []),
          updatedAt
        )
        .run();
      if (env.KV) {
        await env.KV.put(`workspace:${userId}`, JSON.stringify(ws));
      }
      return jsonResponse({ ok: true });
    }

    if (path === '/backups/list') {
      const userId = String(body.userId || '');
      const res = await env.DB.prepare(
        'SELECT id, label, summary, created_at FROM errorex_backups WHERE user_id = ? ORDER BY created_at DESC LIMIT 25'
      )
        .bind(userId)
        .all<{ id: string; label: string; summary: string; created_at: string }>();
      const backups = (res.results || []).map((r) => ({
        id: r.id,
        label: r.label,
        summary: safeJson(r.summary, { threadsCount: 0, historyCount: 0, favoritesCount: 0, draftsCount: 0 }),
        createdAt: r.created_at,
      }));
      return jsonResponse({ backups });
    }

    if (path === '/backups/create') {
      const id = String(body.id || '');
      const userId = String(body.userId || '');
      const label = String(body.label || '');
      const payload = JSON.stringify(body.payload || {});
      const summary = JSON.stringify(body.summary || {});
      const createdAt = String(body.createdAt || new Date().toISOString());
      await env.DB.prepare(
        `INSERT INTO errorex_backups (id, user_id, label, payload, summary, created_at)
         VALUES (?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET label = excluded.label, payload = excluded.payload, summary = excluded.summary`
      )
        .bind(id, userId, label, payload, summary, createdAt)
        .run();
      if (env.R2) {
        await env.R2.put(`backups/${userId}/${id}.json`, payload, {
          httpMetadata: { contentType: 'application/json' },
        });
      }
      return jsonResponse({ ok: true });
    }

    if (path === '/backups/get') {
      const userId = String(body.userId || '');
      const backupId = String(body.backupId || '');
      const row = await env.DB.prepare(
        'SELECT payload FROM errorex_backups WHERE id = ? AND user_id = ? LIMIT 1'
      )
        .bind(backupId, userId)
        .first<{ payload: string }>();
      if (row?.payload) {
        return jsonResponse({ payload: safeJson(row.payload, null) });
      }
      if (env.R2) {
        const obj = await env.R2.get(`backups/${userId}/${backupId}.json`);
        if (obj) {
          return jsonResponse({ payload: safeJson(await obj.text(), null) });
        }
      }
      return jsonResponse({ payload: null });
    }

    if (path === '/backups/delete') {
      const userId = String(body.userId || '');
      const backupId = String(body.backupId || '');
      await env.DB.prepare('DELETE FROM errorex_backups WHERE id = ? AND user_id = ?')
        .bind(backupId, userId)
        .run();
      if (env.R2) {
        await env.R2.delete(`backups/${userId}/${backupId}.json`);
      }
      return jsonResponse({ ok: true });
    }

    if (path === '/accounts/delete') {
      const userId = String(body.userId || '');
      const acctRow = await env.DB.prepare('SELECT email FROM errorex_accounts WHERE id = ? LIMIT 1')
        .bind(userId)
        .first<{ email: string }>();
      const existingBkps = await env.DB.prepare('SELECT id FROM errorex_backups WHERE user_id = ?')
        .bind(userId)
        .all<{ id: string }>();
      if (env.R2) {
        for (const r of existingBkps.results || []) {
          await env.R2.delete(`backups/${userId}/${r.id}.json`);
        }
      }
      await env.DB.prepare('DELETE FROM errorex_backups WHERE user_id = ?').bind(userId).run();
      await env.DB.prepare('DELETE FROM errorex_workspaces WHERE user_id = ?').bind(userId).run();
      await env.DB.prepare('DELETE FROM errorex_profiles WHERE user_id = ?').bind(userId).run();
      await env.DB.prepare('DELETE FROM errorex_accounts WHERE id = ?').bind(userId).run();
      if (env.KV) {
        if (acctRow?.email) {
          await env.KV.delete(`account:email:${acctRow.email}`);
        }
        await env.KV.delete(`account:id:${userId}`);
        await env.KV.delete(`account:${userId}`);
        await env.KV.delete(`profile:${userId}`);
        await env.KV.delete(`workspace:${userId}`);
        await env.KV.delete(`backups:${userId}`);
      }
      return jsonResponse({ ok: true });
    }

    return jsonResponse({ error: 'Unknown Cloudflare Worker backend route.' }, 404);
  },
};
