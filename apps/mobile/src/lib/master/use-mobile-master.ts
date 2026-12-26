// Mobile Master (UC-06, SCN-04): the instructor's phone advertises the token
// of the current window from GET /sessions/{id}/plan and switches tokens at
// the window boundaries. Broadcasting lives as long as the I03 screen: on iOS
// the app must stay in the foreground with the screen on anyway.

import BleAdvertiser from '@modules/ble-advertiser';
import { useQuery } from '@tanstack/react-query';
import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import { useEffect, useRef, useState } from 'react';
import { Platform } from 'react-native';

import { api, call } from '@/lib/api/client';
import { describeError } from '@/lib/api/problem';
import { keys, type ClassSession } from '@/lib/api/queries';
import { mobileMasterPayload } from '@/lib/ble/layout';
import { requestBlePermissions } from '@/lib/ble/permissions';

const KEEP_AWAKE = 'mobile-master';

export type PlanWindow = { index: number; startsAt: string; endsAt: string; bleToken: string };

export type MobileMasterState = {
  status: 'preparing' | 'broadcasting' | 'between' | 'paused' | 'stopped' | 'error';
  window: PlanWindow | null;
  windows: PlanWindow[];
  error: string | null;
};

export function currentWindow(windows: PlanWindow[], now: number): PlanWindow | null {
  return windows.find((w) => Date.parse(w.startsAt) <= now && now < Date.parse(w.endsAt)) ?? null;
}

export function useMobileMaster(session: ClassSession | undefined): MobileMasterState {
  const id = session?.id ?? '';
  const plan = useQuery({
    queryKey: [...keys.plan(id), session?.planVersion],
    queryFn: () => call(api.GET('/api/v1/sessions/{id}/plan', { params: { path: { id } } })),
    enabled: !!session && session.masterType === 'MOBILE' && (session.state === 'ACTIVE' || session.state === 'PAUSED'),
  });
  const over = session?.state === 'ENDED' || session?.state === 'CANCELLED';
  const [state, setState] = useState<MobileMasterState>({ status: 'preparing', window: null, windows: [], error: null });
  const advertised = useRef<string | null>(null);
  const [ready, setReady] = useState<boolean | null>(null);

  // Permissions and the radio, once.
  useEffect(() => {
    let live = true;
    void (async () => {
      const allowed = await requestBlePermissions();
      const radio = allowed ? await BleAdvertiser.prepare() : 'unauthorized';
      if (!live) return;
      if (radio === 'poweredOn') setReady(true);
      else {
        setReady(false);
        setState((s) => ({ ...s, status: 'error', error: radioMessage(radio) }));
      }
    })();
    const sub = BleAdvertiser.addListener('onStateChange', ({ state: radio }) => {
      setReady(radio === 'poweredOn');
      if (radio !== 'poweredOn') {
        advertised.current = null;
        setState((s) => ({ ...s, status: 'error', error: radioMessage(radio) }));
      }
    });
    void activateKeepAwakeAsync(KEEP_AWAKE);
    return () => {
      live = false;
      sub.remove();
      deactivateKeepAwake(KEEP_AWAKE);
      advertised.current = null;
      void BleAdvertiser.stop();
    };
  }, []);

  // The token of the current window, re-checked every second.
  useEffect(() => {
    if (!ready || !session) return;
    // Over (ended by the clock, by a colleague, or a pause that ran out), or
    // the plan changed and the new one is not here yet: nothing valid to
    // broadcast. Without this the last token would stay on air, because the
    // plan of an ended session is never fetched.
    if (over || !plan.data) {
      if (advertised.current !== null) {
        advertised.current = null;
        BleAdvertiser.stop().catch(() => undefined);
      }
      return;
    }
    const windows = plan.data.windows.filter((w): w is PlanWindow => !!w.startsAt && !!w.endsAt);
    const tick = async () => {
      const now = Date.now();
      // Handed back to the classroom device: stop at once, even with a plan in hand.
      const mine = session.masterType === 'MOBILE';
      const current = session.state === 'ACTIVE' && mine ? currentWindow(windows, now) : null;
      const token = current?.bleToken ?? null;
      if (token !== advertised.current) {
        advertised.current = token;
        try {
          if (token) await BleAdvertiser.start(mobileMasterPayload(token, Platform.OS === 'ios' ? 'ios' : 'android'));
          else await BleAdvertiser.stop();
        } catch (e) {
          advertised.current = null;
          setState({ status: 'error', window: current, windows, error: describeError(e) });
          return;
        }
      }
      const status: MobileMasterState['status'] =
        session.state === 'PAUSED'
          ? 'paused'
          : session.state === 'ENDED' || !mine
            ? 'stopped'
            : current
              ? 'broadcasting'
              : 'between';
      setState({ status, window: current, windows, error: null });
    };
    void tick();
    const timer = setInterval(() => void tick(), 1000);
    return () => clearInterval(timer);
  }, [ready, plan.data, session, over]);

  if (over) return { ...state, status: 'stopped', window: null, error: null };
  if (plan.isError && state.status !== 'error') {
    return { ...state, status: 'error', error: describeError(plan.error) };
  }
  return state;
}

function radioMessage(state: string): string {
  switch (state) {
    case 'poweredOff':
      return 'Bluetooth is off. Turn it on to broadcast.';
    case 'unauthorized':
      return 'PRUVISION may not use Bluetooth. Allow it in Settings to broadcast.';
    case 'unsupported':
      return 'This phone cannot broadcast over Bluetooth.';
    default:
      return 'Bluetooth is not ready yet.';
  }
}
