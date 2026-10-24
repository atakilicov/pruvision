// BLE spike (sdd/mobile-brief.md, Step 1). Throw-away: delete with the
// spike screen once device-protocol §3.2 records the chosen encoding.

import type { AdvertisingPayload } from '@modules/ble-advertiser';

import { PRUVISION_SERVICE_UUID, tokenPrefix, tokenToUuid } from '@/lib/ble/encoding';

export type SpikePlatform = 'ios' | 'android';

/** Tokens a phone advertiser rotates through: the §3.2 test vectors. */
export const TEST_TOKENS = [
  { window: 1, token: '3e95d5675d6e8680ceb4dcb9df39ef6d' },
  { window: 2, token: '97878c9aa06d05856e0cee3cf4d11d59' },
  { window: 4, token: '78524d65dd012a8adeb1e14d5b1f821e' },
];

export type LayoutId = 'uuid' | 'uuid+fixed' | 'esp' | 'data8' | 'fixed+data8' | 'data16';

export type Layout = {
  id: LayoutId;
  title: string;
  platforms: SpikePlatform[];
  payload: (token: string, platform: SpikePlatform) => AdvertisingPayload;
};

const data = (token: string, bytes: number) => [
  { uuid: PRUVISION_SERVICE_UUID, data: tokenPrefix(token, bytes) },
];

export const LAYOUTS: Layout[] = [
  {
    id: 'uuid',
    title: 'Rotating UUID + name PV',
    platforms: ['ios'],
    payload: (token) => ({ serviceUuids: [tokenToUuid(token)], localName: 'PV' }),
  },
  {
    id: 'uuid+fixed',
    title: 'Fixed UUID + rotating UUID',
    platforms: ['ios', 'android'],
    // iOS places both UUIDs itself; Android puts the token UUID in the scan response.
    payload: (token, platform) =>
      platform === 'ios'
        ? { serviceUuids: [PRUVISION_SERVICE_UUID, tokenToUuid(token)] }
        : { serviceUuids: [PRUVISION_SERVICE_UUID], scanResponse: { serviceUuids: [tokenToUuid(token)] } },
  },
  {
    id: 'esp',
    title: 'Current firmware (UUID; data8 in scan response)',
    platforms: ['android'],
    payload: (token) => ({
      serviceUuids: [tokenToUuid(token)],
      scanResponse: { serviceData: data(token, 8) },
    }),
  },
  {
    id: 'data8',
    title: 'Service data, 8 bytes',
    platforms: ['android'],
    payload: (token) => ({ serviceData: data(token, 8) }),
  },
  {
    id: 'fixed+data8',
    title: 'Fixed UUID; data8 in scan response',
    platforms: ['android'],
    payload: (token) => ({
      serviceUuids: [PRUVISION_SERVICE_UUID],
      scanResponse: { serviceData: data(token, 8) },
    }),
  },
  {
    id: 'data16',
    title: 'Service data, 16 bytes (expect too large)',
    platforms: ['android'],
    payload: (token) => ({ serviceData: data(token, 16) }),
  },
];

export type ScanFilter = 'none' | 'serviceUuid' | 'name';

export type ScanCase = {
  id: string;
  platform: SpikePlatform;
  /** What must be advertising nearby. */
  source: string;
  filter: ScanFilter;
  /** iOS only. */
  allowDuplicates: boolean;
  /** What the tester does with the scanning phone. */
  phase: 'foreground' | 'background';
  minutes: number;
  question: string;
};

const ESP = 'ESP32 broadcasting a session (token changes each window)';

