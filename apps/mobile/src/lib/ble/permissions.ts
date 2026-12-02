import { PermissionsAndroid, Platform, type Permission } from 'react-native';

function blePermissions(): Permission[] {
  return Number(Platform.Version) >= 31
    ? [
        PermissionsAndroid.PERMISSIONS.BLUETOOTH_SCAN,
        PermissionsAndroid.PERMISSIONS.BLUETOOTH_CONNECT,
        PermissionsAndroid.PERMISSIONS.BLUETOOTH_ADVERTISE,
      ]
    : [PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION];
}

/**
 * Android runtime permissions for scanning and advertising. Android 12+ needs
 * the "nearby devices" permissions (BLUETOOTH_SCAN is declared neverForLocation);
 * Android 11 and older need location to scan. iOS asks when Bluetooth is first used.
 * Without `interactive` (the app runs headless, with no screen to ask on) it only checks.
 */
export async function requestBlePermissions(interactive = true): Promise<boolean> {
  if (Platform.OS !== 'android') return true;
  const wanted = blePermissions();
  if (!interactive) {
    const granted = await Promise.all(wanted.map((p) => PermissionsAndroid.check(p)));
    return granted.every(Boolean);
  }
  const result = await PermissionsAndroid.requestMultiple(wanted);
  return wanted.every((p) => result[p] === PermissionsAndroid.RESULTS.GRANTED);
}

/** Android 13+: the foreground-service notification while attendance is recorded. */
export async function requestNotificationPermission(): Promise<boolean> {
  if (Platform.OS !== 'android' || Number(Platform.Version) < 33) return true;
  const result = await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS);
  return result === PermissionsAndroid.RESULTS.GRANTED;
}
