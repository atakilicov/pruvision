import { PermissionsAndroid, Platform, type Permission } from 'react-native';

/**
 * Android runtime permissions for scanning and advertising. Android 12+ needs
 * the "nearby devices" permissions (BLUETOOTH_SCAN is declared neverForLocation);
 * Android 11 and older need location to scan. iOS asks when Bluetooth is first used.
 */
export async function requestBlePermissions(): Promise<boolean> {
  if (Platform.OS !== 'android') return true;
  const wanted: Permission[] =
    Number(Platform.Version) >= 31
      ? [
          PermissionsAndroid.PERMISSIONS.BLUETOOTH_SCAN,
          PermissionsAndroid.PERMISSIONS.BLUETOOTH_CONNECT,
          PermissionsAndroid.PERMISSIONS.BLUETOOTH_ADVERTISE,
        ]
      : [PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION];
  const result = await PermissionsAndroid.requestMultiple(wanted);
  return wanted.every((p) => result[p] === PermissionsAndroid.RESULTS.GRANTED);
}
