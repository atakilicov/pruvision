// Evidence capture for students (UC-03, SCN-01, SCN-03).
//
// While a session of the student's schedule is in progress the phone scans
// for PRUVISION advertisements, queues one item per session and token in
// SQLite and sends the queue to POST /me/evidence. Scanning never runs
// outside sessions, and only the token, the time and the RSSI leave the
// phone (NFR-L2). Missing evidence is never turned into "absent" here: the
// server evaluates records and an instructor reviews the gaps.
//
// Two holders keep it running: the student screens ('ui') and, on Android,
// the foreground service that an alarm starts at each session ('background',
// src/background/attendance-task.ts). So attendance is recorded with the
// phone in a pocket and the app never opened that day.

import type { Schema } from '@pruvision/contracts';
import { randomUUID } from 'expo-crypto';
import { AppState, Platform, type EventSubscription, type NativeEventSubscription } from 'react-native';
import BleManager, { type Peripheral } from 'react-native-ble-manager';

import { api, call } from '@/lib/api/client';
import { session } from '@/lib/auth/session';
import { describeError } from '@/lib/api/problem';
import type { ClassSession } from '@/lib/api/queries';
import { readAdvertisement } from '@/lib/ble/encoding';
import { evidenceScanOptions } from '@/lib/ble/layout';
import { bleState, scanner, startBle } from '@/lib/ble/manager';
import { requestBlePermissions } from '@/lib/ble/permissions';
import { addDays, startOfDay } from '@/lib/format';

import { withBackgroundTime } from '@modules/background-time';

import { keepRecording, onBeat, scheduleWakeUps } from './background';
import {
  awaitsStateChange,
  cleanRssi,
  dedupeKey,
  isRecordingTime,
  pickIdentifier,
  requeueAfter,
  retryDelay,
  sessionsAt,
  shouldScan,
  wakeUps,
} from './matching';
import * as store from './store';
import { upload } from './upload';

type Outcome = Schema<'EvidenceOutcomeResponse'>;

export type CollectorState = {
  running: boolean;
  permission: 'unknown' | 'granted' | 'denied';
  /** react-native-ble-manager state: on, off, unauthorized, unsupported … */
  bluetooth: string;
  scanning: boolean;
  /** Sessions an observation now would be submitted for. */
  inProgress: string[];
  lastSightingAt: number | null;
  pending: number;
  lastSyncAt: number | null;
  syncError: string | null;
  /** Increases whenever the queue or the results change. */
  version: number;
};

const TICK_MS = 5000;
// Android downgrades long scans to opportunistic ones: after about 30 min in
// the foreground, and on Samsung after about 90 s with the screen off.
const ANDROID_RESCAN_MS = 25 * 60_000;
const ANDROID_BACKGROUND_RESCAN_MS = 60_000;

const PLATFORM = Platform.OS === 'ios' ? 'ios' : 'android';

export type Holder = 'ui' | 'background';

class EvidenceCollector {
  private state: CollectorState = {
    running: false,
    permission: 'unknown',
    bluetooth: 'unknown',
    scanning: false,
    inProgress: [],
    lastSightingAt: null,
    pending: 0,
    lastSyncAt: null,
    syncError: null,
    version: 0,
  };
  private listeners = new Set<() => void>();
  private holders = new Set<Holder>();
  private userId: string | null = null;
  private onResults: (() => void) | null = null;
  private sessions: ClassSession[] = [];
  private scheduleAt = 0;
  private timer: ReturnType<typeof setInterval> | null = null;
  private flushTimer: ReturnType<typeof setTimeout> | null = null;
  private subscriptions: (EventSubscription | NativeEventSubscription)[] = [];
  private foreground = AppState.currentState === 'active';
  private scanStartedAt = 0;
  private seen = new Map<string, number>();
  private hold = new Map<string, number>();
  private attempt = 0;
  private nextFlushAt = 0;
  private flushing: Promise<void> | null = null;
  private stepping = false;
  // A step asked for while one runs is not dropped: going to the background
  // must switch iOS to the filtered scan before the app is suspended.
  private stepAgain = false;
  private loadingSchedule = false;
  /** The options of the running scan, to restart it when they change. */
  private scanMode = '';
  // start() awaits several times; a stop() in between must win.
  private generation = 0;

  constructor() {
    // Signing out or switching person ends capture at once, whoever holds it:
    // the background holder would otherwise keep the old user's ID and send
    // their queue with the next person's token.
    session.subscribe(() => {
      if (!this.userId) return;
      const { phase, userId, mode } = session.getState();
      const otherPerson = userId !== null && userId !== this.userId;
      if (phase === 'signedOut' || otherPerson || (phase === 'signedIn' && mode !== null && mode !== 'STUDENT')) {
        this.holders.clear();
        void this.stop();
      }
    });
  }

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  getState = () => this.state;

