import { redirect } from 'next/navigation';
import { SpatialShell } from '@/components/shell/spatial-shell';
import { fleetLabel, fleetScreen, FLEET_UNKNOWN, type FleetFigures } from '@/features/devices/display/faces';
import { fleetOverview } from '@/features/platform/queries';
import { getCurrentUser } from '@/lib/session/current-user';

/** The platform console (P01–P03) needs a platform-scoped session (AD-09). */
export default async function PlatformLayout({ children }: LayoutProps<'/'>) {
  const user = await getCurrentUser();
  if (user.institution || user.platformRoles.length === 0) redirect('/dashboard');
  // The device shows the whole fleet, never attendance (AD-09); a failure must not break the page.
  const overview = await fleetOverview().catch(() => null);
  const fleet: FleetFigures | null = overview && {
    total: overview.totals.total,
    online: overview.totals.online,
    safeHold: overview.totals.byState.SAFE_HOLD ?? 0,
    institutions: overview.institutions.length,
  };
  return (
    <SpatialShell
      user={user}
      scope="platform"
      unread={0}
      fleet={{ screen: fleet ? fleetScreen(fleet) : FLEET_UNKNOWN, label: fleetLabel(fleet) }}
    >
      {children}
    </SpatialShell>
  );
}
