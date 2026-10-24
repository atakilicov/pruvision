import { Stack } from 'expo-router';

import { SpikeScreen } from '@/features/ble-spike/SpikeScreen';

export default function BleSpike() {
  return (
    <>
      <Stack.Screen options={{ title: 'BLE spike' }} />
      <SpikeScreen />
    </>
  );
}
