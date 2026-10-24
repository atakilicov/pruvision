import 'server-only';
import { api, unwrap } from '@/lib/api/client';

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

/** Rooms without a Physical Master; `keep` stays in the list (the device's own room). */
export async function freeRooms(keep?: string | null) {
  const [rooms, devices] = await Promise.all([listRooms(), listDevices()]);
  return rooms.filter((room) => room.id === keep || !devices.some((d) => d.roomId === room.id));
}