  private set(patch: Partial<CollectorState>) {
    this.state = { ...this.state, ...patch };
    this.listeners.forEach((l) => l());
  }

  /** Runs while at least one holder needs it. */
  async acquire(holder: Holder, userId: string, onResults?: () => void) {
    this.holders.add(holder);
    if (onResults) this.onResults = onResults;
    await this.start(userId);
  }

  async release(holder: Holder) {
    this.holders.delete(holder);
    if (this.holders.size === 0) await this.stop();
  }

  private async start(userId: string) {
    if (this.userId === userId) return;
    await this.stop();
    const generation = this.generation;
    this.userId = userId;
    this.set({ running: true });

    await store.prune();
    const recent = await store.recentIdentifiers(userId);
    const saved = await store.loadSchedule(userId);
    if (generation !== this.generation) return;
    for (const r of recent) this.seen.set(dedupeKey(r.sessionId, r.identifier), r.at);
    this.sessions = saved;
    await this.countPending();

    const allowed = await startBle(AppState.currentState === 'active');
    if (generation !== this.generation) return;
    this.set({ permission: allowed ? 'granted' : 'denied' });
    if (allowed) {
      this.subscriptions.push(
        BleManager.onDiscoverPeripheral((p) => this.onPeripheral(p)),
        BleManager.onDidUpdateState(({ state }) => {
          this.set({ bluetooth: state });
          if (state !== 'on') this.set({ scanning: false });
          void this.step();
        }),
        BleManager.onStopScan(() => {
          // Android may stop a scan on its own; the next step starts it again.
          if (scanner.owner === 'evidence' || scanner.owner === null) this.set({ scanning: false });
        }),
      );
      this.set({ bluetooth: await bleState() });
    }
    this.subscriptions.push(
      AppState.addEventListener('change', (next) => {
        const foreground = next === 'active';
        if (foreground === this.foreground) return;
        this.foreground = foreground;
        // Leaving the app in class: Android would freeze it within seconds, so a
        // foreground service keeps recording until the session is over.
        if (!foreground) keepRecording(this.sessions);
        // iOS needs a filtered scan in the background, before it suspends the
        // app; Android scans more gently. step() restarts the scan with them.
        void this.step();
        if (!foreground && this.state.pending > 0) void this.flushInBackground();
        if (foreground) {
          this.scheduleAt = 0;
          void this.step();
          void this.flush(true);
          // Back from system settings, where Bluetooth may have been allowed meanwhile.
          if (this.state.permission === 'denied') void this.recheckPermission();
        }
      }),
    );
    this.timer = setInterval(() => void this.step(), TICK_MS);
    // With the screen off only the foreground service's beat keeps stepping.
    const beat = onBeat(() => void this.step());
    if (beat) this.subscriptions.push(beat as EventSubscription);
    await this.step();
    void this.flush(true);
  }

  async stop() {
    this.generation++;
    if (this.timer) clearInterval(this.timer);
    if (this.flushTimer) clearTimeout(this.flushTimer);
    this.timer = this.flushTimer = null;
    this.subscriptions.forEach((s) => s.remove());
    this.subscriptions = [];
    if (this.state.scanning) await this.stopScan();
    this.userId = null;
    this.sessions = [];
    this.seen.clear();
    this.hold.clear();
    this.set({ running: false, scanning: false, inProgress: [], pending: 0 });
  }

  /** Starts again with Bluetooth after the student allowed it in Settings. */
  async retryPermission() {
    if (!this.userId) return;
    const userId = this.userId;
    await this.stop();
    await this.start(userId);
  }

  /** Only checks: asking here would put the system dialog up on every return to the app. */
  private async recheckPermission() {
    if (await requestBlePermissions(false).catch(() => false)) await this.retryPermission();
  }

  /** Re-reads the schedule now, e.g. after pull-to-refresh. */
  refresh() {
    this.scheduleAt = 0;
    void this.step();
    void this.flush(true);
  }

  /** Loads the schedule (and with it the wake-up alarms) and waits for it. */
  async reloadSchedule() {
    await this.loadSchedule();
  }

  /** A session is in progress or about to start, so the phone should keep scanning. */
  isRecordingTime(now = Date.now()) {
    return isRecordingTime(this.sessions, now);
  }

  // ---- schedule and scanning ----

