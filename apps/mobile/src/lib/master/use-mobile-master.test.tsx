// The phone must go off air when the session is over, also when somebody
// else ended it: an early end changes planVersion, and the plan of an ended
// session is never fetched.

import BleAdvertiser from '@modules/ble-advertiser';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderHook, waitFor } from '@testing-library/react-native';
import type { ReactNode } from 'react';

import type { ClassSession } from '@/lib/api/queries';

import { useMobileMaster } from './use-mobile-master';

jest.mock('@modules/ble-advertiser', () => ({
  __esModule: true,
  default: {
    prepare: jest.fn(async () => 'poweredOn'),
    start: jest.fn(async () => undefined),
    stop: jest.fn(async () => undefined),
    addListener: jest.fn(() => ({ remove: jest.fn() })),
  },
}));
jest.mock('expo-keep-awake', () => ({ activateKeepAwakeAsync: jest.fn(async () => undefined), deactivateKeepAwake: jest.fn() }));
jest.mock('@/lib/ble/layout', () => ({ mobileMasterPayload: jest.fn((token: string) => ({ token })) }));
jest.mock('@/lib/ble/permissions', () => ({ requestBlePermissions: jest.fn(async () => true) }));
jest.mock('@/lib/api/client', () => ({
  api: { GET: jest.fn(() => 'plan') },
  call: jest.fn(async () => ({
    windows: [
      {
        index: 1,
        startsAt: new Date(Date.now() - 60_000).toISOString(),
        endsAt: new Date(Date.now() + 60_000).toISOString(),
        bleToken: '00112233445566778899aabbccddeeff',
      },
    ],
  })),
}));

const session = (over: Partial<ClassSession>) =>
  ({ id: 's1', masterType: 'MOBILE', state: 'ACTIVE', planVersion: 1, ...over }) as ClassSession;

it('stops advertising when the session ends with a new plan version', async () => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
  const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;
  const hook = await renderHook((s: ClassSession) => useMobileMaster(s), { wrapper, initialProps: session({}) });

  await waitFor(() => expect(hook.result.current.status).toBe('broadcasting'));
  expect(BleAdvertiser.start).toHaveBeenCalledTimes(1);
  expect(BleAdvertiser.stop).not.toHaveBeenCalled();

  // Ended early by a colleague: the remaining windows are dropped, so the plan version moves on.
  await hook.rerender(session({ state: 'ENDED', planVersion: 2 }));
  expect(hook.result.current.status).toBe('stopped');
  expect(hook.result.current.window).toBeNull();
  expect(BleAdvertiser.stop).toHaveBeenCalledTimes(1);

  await hook.unmount();
  client.clear();
});
