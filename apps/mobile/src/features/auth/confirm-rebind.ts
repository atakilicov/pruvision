import { Alert } from 'react-native';

/** NFR-S2: moving the phone binding signs the other phone out, so ask first. */
export function confirmRebind(onConfirm: () => void) {
  Alert.alert(
    'Use this phone for attendance?',
    'Your account is linked to another phone. If you continue, attendance is recorded on this phone and the other one is signed out.',
    [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Use this phone', onPress: onConfirm },
    ],
  );
}
