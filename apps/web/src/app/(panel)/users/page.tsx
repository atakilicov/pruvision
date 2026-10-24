import type { Schema } from '@pruvision/contracts';
import type { Metadata } from 'next';
import Link from 'next/link';
import { Icon } from '@/components/ui/icon';
import {
  Badge,
  EmptyState,
  LinkRow,
  Muted,
  PageHeader,
  Segmented,
  Status,
  Table,
} from '@/components/ui/primitives';
import { InviteDialog } from '@/features/users/invite-dialog';
import { listUsers, parseRoleFilter, type RoleFilter } from '@/features/users/queries';
import styles from '@/features/users/users.module.css';

export const metadata: Metadata = { title: 'Users & roles' };

const TABS: { filter: RoleFilter; label: string }[] = [
  { filter: 'all', label: 'All' },
  { filter: 'students', label: 'Students' },
  { filter: 'instructors', label: 'Instructors' },
  { filter: 'admins', label: 'Admins' },
];

const ROLE_BADGES = {
  STUDENT: { label: 'Student', tone: 'blue' },
  INSTRUCTOR: { label: 'Instructor', tone: 'indigo' },
  INSTITUTION_ADMIN: { label: 'Institution Admin', tone: 'gray' },
} as const;

const STATUS = {
  ACTIVE: { label: 'Active', tone: 'green' },
  INVITED: { label: 'Invited', tone: 'gray' },
  INACTIVE: { label: 'Inactive', tone: 'orange' },
} as const;

function href(role: RoleFilter, q?: string, cursor?: string): string {
  const params = new URLSearchParams();
  if (role !== 'all') params.set('role', role);
  if (q) params.set('q', q);
  if (cursor) params.set('cursor', cursor);
  const query = params.toString();
  return query ? `/users?${query}` : '/users';
}

/** W03 / UC-11 */
export default async function UsersPage({ searchParams }: PageProps<'/users'>) {
  const params = await searchParams;
  const role = parseRoleFilter(params.role);
  const q = typeof params.q === 'string' ? params.q.trim() : undefined;
  const cursor = typeof params.cursor === 'string' ? params.cursor : undefined;
  const page = await listUsers({ role, q, cursor });

  return (
    <>
      <PageHeader
        title="Users & roles"
        subtitle="Roles belong to a person’s membership in your institution."
        actions={<InviteDialog />}
      />
      <div className={styles.toolbar}>
        <form className={styles.search} role="search" action="/users">
          <Icon name="search" size={14} />
          <label className="visually-hidden" htmlFor="user-search">
            Search name, e-mail or member number
          </label>
          <input id="user-search" name="q" defaultValue={q} placeholder="Search name, e-mail or number" />
          {role !== 'all' && <input type="hidden" name="role" value={role} />}
        </form>
        <Segmented
          items={TABS.map((tab) => ({
            label: tab.label,
            href: href(tab.filter, q),
            active: tab.filter === role,
          }))}
        />
      </div>
      {page.items.length === 0 ? (
        <EmptyState title={q ? `No one matches “${q}”` : 'No members yet'}>
          {q
            ? 'Check the spelling or search by e-mail.'
            : 'Invite people, or import them from your student information system.'}
        </EmptyState>
      ) : (
        <Table head={['Name', 'E-mail', 'Member number', 'Roles', 'Status', '']}>
          {page.items.map((user: Schema<'UserResponse'>) => (
            <LinkRow key={user.membershipId} href={`/users/${user.userId}`} title={user.fullName}>
              <td>
                <Muted>{user.email}</Muted>
              </td>
              <td>{user.memberNumber ?? <Muted>—</Muted>}</td>
              <td>
                {user.roles.map((r) => (
                  <Badge key={r} tone={ROLE_BADGES[r].tone}>
                    {ROLE_BADGES[r].label}
                  </Badge>
                ))}
              </td>
              <td>
                <Status tone={STATUS[user.status].tone}>{STATUS[user.status].label}</Status>
              </td>
            </LinkRow>
          ))}
        </Table>
      )}
      <nav className={styles.pager} aria-label="Pages">
        {cursor && <Link href={href(role, q)}>First page</Link>}
        {page.nextCursor && <Link href={href(role, q, page.nextCursor)}>Next page</Link>}
      </nav>
    </>
  );
}