  private async step() {
    if (!this.userId) return;
    if (this.stepping) {
      this.stepAgain = true;
      return;
    }
    this.stepping = true;
    try {
      const now = Date.now();
      // A start or a resume is due: the phone must notice it within seconds.
      const every = awaitsStateChange(this.sessions, now) ? 20_000 : this.foreground ? 60_000 : 5 * 60_000;
      // Not awaited: a slow request must not hold up scanning.
      if (now - this.scheduleAt > every && !this.loadingSchedule) {
        this.loadingSchedule = true;
        void this.loadSchedule().finally(() => {
          this.loadingSchedule = false;
          // Act on the new schedule now rather than on the next tick.
          void this.step();
        });
      }

      // Android scans only during sessions; alarms start it (lib/evidence/background.ts).
      // iOS cannot wake an app at a set time, so it keeps a filtered scan for the
      // fixed UUID while sessions lie ahead: iOS runs it on the app's behalf, even
      // after ending the app, and wakes it on a match. Sightings outside a
      // session are dropped in onPeripheral and never leave the phone.
      const scanTime = PLATFORM === 'ios' ? wakeUps(this.sessions, now).length > 0 : shouldScan(this.sessions, now);
      const want =
        this.state.permission === 'granted' &&
        this.state.bluetooth === 'on' &&
        scanTime &&
        scanner.mayScan('evidence');
      const options = evidenceScanOptions(PLATFORM, this.foreground, sessionsAt(this.sessions, now).length > 0);
      const mode = JSON.stringify(options);
      if (want && !this.state.scanning) await this.startScan(options);
      else if (!want && this.state.scanning) await this.stopScan();
      else if (
        want &&
        (mode !== this.scanMode ||
          (PLATFORM === 'android' &&
            now - this.scanStartedAt > (this.foreground ? ANDROID_RESCAN_MS : ANDROID_BACKGROUND_RESCAN_MS)))
      ) {
        await this.stopScan();
        await this.startScan(options);
      }

      const inProgress = sessionsAt(this.sessions, now).map((s) => s.id);
      if (inProgress.join() !== this.state.inProgress.join()) this.set({ inProgress });
      if (this.state.pending > 0 && now >= this.nextFlushAt) void this.flush();
    } finally {
      this.stepping = false;
      if (this.stepAgain) {
        this.stepAgain = false;
        void this.step();
      }
    }
  }

  private async loadSchedule() {
    const userId = this.userId;
    if (!userId) return;
    const generation = this.generation;
    const today = startOfDay(new Date());
    try {
      // A week ahead: the wake-up alarms come from this list (lib/evidence/background.ts).
      const sessions = await call(
        api.GET('/api/v1/me/schedule', {
          params: {
            // Only lectures attended: evidence for a lecture the same person teaches would be refused.
            query: { from: addDays(today, -1).toISOString(), to: addDays(today, 8).toISOString(), as: 'STUDENT' },
          },
        }),
      );
      // Stopped or another person meanwhile: the answer may be theirs.
      if (generation !== this.generation || !sameUser(userId)) return;
      this.sessions = sessions;
      this.scheduleAt = Date.now();
      await store.saveSchedule(userId, sessions);
      scheduleWakeUps(sessions);
    } catch {
      // Offline: keep the last schedule; a Physical Master keeps broadcasting in Offline Operation.
      this.scheduleAt = Date.now() - 40_000;
    }
  }

  private async startScan(options: ReturnType<typeof evidenceScanOptions>) {
    scanner.claim('evidence');
    try {
      await BleManager.scan(options);
      this.scanMode = JSON.stringify(options);
      this.scanStartedAt = Date.now();
      this.set({ scanning: true });
    } catch {
      scanner.release('evidence');
      this.set({ scanning: false });
    }
  }

  private async stopScan() {
    // The spike may have taken over the scanner; its scan is not ours to stop.
    if (scanner.owner === 'evidence') await BleManager.stopScan().catch(() => undefined);
    scanner.release('evidence');
    this.set({ scanning: false });
  }

  private onPeripheral(p: Peripheral) {
    const userId = this.userId;
    if (!userId || !this.state.scanning || scanner.owner !== 'evidence') return;
    const identifier = pickIdentifier(readAdvertisement(p.advertising ?? {}).sightings);
    if (!identifier) return;
    const now = Date.now();
    if (!this.state.lastSightingAt || now - this.state.lastSightingAt > 2000) this.set({ lastSightingAt: now });

    for (const current of sessionsAt(this.sessions, now)) {
      const key = dedupeKey(current.id, identifier);
      if (this.seen.has(key) || (this.hold.get(key) ?? 0) > now) continue;
      this.seen.set(key, now);
      store
        .enqueue(userId, {
          eventId: randomUUID(),
          sessionId: current.id,
          source: 'BLE',
          identifier,
          observedAt: new Date(now).toISOString(),
          rssi: cleanRssi(p.rssi),
        })
        .then(() => this.countPending())
        // iOS gives a woken app a few seconds: send at once. JS timers would not fire.
        .then(() => (this.foreground ? this.scheduleFlush(1500) : this.flushInBackground()))
        // Not queued (storage error): let the next sighting of this token try again.
        .catch(() => {
          if (this.seen.get(key) === now) this.seen.delete(key);
        });
    }
  }

