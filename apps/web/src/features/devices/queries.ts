import 'server-only';
import type { Schema } from '@pruvision/contracts';
import { api, unwrap } from '@/lib/api/client';
import { todayRange } from '@/lib/format';
import { deviceScreen } from './display/device-screens';
import type { DisplayScreen } from './display/faces';
import { isIdentifying } from './state';

/** W07 / UC-15 */
export async function listDevices() {
  const client = await api();
  return unwrap(await client.GET('/api/v1/devices'));
}

/** Rooms for the registration form. */
export async function listRooms() {
  const client = await api();
  const page = unwrap(await client.GET('/api/v1/rooms', { params: { query: { limit: 200 } } }));
  return page.items.map((room) => ({ id: room.id, name: room.name }));
}

/** W08 */
export async function getDevice(id: string) {
  const client = await api();
  return unwrap(await client.GET('/api/v1/devices/{id}', { params: { path: { id } } }));
}

/** W08: the latest commands and the device's answers. */
export async function listCommands(id: string) {
  const client = await api();
  return unwrap(await client.GET('/api/v1/devices/{id}/commands', { params: { path: { id } } }));
}

/** Setup over USB: this server as Physical Masters reach it. */
export async function deviceServerAddress() {
  const client = await api();
  return unwrap(await client.GET('/api/v1/devices/server-address'));
}

/** Rooms without a Physical Master; `keep` stays in the list (the device's own room). */
export async function freeRooms(keep?: string | null) {
  const [rooms, devices] = await Promise.all([listRooms(), listDevices()]);
  return rooms.filter((room) => room.id === keep || !devices.some((d) => d.roomId === room.id));
}

type Session = Schema<'SessionResponse'>;

/**
 * Today's sessions that are not cancelled, by room: what the devices' displays show
 * comes from them. Decoration, so a failure gives no sessions instead of an error.
 */
export async function sessionsTodayByRoom(now = new Date()): Promise<Map<string, Session[]>> {
  const client = await api();
  const { from, to } = todayRange(now);
  const result = await client.GET('/api/v1/sessions', {
    params: { query: { from: from.toISOString(), to: to.toISOString() } },
  });
  const byRoom = new Map<string, Session[]>();
  for (const session of result.data ?? []) {
    if (session.state === 'CANCELLED') continue;
    byRoom.set(session.roomId, [...(byRoom.get(session.roomId) ?? []), session]);
  }
  return byRoom;
}

/**
 * W08: the device's display, with the open window's live count and the instructor
 * while it broadcasts (the window screen shows them), and flashing while found.
 */
export async function deviceDisplay(
  device: Schema<'DeviceResponse'>,
  commands: Schema<'DeviceCommandResponse'>[],
  now = new Date(),
): Promise<DisplayScreen> {
  const sessions = device.roomId ? ((await sessionsTodayByRoom(now)).get(device.roomId) ?? []) : [];
  const onAir = sessions.find(
    (s) =>
      s.masterType === 'PHYSICAL' &&
      (s.state === 'ACTIVE' || s.state === 'PAUSED') &&
      s.windows.some((w) => Date.parse(w.startsAt) <= now.getTime() && now.getTime() < Date.parse(w.endsAt)),
  );
  let live: { present: number; enrolled: number } | null = null;
  let instructor: string | null = null;
  if (onAir) {
    const client = await api();
    const [counts, teacher] = await Promise.all([
      client.GET('/api/v1/sessions/{id}/live', { params: { path: { id: onAir.id } } }),
      client.GET('/api/v1/users/{userId}', { params: { path: { userId: onAir.instructorUserId } } }),
    ]);
    const open = counts.data?.windows.find(
      (w) => Date.parse(w.startsAt) <= now.getTime() && now.getTime() < Date.parse(w.endsAt),
    );
    if (counts.data && open) live = { present: open.studentsWithEvidence, enrolled: counts.data.enrolled };
    instructor = teacher.data?.fullName ?? null;
  }
  return deviceScreen({
    device,
    now,
    sessions,
    live,
    instructor,
    identifying: device.online && isIdentifying(commands, now),
  });
}
