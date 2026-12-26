import type { Metadata } from 'next';
import { LinkSelect } from '@/components/ui/link-select';
import Link from 'next/link';
import { BackLink, Card, EmptyState, PageHeader, Toolbar } from '@/components/ui/primitives';
import styles from '@/features/courses/courses.module.css';
import { defaultTerm, getRoom, listTerms } from '@/features/courses/queries';
import { TimetableGrid } from '@/features/courses/timetable-grid';
import { listDevices } from '@/features/devices/queries';

export const metadata: Metadata = { title: 'Room timetable' };

/** W04: a room's weekly timetable across courses (mock-up "Room B-204 · Physical Master"). */
export default async function RoomPage({ params, searchParams }: PageProps<'/courses/rooms/[id]'>) {
  const { id } = await params;
  const query = await searchParams;
  const terms = await listTerms();
  const termId = typeof query.term === 'string' ? query.term : defaultTerm(terms)?.id;
  const [{ room, slots }, devices] = await Promise.all([getRoom(id, termId), listDevices()]);
  const device = devices.find((d) => d.roomId === id);

  return (
    <>
      <BackLink href="/courses/rooms">Rooms</BackLink>
      <PageHeader
        title={`Room ${room.name}`}
        subtitle={
          device ? (
            <>
              Physical Master <Link href={`/devices/${device.id}`}>{device.serialNumber}</Link>
            </>
          ) : (
            'No Physical Master: sessions here use Mobile Master.'
          )
        }
      />
      <Toolbar>
        {terms.length > 0 && (
          <LinkSelect
            label="Term"
            value={`/courses/rooms/${id}?term=${termId ?? ''}`}
            options={terms.map((t) => ({ label: t.name, href: `/courses/rooms/${id}?term=${t.id}` }))}
          />
        )}
        <span className={styles.legend}>
          <span>
            <i data-mode="PHYSICAL" />
            Physical Master
          </span>
          <span>
            <i data-mode="MOBILE" />
            Mobile Master
          </span>
        </span>
      </Toolbar>
      {slots.length === 0 ? (
        <EmptyState title="Nothing booked in this room">
          Add slots on a course page to book the room.
        </EmptyState>
      ) : (
        <Card>
          <TimetableGrid
            slots={slots.map((s) => ({
              ...s,
              title: s.courseCode,
              subtitle: s.courseTitle,
              href: `/courses/${s.courseId}`,
            }))}
          />
        </Card>
      )}
    </>
  );
}
