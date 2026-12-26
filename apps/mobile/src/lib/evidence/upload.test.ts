import { ApiError } from '@/lib/api/problem';

import { upload } from './upload';

const item = (n: number, rssi = -60) => ({
  eventId: `e${n}`,
  sessionId: 's1',
  source: 'BLE' as const,
  identifier: '00112233445566778899aabbccddeeff',
  observedAt: '2026-10-26T09:05:00.000Z',
  rssi,
});
const accepted = (eventId: string) => ({ eventId, status: 'ACCEPTED' as const, windowIndex: 1 });
const refuse = (status: number, code: string) => new ApiError({ status, code });

it('returns the outcomes of a batch the API takes', async () => {
  const post = jest.fn(async (items: ReturnType<typeof item>[]) => items.map((i) => accepted(i.eventId)));
  expect(await upload([item(1), item(2)], post)).toEqual([accepted('e1'), accepted('e2')]);
  expect(post).toHaveBeenCalledTimes(1);
});

it('sends a batch refused as malformed item by item, so one bad item loses only itself', async () => {
  const post = jest.fn(async (items: ReturnType<typeof item>[]) => {
    if (items.some((i) => i.rssi > 20)) throw refuse(400, 'VALIDATION_FAILED');
    return items.map((i) => accepted(i.eventId));
  });
  expect(await upload([item(1), item(2, 127), item(3)], post)).toEqual([
    accepted('e1'),
    { eventId: 'e2', status: 'REJECTED', reason: 'VALIDATION_FAILED' },
    accepted('e3'),
  ]);
  expect(post).toHaveBeenCalledTimes(4);
});

it('keeps the batch queued when it could not be judged', async () => {
  for (const error of [new ApiError({ status: 0, code: 'NETWORK_ERROR' }), refuse(503, 'SERVER_ERROR'), refuse(401, 'UNAUTHENTICATED'), refuse(429, 'TOO_MANY_REQUESTS')]) {
    const post = jest.fn(async () => {
      throw error;
    });
    await expect(upload([item(1), item(2)], post)).rejects.toBe(error);
    expect(post).toHaveBeenCalledTimes(1);
  }
});

it('stops splitting when the connection is lost half-way', async () => {
  const offline = new ApiError({ status: 0, code: 'NETWORK_ERROR' });
  const post = jest.fn(async (items: ReturnType<typeof item>[]) => {
    if (items.length > 1) throw refuse(400, 'VALIDATION_FAILED');
    if (items[0].eventId === 'e2') throw offline;
    return items.map((i) => accepted(i.eventId));
  });
  await expect(upload([item(1), item(2), item(3)], post)).rejects.toBe(offline);
});

it('ends a batch refused for another reason as rejected, so it cannot block the queue', async () => {
  const post = jest.fn(async () => {
    throw refuse(403, 'FORBIDDEN');
  });
  expect(await upload([item(1), item(2)], post)).toEqual([
    { eventId: 'e1', status: 'REJECTED', reason: 'FORBIDDEN' },
    { eventId: 'e2', status: 'REJECTED', reason: 'FORBIDDEN' },
  ]);
  expect(post).toHaveBeenCalledTimes(1);
});
