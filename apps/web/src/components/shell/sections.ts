import type { CurrentUser } from '@/lib/session/current-user';
import type { IconName } from '../ui/icon';

export interface Section {
  href: string;
  icon: IconName;
  label: string;
  /** Active only on this path, not below it (the platform overview). */
  exact?: boolean;
  /** Other words people may type for it in the command palette. */
  keywords?: string;
}

/** Sections of the Institution Admin panel (mock-ups W02–W10), in the dock. */
const ADMIN_SECTIONS: Section[] = [
  { href: '/dashboard', icon: 'home', label: 'Dashboard', keywords: 'home today' },
  { href: '/users', icon: 'people', label: 'Users & roles', keywords: 'people students instructors' },
  { href: '/courses', icon: 'book', label: 'Courses & timetables', keywords: 'schedule slots' },
  { href: '/imports', icon: 'upload', label: 'Data import', keywords: 'csv sis obs' },
  { href: '/devices', icon: 'device', label: 'Physical Masters', keywords: 'devices fleet ble' },
  { href: '/policies', icon: 'sliders', label: 'Policies', keywords: 'windows threshold' },
  { href: '/reports', icon: 'archive', label: 'Reports & retention', keywords: 'attendance export' },
  { href: '/notifications', icon: 'bell', label: 'Notifications', keywords: 'alerts inbox' },
];

/** Sections of the platform console (mock-ups P01–P03), by platform role (UC-18, UC-19). */
const PLATFORM_SECTIONS: (Section & { roles: CurrentUser['platformRoles'] })[] = [
  { href: '/platform', icon: 'home', label: 'Overview', exact: true, roles: ['SYSTEM_ADMIN', 'SUPERADMIN'] },
  { href: '/platform/institutions', icon: 'building', label: 'Institutions', roles: ['SUPERADMIN'] },
  { href: '/platform/firmware', icon: 'cpu', label: 'Firmware & fleet', roles: ['SYSTEM_ADMIN'] },
  { href: '/platform/admins', icon: 'key', label: 'Platform admins', roles: ['SUPERADMIN'] },
  { href: '/platform/settings', icon: 'sliders', label: 'Settings', roles: ['SUPERADMIN'] },
  { href: '/platform/audit', icon: 'archive', label: 'Audit log', roles: ['SUPERADMIN'] },
];

export type Scope = 'institution' | 'platform';

export function sectionsFor(user: CurrentUser, scope: Scope): Section[] {
  return scope === 'platform'
    ? PLATFORM_SECTIONS.filter((s) => s.roles.some((role) => user.platformRoles.includes(role)))
    : ADMIN_SECTIONS;
}

export interface Command {
  label: string;
  href: string;
  group: 'Go to' | 'Actions';
  /** Other words people may type for it. */
  keywords?: string;
}

/** The command palette: every section, the pages below them, and frequent actions. */
export function commandsFor(user: CurrentUser, scope: Scope): Command[] {
  const goTo = (label: string, href: string, keywords?: string): Command => ({
    label,
    href,
    group: 'Go to',
    keywords,
  });
  const sections = sectionsFor(user, scope).map((s) => goTo(s.label, s.href, s.keywords));
  if (scope === 'platform') return sections;
  return [
    ...sections,
    goTo('Rooms', '/courses/rooms', 'classrooms timetable'),
    goTo('Terms', '/courses/terms', 'semester calendar session generation'),
    goTo('Exports', '/reports/exports', 'csv pdf download'),
    goTo('Retention', '/reports/retention', 'kvkk delete anonymise'),
    goTo('Audit log', '/reports/audit', 'history changes'),
    goTo('Student information system', '/imports/sis', 'sis edumetrics obs sync integration'),
    { label: 'Register device', href: '/devices/new', group: 'Actions', keywords: 'physical master pair add' },
    { label: 'New import', href: '/imports', group: 'Actions', keywords: 'upload csv data' },
  ];
}
