// BLE spike: what a scan case saw, summarised, and shipped to the Mac.

import Constants from 'expo-constants';
import { Platform } from 'react-native';

import type { TokenSighting } from '@/lib/ble/encoding';

import { TEST_TOKENS } from './cases';

export type Observation = {
  t: number;
  caseId: string;
  /** AppState when the report arrived. */
  app: string;
  peripheral: string;
  rssi: number;
  localName?: string;
  uuids?: string[];
  overflowUuids?: string[];
  /** Service data as hex by UUID. */
  data?: Record<string, string>;
  /** Android only: the raw AD structures. */
  raw?: string;
  listsServiceUuid: boolean;
  sightings: TokenSighting[];
};

export type RunEvent = { t: number; kind: 'app' | 'scanStopped' | 'scanStarted' | 'error'; detail: string };

export type CaseRun = {
  caseId: string;
  startedAt: number;
  endedAt?: number;
  observations: Observation[];
  /** Reports from devices that are not PRUVISION advertisers. */
  others: number;
  events: RunEvent[];
};

export type CarrierSummary = {
  reports: number;
  /** Distinct tokens in the order first seen, labelled with the test-vector window when known. */
  tokens: string[];
};

export type CaseSummary = {
  caseId: string;
  seconds: number;
  reports: number;
  others: number;
  byApp: Record<string, number>;
  uuid: CarrierSummary;
  serviceData: CarrierSummary;
  /** Reports whose tokens differ from the previous report of the same device. */
  changesSeen: number;
  /** Seconds from the start to the first report, and the longest silence after it. */
  firstReportAfter: number | null;
  longestGap: number | null;
  rssi: { min: number; max: number } | null;
  /** Some report listed the fixed UUID as a service UUID. */
  listsServiceUuid: boolean;
  /** Every service-data token is the prefix of a UUID token seen in the same report. */
  carriersAgree: boolean | null;
};

const WINDOW_BY_TOKEN = new Map(TEST_TOKENS.map(({ window, token }) => [token, window]));

export function labelToken(token: string): string {
  for (const [full, window] of WINDOW_BY_TOKEN) {
    if (full.startsWith(token)) return `${token.slice(0, 8)}… (W${window})`;
  }
  return `${token.slice(0, 8)}…`;
}

function carrier(observations: Observation[], kind: TokenSighting['carrier']): CarrierSummary {
  const tokens: string[] = [];
  let reports = 0;
  for (const o of observations) {
    const found = o.sightings.filter((s) => s.carrier === kind);
    if (found.length > 0) reports++;
    for (const s of found) {
      if (!tokens.includes(s.token)) tokens.push(s.token);
    }
  }
  return { reports, tokens: tokens.map(labelToken) };
}

export function summarize(run: CaseRun, now = Date.now()): CaseSummary {
  const obs = run.observations;
  const byApp: Record<string, number> = {};
  const lastTokens = new Map<string, string>();
  let changesSeen = 0;
  let agree: boolean | null = null;
  let longestGap: number | null = null;
  let min = Infinity;
  let max = -Infinity;

  obs.forEach((o, i) => {
    byApp[o.app] = (byApp[o.app] ?? 0) + 1;
    min = Math.min(min, o.rssi);
    max = Math.max(max, o.rssi);

    const key = o.sightings.map((s) => s.token).sort().join(',');
    const previous = lastTokens.get(o.peripheral);
    if (previous !== undefined && previous !== key) changesSeen++;
    lastTokens.set(o.peripheral, key);

    const uuidTokens = o.sightings.filter((s) => s.carrier === 'uuid').map((s) => s.token);
    const dataTokens = o.sightings.filter((s) => s.carrier === 'serviceData').map((s) => s.token);
    if (uuidTokens.length > 0 && dataTokens.length > 0) {
      const ok = dataTokens.every((d) => uuidTokens.some((u) => u.startsWith(d)));
      agree = (agree ?? true) && ok;
    }

    if (i > 0) {
      const gap = (o.t - obs[i - 1].t) / 1000;
      longestGap = Math.max(longestGap ?? 0, gap);
    }
  });

  const end = run.endedAt ?? now;
  return {
    caseId: run.caseId,
    seconds: Math.round((end - run.startedAt) / 1000),
    reports: obs.length,
    others: run.others,
    byApp,
    uuid: carrier(obs, 'uuid'),
    serviceData: carrier(obs, 'serviceData'),
    changesSeen,
    firstReportAfter: obs.length > 0 ? Math.round((obs[0].t - run.startedAt) / 100) / 10 : null,
    longestGap: longestGap === null ? null : Math.round(longestGap * 10) / 10,
    rssi: obs.length > 0 ? { min, max } : null,
    listsServiceUuid: obs.some((o) => o.listsServiceUuid),
    carriersAgree: agree,
  };
}

export const DEVICE = {
  os: Platform.OS,
  version: String(Platform.Version),
  name: Constants.deviceName ?? 'unknown',
};

/** The Mac running Metro, where scripts/spike-collector.mjs listens. */
export function collectorUrl(): string | null {
  const host = Constants.expoConfig?.hostUri?.split(':')[0];
  return host ? `http://${host}:8099/spike` : null;
}

type Item = { kind: string; [key: string]: unknown };

/**
 * Sends log items to the collector in batches. Items stay queued while the Mac
 * is unreachable (for example while iOS suspends the app) and go with the next flush.
 */
export class Uploader {
  private queue: Item[] = [];
  private busy = false;
  sent = 0;
  lastError: string | null = null;

  constructor(
    private readonly url: string | null,
    private readonly onChange: () => void,
  ) {}

  push(item: Item) {
    this.queue.push(item);
    if (this.queue.length >= 50) void this.flush();
  }

  async flush() {
    if (!this.url || this.busy || this.queue.length === 0) return;
    this.busy = true;
    const batch = this.queue.splice(0, 200);
    const abort = new AbortController();
    const timer = setTimeout(() => abort.abort(), 5000);
    try {
      const res = await fetch(this.url, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ device: DEVICE, items: batch }),
        signal: abort.signal,
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      this.sent += batch.length;
      this.lastError = null;
    } catch (e) {
      this.queue.unshift(...batch);
      this.lastError = e instanceof Error ? e.message : String(e);
    } finally {
      clearTimeout(timer);
      this.busy = false;
      this.onChange();
    }
  }

  get pending() {
    return this.queue.length;
  }
}
