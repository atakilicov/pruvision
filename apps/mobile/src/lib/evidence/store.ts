// Offline evidence queue and recent results (SCN-03, NFR-R2/R3), in SQLite.
// Rows carry the user ID so that a different account signing in on the same
// phone never sends or sees someone else's evidence.

import type { Schema } from '@pruvision/contracts';
import * as SQLite from 'expo-sqlite';

import type { ClassSession } from '@/lib/api/queries';

import type { LocalResult } from './matching';

export type QueuedItem = Schema<'EvidenceItemDto'> & { createdAt: number; attempts: number };
type Outcome = Schema<'EvidenceOutcomeResponse'>;

const DAY = 24 * 60 * 60 * 1000;

let opened: Promise<SQLite.SQLiteDatabase> | null = null;

function db(): Promise<SQLite.SQLiteDatabase> {
  opened ??= (async () => {
    const database = await SQLite.openDatabaseAsync('evidence.db');
    await database.execAsync(`
      PRAGMA journal_mode = WAL;
      CREATE TABLE IF NOT EXISTS queue (
        event_id TEXT PRIMARY KEY NOT NULL,
        user_id TEXT NOT NULL,
        session_id TEXT NOT NULL,
        source TEXT NOT NULL,
        identifier TEXT,
        token TEXT,
        observed_at TEXT NOT NULL,
        rssi INTEGER,
        created_at INTEGER NOT NULL,
        attempts INTEGER NOT NULL DEFAULT 0
      );
      CREATE TABLE IF NOT EXISTS results (
        event_id TEXT PRIMARY KEY NOT NULL,
        user_id TEXT NOT NULL,
        session_id TEXT NOT NULL,
        source TEXT NOT NULL,
        identifier TEXT,
        status TEXT NOT NULL,
        reason TEXT,
        window_index INTEGER,
        observed_at TEXT NOT NULL,
        decided_at INTEGER NOT NULL
      );
      CREATE INDEX IF NOT EXISTS results_session ON results (user_id, session_id);
      CREATE TABLE IF NOT EXISTS schedule (
        user_id TEXT PRIMARY KEY NOT NULL,
        sessions TEXT NOT NULL,
        saved_at INTEGER NOT NULL
      );
    `);
    return database;
  })();
  return opened;
}

type QueueRow = {
  event_id: string;
  session_id: string;
  source: QueuedItem['source'];
  identifier: string | null;
  token: string | null;
  observed_at: string;
  rssi: number | null;
  created_at: number;
  attempts: number;
};

function fromRow(r: QueueRow): QueuedItem {
  return {
    eventId: r.event_id,
    sessionId: r.session_id,
    source: r.source,
    identifier: r.identifier ?? undefined,
    token: r.token ?? undefined,
    observedAt: r.observed_at,
    rssi: r.rssi ?? undefined,
    createdAt: r.created_at,
    attempts: r.attempts,
  };
}

