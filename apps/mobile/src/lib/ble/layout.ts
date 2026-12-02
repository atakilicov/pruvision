// The on-air layout (sdd/device-protocol.md §3.2), shared with the Physical
// Master (firmware/main/beacon.h). Passive scans, which iOS uses in the
// background and with the screen off, never see the scan response, so the
// advertising packet itself carries the fixed PRUVISION UUID (what background
// filters match) and the first 8 token bytes (manufacturer data, company
// 0xFFFF). The scan response adds the whole token as a 128-bit UUID.
//
// Mobile Master: Android advertises exactly that layout. iOS can advertise
// only UUIDs and places them itself, so an iPhone Mobile Master sends the
// fixed UUID and the token UUID; a student iPhone in the background may then
// miss the token (only the Physical Master reaches pockets on iOS for now).

import type { AdvertisingPayload } from '@modules/ble-advertiser';
import {
  BleScanCallbackType,
  BleScanMatchCount,
  BleScanMatchMode,
  BleScanMode,
  type ScanOptions,
} from 'react-native-ble-manager';

import { PRUVISION_LOCAL_NAME, PRUVISION_SERVICE_UUID, TOKEN_PREFIX_BYTES, tokenPrefix, tokenToUuid } from './encoding';

export type BlePlatform = 'ios' | 'android';

const COMPANY_ID_TESTING = 0xffff;

export function mobileMasterPayload(token: string, platform: BlePlatform): AdvertisingPayload {
  const tokenUuid = tokenToUuid(token);
  return platform === 'ios'
    ? { serviceUuids: [PRUVISION_SERVICE_UUID, tokenUuid] }
    : {
        serviceUuids: [PRUVISION_SERVICE_UUID],
        manufacturerData: { companyId: COMPANY_ID_TESTING, data: tokenPrefix(token, TOKEN_PREFIX_BYTES) },
        scanResponse: { serviceUuids: [tokenUuid] },
      };
}

/**
 * iOS scans without a filter only in the foreground during a session (it also
 * reads older firmware that lists the fixed UUID in the scan response); in
 * every other case it scans for the fixed UUID, the only scan iOS keeps
 * running in the background and on the student's behalf after it ends the app.
 * Android filters on the fixed UUID or the name, so scans continue with the
 * screen off.
 */
export function evidenceScanOptions(platform: BlePlatform, foreground: boolean, inSession = true): ScanOptions {
  if (platform === 'ios') {
    const open = foreground && inSession;
    return {
      serviceUUIDs: open ? [] : [PRUVISION_SERVICE_UUID],
      allowDuplicates: foreground,
      seconds: 0,
    };
  }
  return {
    serviceUUIDs: [PRUVISION_SERVICE_UUID],
    exactAdvertisingName: PRUVISION_LOCAL_NAME,
    scanMode: foreground ? BleScanMode.LowLatency : BleScanMode.Balanced,
    matchMode: BleScanMatchMode.Aggressive,
    callbackType: BleScanCallbackType.AllMatches,
    numberOfMatches: BleScanMatchCount.MaxAdvertisements,
    legacy: true,
    seconds: 0,
  };
}
