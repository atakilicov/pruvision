import type { Metadata } from 'next';
import Link from 'next/link';
import { FormDialog } from '@/components/ui/form-dialog';
import { EmptyState, LinkRow, Muted, PageHeader, Table, Toolbar } from '@/components/ui/primitives';
import { createRoom } from '@/features/courses/actions';
import { listRooms } from '@/features/courses/queries';
import { CoursesTabs } from '@/features/courses/tabs';
import { listDevices } from '@/features/devices/queries';

export const metadata: Metadata = { title: 'Rooms' };

/** W04: rooms and their Physical Masters. */
export default async function RoomsPage() {
  const [rooms, devices] = await Promise.all([listRooms(), listDevices()]);
  const deviceByRoom = new Map(devices.filter((d) => d.roomId).map((d) => [d.roomId!, d]));
  return (
    <>
      <PageHeader
        title="Courses & timetables"
        subtitle="Rooms where sessions take place. A room has at most one Physical Master."
        actions={
          <FormDialog
            trigger="New room"
            triggerIcon="plus"
            title="New room"
            submitLabel="Create room"
            action={createRoom}
            fields={[
              { name: 'name', label: 'Name', placeholder: 'B-204' },
              { name: 'building', label: 'Building', hint: 'Optional.' },
              { name: 'capacity', label: 'Seats', type: 'number', hint: 'Optional.' },
            ]}
          />
        }
      />
      <Toolbar>
        <CoursesTabs current="rooms" />
      </Toolbar>
      {rooms.length === 0 ? (
        <EmptyState title="No rooms yet">Create rooms here or import them from a file.</EmptyState>
      ) : (
        <Table head={['Room', 'Building', 'Seats', 'Physical Master', '']}>
          {rooms.map((room) => {
            const device = deviceByRoom.get(room.id);
            return (
              <LinkRow key={room.id} href={`/courses/rooms/${room.id}`} title={room.name}>
                <td>{room.building ?? <Muted>—</Muted>}</td>
                <td>{room.capacity ?? <Muted>—</Muted>}</td>
                <td>
                  {device ? (
                    <Link href={`/devices/${device.id}`}>{device.serialNumber}</Link>
                  ) : (
                    <Muted>none</Muted>
                  )}
                </td>
              </LinkRow>
            );
          })}
        </Table>
      )}
    </>
  );
}
