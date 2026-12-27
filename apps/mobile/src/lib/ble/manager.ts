// One BLE central for the whole app. The evidence collector, device setup and the
// development spike both scan; whoever claims the scanner owns it.

import { Platform } from 'react-native';
import BleManager, { BleState } from 'react-native-ble-manager';

import { requestBlePermissions } from './permissions';

let started: Promise<boolean> | null = null;

/**
 * Asks for permissions and starts the central once. Resolves false without
 * permission. Headless (no screen), permissions are only checked.
 */
export function startBle(interactive = true): Promise<boolean> {
  started ??= (async () => {
    if (!(await requestBlePermissions(interactive))) {
      started = null;
      return false;
    }
    // iOS: with a restore identifier, iOS keeps the scan going after it ends the
    // app and relaunches it in the background on a match (state restoration).
    // It does not after the student swipes the app away.
    await BleManager.start({
      showAlert: false,
      restoreIdentifierKey: Platform.OS === 'ios' ? 'app.pruvision.evidence' : undefined,
    });
    return true;
  })();
  return started;
}

export async function bleState(): Promise<BleState> {
  return BleManager.checkState();
}

export type ScanOwner = 'evidence' | 'spike' | 'setup';
let owner: ScanOwner | null = null;

export const scanner = {
  claim(who: ScanOwner) {
    owner = who;
  },
  release(who: ScanOwner) {
    if (owner === who) owner = null;
  },
  /** The spike and device setup take precedence; evidence capture pauses meanwhile. */
  mayScan(who: ScanOwner) {
    return owner === null || owner === who;
  },
  get owner() {
    return owner;
  },
};