  // ---- upload ----

  private scheduleFlush(delay: number) {
    if (this.flushTimer) return;
    this.flushTimer = setTimeout(() => {
      this.flushTimer = null;
      void this.flush(true);
    }, delay);
  }

  /** Sends now, asking iOS for extra time first (about 30 s instead of 10 s). */
  private flushInBackground() {
    return withBackgroundTime('pruvision-evidence', () => this.flush(true));
  }

  /** Sends the queue in batches of 100. Retries only after network errors and 5xx (NFR-R2). */
  flush(force = false): Promise<void> {
    if (!this.userId || (!force && Date.now() < this.nextFlushAt)) return Promise.resolve();
    this.flushing ??= this.doFlush(this.userId).finally(() => {
      this.flushing = null;
    });
    return this.flushing;
  }

  private async doFlush(userId: string) {
    try {
      for (;;) {
        // Signed out or another person: their token must not carry this queue.
        if (this.userId !== userId || !sameUser(userId)) break;
        const items = await store.peek(userId, 100);
        if (items.length === 0) break;
        const outcomes = await send(userId, items);
        // An answer that settles none of the batch would send it again forever.
        if (!outcomes.some((o) => items.some((i) => i.eventId === o.eventId))) break;
        const now = Date.now();
        for (const o of outcomes) {
          const item = items.find((i) => i.eventId === o.eventId);
          const wait = requeueAfter(o);
          if (wait !== null && item?.identifier) {
            const key = dedupeKey(item.sessionId, item.identifier);
            this.seen.delete(key);
            this.hold.set(key, now + wait);
          }
        }
        this.attempt = 0;
        this.nextFlushAt = 0;
        this.set({ lastSyncAt: now, syncError: null });
        this.onResults?.();
      }
    } catch (e) {
      this.attempt++;
      this.nextFlushAt = Date.now() + retryDelay(this.attempt);
      this.set({ syncError: describeError(e) });
    } finally {
      await this.countPending();
    }
  }

  /**
   * QR evidence (UC-04) is checked against the server's receive time, so it
   * is sent at once. Returns the outcome, or `null` if it could not be sent yet.
   */
  async submitQr(sessionId: string, payload: string): Promise<Outcome | null> {
    const userId = this.userId;
    if (!userId) return null;
    // Scanned again after "Not sent yet": the queued item is the same evidence.
    // A second one would be refused as already used and read as a failure.
    const queued = (await store.pending(userId, sessionId)).find((i) => i.source === 'QR_CODE' && i.token === payload);
    const eventId = queued?.eventId ?? randomUUID();
    if (!queued) {
      await store.enqueue(userId, {
        eventId,
        sessionId,
        source: 'QR_CODE',
        token: payload,
        observedAt: new Date().toISOString(),
      });
    }
    await this.flush(true);
    const result = (await store.results(userId, sessionId)).find((r) => r.eventId === eventId);
    if (!result) return null;
    return {
      eventId,
      status: result.status,
      reason: result.reason ?? undefined,
      windowIndex: result.windowIndex ?? undefined,
    };
  }

  private async countPending() {
    const pending = this.userId ? (await store.pending(this.userId)).length : 0;
    this.set({ pending, version: this.state.version + 1 });
  }
}

/** The signed-in person is still `userId` (older saved prefs may lack the ID). */
function sameUser(userId: string): boolean {
  const { phase, userId: current } = session.getState();
  return phase === 'signedIn' && (current === null || current === userId);
}

/** One batch; every item it settles moves from the queue to the results (lib/evidence/upload.ts). */
async function send(userId: string, items: store.QueuedItem[]): Promise<Outcome[]> {
  await store.markAttempt(items.map((i) => i.eventId));
  const answered = new Set<string>();
  const outcomes = await upload(items, async (batch) => {
    const { results } = await call(
      api.POST('/api/v1/me/evidence', {
        body: {
          clientSentAt: new Date().toISOString(),
          // Items queued by an older version may still carry an RSSI the API refuses.
          items: batch.map(({ createdAt: _c, attempts: _a, rssi, ...item }) => ({ ...item, rssi: cleanRssi(rssi) })),
        },
      }),
    );
    // Stored per request: a batch sent item by item may fail half-way.
    await store.complete(userId, batch, results);
    for (const r of results) answered.add(r.eventId);
    return results;
  });
  // What the API refused outright never got an answer of its own.
  await store.complete(
    userId,
    items,
    outcomes.filter((o) => !answered.has(o.eventId)),
  );
  return outcomes;
}

export const collector = new EvidenceCollector();
