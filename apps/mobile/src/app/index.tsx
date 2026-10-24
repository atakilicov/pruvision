import { Redirect } from 'expo-router';

// Until the auth screens (M01) exist, the app opens on the BLE spike.
export default function Index() {
  return <Redirect href="/dev/ble-spike" />;
}
