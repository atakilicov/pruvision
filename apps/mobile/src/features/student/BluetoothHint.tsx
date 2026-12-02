import { Linking, Platform, View } from 'react-native';

import { Button, Hint } from '@/components/ui';
import { useCollector } from '@/lib/evidence/hooks';

// iOS stops background work for an app the student swipes away in the app switcher.
const POCKET = Platform.OS === 'ios' ? 'works in your pocket; do not swipe PRUVISION away' : 'works with the phone in your pocket';

/**
 * One line under the live card: is the phone able to record right now?
 * `quiet` (Today) says something only when it cannot.
 */
export function BluetoothHint({ quiet }: { quiet?: boolean }) {
  const s = useCollector();
  let hint;
  if (s.permission === 'denied' || s.bluetooth === 'unauthorized') {
    hint = (
      <>
        <Hint icon="bluetooth" tone="red" text="PRUVISION may not use Bluetooth, so attendance cannot be recorded." />
        <Button title="Open Settings" kind="plain" onPress={() => void Linking.openSettings()} />
      </>
    );
  } else if (s.bluetooth === 'off') {
    hint = <Hint icon="bluetooth" tone="orange" text="Bluetooth is off. Turn it on before class." />;
  } else if (quiet) {
    hint = null;
  } else if (s.scanning && s.inProgress.length > 0) {
    hint = <Hint icon="radio-outline" text={`Listening for the classroom signal · ${POCKET}`} />;
  } else {
    hint = <Hint icon="bluetooth" text={`Bluetooth on · ${POCKET}`} />;
  }
  return (
    <View>
      {hint}
      {s.pending > 0 && (!quiet || s.syncError) ? (
        <Hint
          icon="cloud-upload-outline"
          tone={s.syncError ? 'orange' : undefined}
          text={`${s.pending} ${s.pending === 1 ? 'observation' : 'observations'} waiting to be sent${s.syncError ? ' · offline' : ''}`}
        />
      ) : null}
    </View>
  );
}
