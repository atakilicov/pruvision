// BLE spike controller: one scanner run at a time, an optional phone
// advertiser, and the log that goes to the collector on the Mac.

import BleAdvertiser from '@modules/ble-advertiser';
import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { AppState, Platform } from 'react-native';
import BleManager, {
  BleScanCallbackType,
  BleScanMatchCount,
  BleScanMatchMode,
  BleScanMode,
  type Peripheral,
} from 'react-native-ble-manager';

import {
  PRUVISION_SERVICE_UUID,
  bytesToHex,
  describeAdStructures,
  readAdvertisement,
  tokenToUuid,
  type TokenSighting,
} from '@/lib/ble/encoding';
import { scanner, startBle } from '@/lib/ble/manager';

import { LAYOUTS, TEST_TOKENS, type LayoutId, type ScanCase, type SpikePlatform } from './cases';
import {
  DEVICE,
  Uploader,
  collectorUrl,
  summarize,
  type CaseRun,
  type CaseSummary,
  type Observation,
} from './recorder';

const PLATFORM = Platform.OS as SpikePlatform;
const TEST_UUIDS = new Map(TEST_TOKENS.map((t) => [tokenToUuid(t.token), t.token]));
// Android allows 5 scan starts per 30 s; never restart faster than this.
const RESTART_DELAY_MS = 6500;

export type AdvertiserStatus = {
  layout: LayoutId;
  rotateSeconds: number;
  window: number | null;
  since: number;
  rotations: number;
  error: string | null;
};

export type Snapshot = {
  bleState: string;
  current: { scanCase: ScanCase; summary: CaseSummary } | null;
  finished: CaseSummary[];
  feed: Observation[];
  advertiser: AdvertiserStatus | null;
  message: string | null;
  upload: { url: string | null; sent: number; pending: number; lastError: string | null };
};

class Spike {
  private listeners = new Set<() => void>();
  private snapshot: Snapshot;
  private emitTimer: ReturnType<typeof setTimeout> | null = null;
  private started: Promise<void> | null = null;

  private bleState = 'unknown';
  private run: CaseRun | null = null;
  private scanCase: ScanCase | null = null;
  private deadline: ReturnType<typeof setTimeout> | null = null;
  private restart: ReturnType<typeof setTimeout> | null = null;
  private runs: CaseRun[] = [];
  private finished: CaseSummary[] = [];
  private feed: Observation[] = [];
  private advertiser: AdvertiserStatus | null = null;
  private rotation: ReturnType<typeof setInterval> | null = null;
  private message: string | null = null;
  private uploader = new Uploader(collectorUrl(), () => this.emit());

  constructor() {
    this.snapshot = this.build();
  }

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  getSnapshot = () => this.snapshot;

  /** Starts the BLE stacks once; safe to call repeatedly. */
  start(): Promise<void> {
    this.started ??= this.boot().catch((e) => {
      this.started = null;
      this.fail(e);
    });
    return this.started;
  }

  private async boot() {
    if (!(await startBle())) {
      throw new Error('Bluetooth permission denied');
    }
    BleManager.onDiscoverPeripheral((p) => this.onPeripheral(p));
    BleManager.onStopScan((e) => this.onScanStopped(e.status ?? -1));
    BleManager.onDidUpdateState((e) => {
      this.bleState = e.state;
      this.emit();
    });
    BleAdvertiser.addListener('onStateChange', ({ state }) => this.log('advertiserState', { state }));
    AppState.addEventListener('change', (state) => {
      this.runEvent('app', state);
      this.log('app', { state });
      void this.uploader.flush();
    });
    setInterval(() => void this.uploader.flush(), 3000);
    this.bleState = await BleManager.checkState();
    this.log('boot', { bleState: this.bleState, collector: collectorUrl() });
    this.emit();
  }

  // ---- scanning ----

  async startCase(scanCase: ScanCase) {
    await this.start();
    if (this.run) await this.stopCase();
    this.message = null;
    this.scanCase = scanCase;
    this.run = { caseId: scanCase.id, startedAt: Date.now(), observations: [], others: 0, events: [] };
    this.runs.push(this.run);
    this.feed = [];
    // Evidence capture pauses while a case runs (lib/ble/manager.ts).
    scanner.claim('spike');
    this.log('caseStart', { caseId: scanCase.id, scanCase });
    if (scanCase.phase === 'foreground') void activateKeepAwakeAsync('spike-scan');
    this.deadline = setTimeout(() => void this.stopCase(), scanCase.minutes * 60_000);
    await this.scan();
  }

  private async scan() {
    const c = this.scanCase;
    if (!c) return;
    try {
      await BleManager.scan({
        serviceUUIDs: c.filter === 'serviceUuid' ? [PRUVISION_SERVICE_UUID] : [],
        exactAdvertisingName: c.filter === 'name' ? 'PV' : undefined,
        allowDuplicates: c.allowDuplicates,
        scanMode: BleScanMode.LowLatency,
        matchMode: BleScanMatchMode.Aggressive,
        callbackType: BleScanCallbackType.AllMatches,
        numberOfMatches: BleScanMatchCount.MaxAdvertisements,
        legacy: true,
        seconds: 0,
      });
      this.runEvent('scanStarted', c.filter);
    } catch (e) {
      this.runEvent('error', String(e));
      this.fail(e);
    }
  }

  async stopCase() {
    const run = this.run;
    if (!run) return;
    if (this.deadline) clearTimeout(this.deadline);
    if (this.restart) clearTimeout(this.restart);
    this.deadline = this.restart = null;
    this.run = null;
    this.scanCase = null;
    deactivateKeepAwake('spike-scan');
    await BleManager.stopScan().catch(() => undefined);
    scanner.release('spike');
    run.endedAt = Date.now();
    const summary = summarize(run);
    this.finished = [summary, ...this.finished.filter((s) => s.caseId !== summary.caseId)];
    this.log('caseSummary', { summary, events: run.events });
    void this.uploader.flush();
    this.emit();
  }

