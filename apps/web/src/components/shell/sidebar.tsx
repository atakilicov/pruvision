import { signOut } from '@/features/auth/actions';
import { unreadCount } from '@/features/notifications/queries';
import type { CurrentUser } from '@/lib/session/current-user';
import { BrandLockup, BrandMark } from '../ui/brand';
import { Icon, type IconName } from '../ui/icon';
import { Tile } from '../ui/primitives';
import { NavItem } from './nav-item';
import styles from './shell.module.css';

type Section = { href: string; icon: IconName; label: string };

/** Sections of the Institution Admin panel (mock-ups W02–W10). */
const ADMIN_SECTIONS: Section[] = [
  { href: '/dashboard', icon: 'home', label: 'Dashboard' },
  { href: '/users', icon: 'people', label: 'Users & roles' },
  { href: '/courses', icon: 'book', label: 'Courses & timetables' },
  { href: '/imports', icon: 'upload', label: 'Data import' },
  { href: '/devices', icon: 'device', label: 'Physical Masters' },
  { href: '/policies', icon: 'sliders', label: 'Policies' },
  { href: '/reports', icon: 'archive', label: 'Reports & retention' },
];

/** Sections of the platform console (mock-ups P01–P03), by platform role (UC-18, UC-19). */
const PLATFORM_SECTIONS: (Section & { roles: ('SYSTEM_ADMIN' | 'SUPERADMIN')[] })[] = [
  { href: '/platform', icon: 'home', label: 'Overview', roles: ['SYSTEM_ADMIN', 'SUPERADMIN'] },
  { href: '/platform/institutions', icon: 'building', label: 'Institutions', roles: ['SUPERADMIN'] },
  { href: '/platform/firmware', icon: 'cpu', label: 'Firmware & fleet', roles: ['SYSTEM_ADMIN'] },
  { href: '/platform/admins', icon: 'key', label: 'Platform admins', roles: ['SUPERADMIN'] },
  { href: '/platform/settings', icon: 'sliders', label: 'Settings', roles: ['SUPERADMIN'] },
  { href: '/platform/audit', icon: 'archive', label: 'Audit log', roles: ['SUPERADMIN'] },
];

export async function Sidebar({ user, scope }: { user: CurrentUser; scope: 'institution' | 'platform' }) {
  const platform = scope === 'platform';
  const unread = platform ? 0 : await unreadCount();
  const sections = platform
    ? PLATFORM_SECTIONS.filter((s) => s.roles.some((role) => user.platformRoles.includes(role)))
    : ADMIN_SECTIONS;
  return (
    <aside className={styles.sidebar}>
      {/* The platform heading below already names the product; there the mark replaces the tile. */}
      {!platform && (
        <div className={styles.brand}>
          <BrandLockup height={24} />
        </div>
      )}
      <div className={styles.org}>
        {platform ? <BrandMark height={30} decorative /> : <Tile icon="building" tone="blue" />}
        <div>
          <b>{platform ? 'PRUVISION Platform' : (user.institution?.name ?? 'PRUVISION')}</b>
          <span>{platform ? platformRoleLabel(user) : 'Institution Admin'}</span>
        </div>
      </div>
      <nav className={styles.nav} aria-label="Sections">
        {sections.map(({ href, icon, label }) => (
          <NavItem key={href} href={href} icon={icon} label={label} exact={href === '/platform'} />
        ))}
        {!platform && <NavItem href="/notifications" icon="bell" label="Notifications" count={unread} />}
      </nav>
      <div className={styles.footer}>
        <span className={styles.user}>
          <Icon name="person" size={15} />
          <span>{user.fullName}</span>
        </span>
        <form action={signOut}>
          <button type="submit" className={styles.signOut} aria-label="Sign out" title="Sign out">
            <Icon name="signOut" size={16} />
          </button>
        </form>
      </div>
    </aside>
  );
}

function platformRoleLabel(user: CurrentUser): string {
  return user.platformRoles.includes('SUPERADMIN') ? 'Superadmin' : 'System Admin';
}
