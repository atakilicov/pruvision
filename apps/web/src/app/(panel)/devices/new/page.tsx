import type { Metadata } from 'next';
import { BackLink, PageHeader } from '@/components/ui/primitives';
import { freeRooms } from '@/features/devices/queries';
import { SetupWizard } from '@/features/devices/setup-wizard';

export const metadata: Metadata = { title: 'Set up a Physical Master' };

/** W07 → onboarding (UC-14 steps 1–3, SCN-07). */
export default async function NewDevicePage({ searchParams }: PageProps<'/devices/new'>) {
  const [rooms, { serial, code }] = await Promise.all([freeRooms(), searchParams]);
  // From setup over USB: the serial number and the code the device reported.
  const initial =
    typeof serial === 'string' && typeof code === 'string'
      ? { serialNumber: serial, pairingCode: code }
      : undefined;
  return (
    <>
      <BackLink href="/devices">Physical Masters</BackLink>
      <PageHeader
        title="Set up a Physical Master"
        subtitle="About five minutes, at the device in the classroom"
      />
      <SetupWizard rooms={rooms} initial={initial} />
    </>
  );
}