export const CASES: ScanCase[] = [
  {
    id: 'E1',
    platform: 'ios',
    source: ESP,
    filter: 'none',
    allowDuplicates: true,
    phase: 'foreground',
    minutes: 2,
    question: 'Q2: does iOS deliver the scan response (data8) with the advertising UUID?',
  },
  {
    id: 'E2',
    platform: 'ios',
    source: ESP,
    filter: 'none',
    allowDuplicates: false,
    phase: 'foreground',
    minutes: 4,
    question: 'Q2: without duplicates, is a changed token on the same device reported again? Span a window change.',
  },
  {
    id: 'E3',
    platform: 'ios',
    source: ESP,
    filter: 'serviceUuid',
    allowDuplicates: true,
    phase: 'foreground',
    minutes: 2,
    question: 'Does the iOS scan filter match a UUID that appears only as a service-data key?',
  },
  {
    id: 'E4',
    platform: 'ios',
    source: ESP,
    filter: 'serviceUuid',
    allowDuplicates: false,
    phase: 'background',
    minutes: 5,
    question: 'Q1: background reception on iOS (lock the phone). Only meaningful if E3 received.',
  },
  {
    id: 'E5',
    platform: 'android',
    source: ESP,
    filter: 'none',
    allowDuplicates: false,
    phase: 'foreground',
    minutes: 2,
    question: 'Baseline: both carriers on Android.',
  },
  {
    id: 'E6',
    platform: 'android',
    source: ESP,
    filter: 'serviceUuid',
    allowDuplicates: false,
    phase: 'foreground',
    minutes: 2,
    question: 'Does the Android service-UUID filter match a service-data UUID?',
  },
  {
    id: 'E7',
    platform: 'android',
    source: ESP,
    filter: 'name',
    allowDuplicates: false,
    phase: 'background',
    minutes: 5,
    question: 'Q1: background reception on Android, screen off, filtered by name PV.',
  },
  {
    id: 'E8',
    platform: 'android',
    source: ESP,
    filter: 'serviceUuid',
    allowDuplicates: false,
    phase: 'background',
    minutes: 5,
    question: 'Q1: background reception on Android, screen off, filtered by the fixed UUID. Only if E6 received.',
  },
  {
    id: 'P1',
    platform: 'android',
    source: 'iPhone advertising "Rotating UUID + name PV", in the foreground',
    filter: 'none',
    allowDuplicates: false,
    phase: 'foreground',
    minutes: 2,
    question: 'Q3: the iPhone rotating UUID read by Android.',
  },
  {
    id: 'P2',
    platform: 'ios',
    source: 'Other iPhone advertising "Rotating UUID + name PV", in the foreground',
    filter: 'none',
    allowDuplicates: true,
    phase: 'foreground',
    minutes: 2,
    question: 'Q3: the iPhone rotating UUID read by another iPhone.',
  },
  {
    id: 'P3',
    platform: 'android',
    source: 'iPhone advertising "Fixed UUID + rotating UUID", in the foreground',
    filter: 'serviceUuid',
    allowDuplicates: false,
    phase: 'background',
    minutes: 3,
    question: 'Does the iPhone fixed+token layout pass a filtered, screen-off Android scan with the token?',
  },
  {
    id: 'P4',
    platform: 'ios',
    source: 'Other iPhone advertising "Fixed UUID + rotating UUID", in the foreground',
    filter: 'serviceUuid',
    allowDuplicates: false,
    phase: 'background',
    minutes: 3,
    question: 'The same for a locked iPhone: is the token delivered in the background?',
  },
  {
    id: 'P5',
    platform: 'ios',
    source: 'Android advertising "Service data, 8 bytes"',
    filter: 'none',
    allowDuplicates: true,
    phase: 'foreground',
    minutes: 2,
    question: 'Q4: Android service data under a 128-bit UUID read by an iPhone.',
  },
  {
    id: 'P6',
    platform: 'ios',
    source: 'Android advertising "Fixed UUID; data8 in scan response"',
    filter: 'serviceUuid',
    allowDuplicates: false,
    phase: 'background',
    minutes: 3,
    question: 'Candidate for the Physical Master: fixed UUID listed, token in the scan response, iPhone locked.',
  },
  {
    id: 'P7',
    platform: 'android',
    source: 'iPhone advertising "Rotating UUID + name PV" with the app in the BACKGROUND',
    filter: 'none',
    allowDuplicates: false,
    phase: 'foreground',
    minutes: 2,
    question: 'Overflow area: expect no token from a backgrounded iPhone.',
  },
];
