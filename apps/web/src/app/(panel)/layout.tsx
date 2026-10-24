import { redirect } from 'next/navigation';
import styles from '@/components/shell/shell.module.css';
import { SpatialShell } from '@/components/shell/spatial-shell';
import { Button } from '@/components/ui/primitives';
import { signOut } from '@/features/auth/actions';
import { dashboardFigures } from '@/features/dashboard/queries';
import { fleetLabel, fleetScreen, FLEET_UNKNOWN, type FleetFigures } from '@/features/devices/display/faces';
import { unreadCount } from '@/features/notifications/queries';
import { getCurrentUser, isInstitutionAdmin } from '@/lib/session/current-user';

/** Every page of the panel needs an Institution Admin of the selected institution. */
export default async function PanelLayout({ children }: LayoutProps<'/'>) {
  const user = await getCurrentUser();
  if (!user.institution && user.platformRoles.length > 0) redirect('/platform');
  if (!isInstitutionAdmin(user)) {
    return (
      <main className={styles.notice}>
        <h1>This panel is for Institution Admins</h1>
        <p>Instructors and students use the PRUVISION mobile app.</p>
        <form action={signOut}>
          <Button variant="secondary" type="submit">
            Sign out
          </Button>
        </form>
      </main>
    );
  }
  // The device in the shell shows the fleet; it is decoration, so a failure must not break the page.
  const [unread, figures] = await Promise.all([unreadCount(), dashboardFigures().catch(() => null)]);
  const fleet: FleetFigures | null = figures && { ...figures.devices, live: figures.sessions.live };
  return (
    <SpatialShell
      user={user}
      scope="institution"
      unread={unread}
      fleet={{ screen: fleet ? fleetScreen(fleet) : FLEET_UNKNOWN, label: fleetLabel(fleet) }}
    >
      {children}
    </SpatialShell>
  );
}
