import Link from 'next/link';
import type { ReactNode } from 'react';
import type { DisplayScreen } from '@/features/devices/display/faces';
import { DeviceSlot } from '@/features/devices/stage/device-slot';
import { StageProvider } from '@/features/devices/stage/stage';
import type { CurrentUser } from '@/lib/session/current-user';
import { BrandLockup, BrandMark } from '../ui/brand';
import { CommandPalette } from './command-palette';
import { Dock } from './dock';
import { commandsFor, sectionsFor, type Scope } from './sections';
import styles from './shell.module.css';
import { UserMenu } from './user-menu';

/**
 * The spatial shell (WD-09, WD-16): the room, floating ornaments at the top
 * (identity on the left; search, account and the small device on the right), the
 * dock at the bottom, the command palette, and the one persistent 3D device.
 */
export function SpatialShell({
  user,
  scope,
  unread,
  fleet,
  children,
}: {
  user: CurrentUser;
  scope: Scope;
  unread: number;
  /** The fleet as the display shows it, and its state in words for the device link. */
  fleet: { screen: DisplayScreen; label: string };
  children: ReactNode;
}) {
  const platform = scope === 'platform';
  const home = platform ? '/platform' : '/dashboard';
  const place = platform ? 'PRUVISION platform' : (user.institution?.name ?? 'PRUVISION');
  const role = platform
    ? user.platformRoles.includes('SUPERADMIN')
      ? 'Superadmin'
      : 'System Admin'
    : 'Institution Admin';
  return (
    <StageProvider screen={fleet.screen} link={{ href: platform ? '/platform' : '/devices', label: fleet.label }}>
      <div className={styles.shell}>
        <header className={styles.ornaments}>
          <Link href={home} className={styles.identity}>
            <BrandLockup height={17} className={styles.lockup} />
            <BrandMark height={22} className={styles.markOnly} decorative />
            <span className={styles.place}>{platform ? 'Platform' : place}</span>
          </Link>
          <div className={styles.controls}>
            <CommandPalette commands={commandsFor(user, scope)} />
            <UserMenu user={user} role={role} place={place} />
            <DeviceSlot variant="corner" className={styles.corner} />
          </div>
        </header>
        <main className={styles.main}>{children}</main>
        <Dock sections={sectionsFor(user, scope)} unread={unread} />
      </div>
    </StageProvider>
  );
}