  private onPeripheral(p: Peripheral) {
    const run = this.run;
    if (!run) return;
    const adv = p.advertising ?? {};
    const read = readAdvertisement(adv);
    const sightings: TokenSighting[] = [...read.sightings];
    // The §3.2 test vectors identify a phone advertiser even when its name or fixed UUID did not arrive.
    for (const uuid of adv.serviceUUIDs ?? []) {
      const token = TEST_UUIDS.get(uuid.toLowerCase());
      if (token && !sightings.some((s) => s.token === token)) sightings.push({ carrier: 'uuid', token });
    }
    if (!read.isPruvision && sightings.length === 0) {
      run.others++;
      this.emit();
      return;
    }
    const data: Record<string, string> = {};
    for (const [uuid, value] of Object.entries(adv.serviceData ?? {})) data[uuid] = bytesToHex(value.bytes);
    const overflow = (adv as { overflowServiceUUIDs?: string[] }).overflowServiceUUIDs;
    const o: Observation = {
      t: Date.now(),
      caseId: run.caseId,
      app: AppState.currentState ?? 'unknown',
      peripheral: p.id,
      rssi: p.rssi,
      localName: adv.localName,
      uuids: adv.serviceUUIDs,
      overflowUuids: overflow,
      data,
      raw: PLATFORM === 'android' && adv.rawData ? describeAdStructures(adv.rawData.bytes) : undefined,
      listsServiceUuid: read.listsServiceUuid,
      sightings,
    };
    run.observations.push(o);
    this.feed = [o, ...this.feed].slice(0, 12);
    this.uploader.push({ kind: 'observation', ...o });
    this.emit();
  }

  private onScanStopped(status: number) {
    if (!this.run) return;
    this.runEvent('scanStopped', String(status));
    // Android stops scans on its own (quota, long scans); keep the case running.
    if (PLATFORM === 'android') {
      this.restart = setTimeout(() => void this.scan(), RESTART_DELAY_MS);
    }
  }

  private runEvent(kind: CaseRun['events'][number]['kind'], detail: string) {
    this.run?.events.push({ t: Date.now(), kind, detail });
  }

  // ---- advertising ----

  async startAdvertising(layoutId: LayoutId, rotateSeconds: number) {
    await this.start();
    this.stopRotation();
    const state = await BleAdvertiser.prepare();
    if (state !== 'poweredOn') {
      this.fail(new Error(`Advertiser is ${state}`));
      return;
    }
    this.advertiser = { layout: layoutId, rotateSeconds, window: null, since: Date.now(), rotations: 0, error: null };
    void activateKeepAwakeAsync('spike-advertise');
    await this.advertiseNext();
    this.rotation = setInterval(() => void this.advertiseNext(), rotateSeconds * 1000);
  }

  private async advertiseNext() {
    const status = this.advertiser;
    if (!status) return;
    const layout = LAYOUTS.find((l) => l.id === status.layout)!;
    const next = TEST_TOKENS[status.rotations % TEST_TOKENS.length];
    const payload = layout.payload(next.token, PLATFORM);
    try {
      await BleAdvertiser.start(payload, { mode: 'lowLatency', txPower: 'high' });
      status.window = next.window;
      status.error = null;
      this.log('advertise', { layout: layout.id, window: next.window, payload });
    } catch (e) {
      status.error = e instanceof Error ? e.message : String(e);
      this.log('advertiseError', { layout: layout.id, window: next.window, error: status.error });
    }
    status.rotations++;
    status.since = Date.now();
    this.emit();
  }

  async stopAdvertising() {
    this.stopRotation();
    this.advertiser = null;
    deactivateKeepAwake('spike-advertise');
    await BleAdvertiser.stop();
    this.log('advertiseStop', {});
    this.emit();
  }

  private stopRotation() {
    if (this.rotation) clearInterval(this.rotation);
    this.rotation = null;
  }

  // ---- log ----

  async share() {
    const file = new File(Paths.cache, `ble-spike-${PLATFORM}-${Date.now()}.json`);
    await file.write(JSON.stringify({ device: DEVICE, summaries: this.finished, runs: this.runs }, null, 1));
    await Sharing.shareAsync(file.uri, { mimeType: 'application/json' });
  }

  private log(kind: string, body: Record<string, unknown>) {
    this.uploader.push({ kind, t: Date.now(), ...body });
  }

  private fail(e: unknown) {
    this.message = e instanceof Error ? e.message : String(e);
    this.log('error', { message: this.message });
    this.emit();
  }

  // ---- React ----

  private emit() {
    // Advertisements arrive several times a second; re-render at most 4 times a second.
    if (this.emitTimer) return;
    this.emitTimer = setTimeout(() => {
      this.emitTimer = null;
      this.snapshot = this.build();
      this.listeners.forEach((l) => l());
    }, 250);
  }

  private build(): Snapshot {
    return {
      bleState: this.bleState,
      current: this.run && this.scanCase ? { scanCase: this.scanCase, summary: summarize(this.run) } : null,
      finished: this.finished,
      feed: this.feed,
      advertiser: this.advertiser ? { ...this.advertiser } : null,
      message: this.message,
      upload: {
        url: collectorUrl(),
        sent: this.uploader.sent,
        pending: this.uploader.pending,
        lastError: this.uploader.lastError,
      },
    };
  }
}

export const spike = new Spike();