export async function enqueue(userId: string, item: Schema<'EvidenceItemDto'>) {
  const d = await db();
  await d.runAsync(
    `INSERT OR IGNORE INTO queue (event_id, user_id, session_id, source, identifier, token, observed_at, rssi, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    item.eventId,
    userId,
    item.sessionId,
    item.source,
    item.identifier ?? null,
    item.token ?? null,
    item.observedAt,
    item.rssi ?? null,
    Date.now(),
  );
}

export async function peek(userId: string, limit: number): Promise<QueuedItem[]> {
  const d = await db();
  const rows = await d.getAllAsync<QueueRow>(
    'SELECT * FROM queue WHERE user_id = ? ORDER BY observed_at LIMIT ?',
    userId,
    limit,
  );
  return rows.map(fromRow);
}

export async function pending(userId: string, sessionId?: string): Promise<QueuedItem[]> {
  const d = await db();
  const rows = sessionId
    ? await d.getAllAsync<QueueRow>('SELECT * FROM queue WHERE user_id = ? AND session_id = ?', userId, sessionId)
    : await d.getAllAsync<QueueRow>('SELECT * FROM queue WHERE user_id = ?', userId);
  return rows.map(fromRow);
}

export async function markAttempt(eventIds: string[]) {
  if (eventIds.length === 0) return;
  const d = await db();
  await d.runAsync(
    `UPDATE queue SET attempts = attempts + 1 WHERE event_id IN (${eventIds.map(() => '?').join(',')})`,
    ...eventIds,
  );
}

/** Moves answered items from the queue to the results. Every status ends an item's life in the queue. */
export async function complete(userId: string, items: QueuedItem[], outcomes: Outcome[]) {
  const d = await db();
  const byId = new Map(items.map((i) => [i.eventId, i]));
  await d.withTransactionAsync(async () => {
    for (const o of outcomes) {
      const item = byId.get(o.eventId);
      if (!item) continue;
      await d.runAsync(
        `INSERT OR REPLACE INTO results (event_id, user_id, session_id, source, identifier, status, reason, window_index, observed_at, decided_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        o.eventId,
        userId,
        item.sessionId,
        item.source,
        item.identifier ?? null,
        o.status,
        o.reason ?? null,
        o.windowIndex ?? null,
        item.observedAt,
        Date.now(),
      );
      await d.runAsync('DELETE FROM queue WHERE event_id = ?', o.eventId);
    }
  });
}

type ResultRow = {
  event_id: string;
  session_id: string;
  source: string;
  status: LocalResult['status'];
  reason: string | null;
  window_index: number | null;
  observed_at: string;
};

export async function results(userId: string, sessionId?: string): Promise<LocalResult[]> {
  const d = await db();
  const rows = sessionId
    ? await d.getAllAsync<ResultRow>('SELECT * FROM results WHERE user_id = ? AND session_id = ?', userId, sessionId)
    : await d.getAllAsync<ResultRow>('SELECT * FROM results WHERE user_id = ? AND decided_at > ?', userId, Date.now() - DAY);
  return rows.map((r) => ({
    eventId: r.event_id,
    sessionId: r.session_id,
    source: r.source,
    status: r.status,
    reason: r.reason,
    windowIndex: r.window_index,
    observedAt: r.observed_at,
  }));
}

/** BLE identifiers already queued or answered in the last day, to avoid queuing them again after a restart. */
export async function recentIdentifiers(userId: string): Promise<{ sessionId: string; identifier: string; at: number }[]> {
  const d = await db();
  return d.getAllAsync<{ sessionId: string; identifier: string; at: number }>(
    `SELECT session_id AS sessionId, identifier, created_at AS at FROM queue WHERE user_id = ? AND identifier IS NOT NULL
     UNION ALL
     SELECT session_id, identifier, decided_at FROM results
       WHERE user_id = ? AND identifier IS NOT NULL AND decided_at > ?
         AND status <> 'EXCLUDED' AND NOT (status = 'REJECTED' AND reason = 'SESSION_NOT_ACTIVE')`,
    userId,
    userId,
    Date.now() - DAY,
  );
}

/** The last schedule, so scanning can start in a classroom without a connection. */
export async function saveSchedule(userId: string, sessions: ClassSession[]) {
  const d = await db();
  await d.runAsync(
    'INSERT OR REPLACE INTO schedule (user_id, sessions, saved_at) VALUES (?, ?, ?)',
    userId,
    JSON.stringify(sessions),
    Date.now(),
  );
}

export async function loadSchedule(userId: string): Promise<ClassSession[]> {
  const d = await db();
  const row = await d.getFirstAsync<{ sessions: string }>('SELECT sessions FROM schedule WHERE user_id = ?', userId);
  return row ? (JSON.parse(row.sessions) as ClassSession[]) : [];
}

/**
 * Housekeeping. Results are only a local echo of the server and go after a
 * week. Queued items stay until the server answers: past the 24 h horizon
 * (NFR-R3) it stores them as EXCLUDED TOO_OLD, which is still transparent.
 */
export async function prune() {
  const d = await db();
  await d.runAsync('DELETE FROM results WHERE decided_at < ?', Date.now() - 7 * DAY);
  await d.runAsync('DELETE FROM queue WHERE created_at < ?', Date.now() - 30 * DAY);
}
