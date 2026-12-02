import type { Metadata } from 'next';
import { BackLink, PageHeader } from '@/components/ui/primitives';
import { deviceServerAddress, listDevices } from '@/features/devices/queries';
import { UsbSetup } from '@/features/devices/usb/usb-setup';

export const metadata: Metadata = { title: 'Set up over USB' };

/** W07 → a Physical Master on this computer's USB port: its Wi-Fi network and server. */
export default async function UsbSetupPage() {
  const [server, devices] = await Promise.all([deviceServerAddress(), listDevices()]);
  return (
    <>
      <BackLink href="/devices">Physical Masters</BackLink>
      <PageHeader
        title="Set up over USB"
        subtitle="Wi-Fi network and server of a device plugged into this computer"
      />
      <UsbSetup server={server} devices={devices.map((d) => ({ id: d.id, serialNumber: d.serialNumber }))} />
    </>
  );
}
