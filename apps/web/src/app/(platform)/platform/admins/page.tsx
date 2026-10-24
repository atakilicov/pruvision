import type { Metadata } from 'next';
import { ActionButton } from '@/components/ui/action-button';
import { FormDialog } from '@/components/ui/form-dialog';
import { Badge, Muted, PageHeader, Status, Table } from '@/components/ui/primitives';
import { appointStaff, revokeStaff } from '@/features/platform/actions';
import { listStaff } from '@/features/platform/queries';

export const metadata: Metadata = { title: 'Platform admins' };

const ROLE = { SYSTEM_ADMIN: 'System Admin', SUPERADMIN: 'Superadmin' } as const;

/** UC-19 step 4: platform accounts. They never see attendance content (AD-09). */
export default async function PlatformAdminsPage() {
  const staff = await listStaff();
  return (
    <>
      <PageHeader
        title="Platform admins"
        subtitle="System Admins operate devices and firmware; Superadmins manage institutions and platform roles."
        actions={
          <FormDialog
            trigger="Add admin"
            triggerIcon="plus"
            title="Add a platform admin"
            intro="A person who can already sign in gets the role at once; others receive an invitation."
            submitLabel="Add"
            action={appointStaff}
            fields={[
              { name: 'fullName', label: 'Full name' },
              { name: 'email', label: 'E-mail', type: 'email' },
              {
                name: 'role',
                label: 'Role',
                type: 'select',
                defaultValue: 'SYSTEM_ADMIN',
                options: [
                  { value: 'SYSTEM_ADMIN', label: 'System Admin' },
                  { value: 'SUPERADMIN', label: 'Superadmin' },
                ],
              },
            ]}
          />
        }
      />
      <Table head={['Name', 'E-mail', 'Roles', 'Status', '']}>
        {staff.map((s) => (
          <tr key={`${s.userId ?? s.email}-${s.roles.join()}`}>
            <td>{s.fullName ?? <Muted>invited</Muted>}</td>
            <td>
              <Muted>{s.email}</Muted>
            </td>
            <td>
              {s.roles.map((r) => (
                <Badge key={r} tone={r === 'SUPERADMIN' ? 'indigo' : 'gray'}>
                  {ROLE[r]}
                </Badge>
              ))}
            </td>
            <td>
              <Status tone={s.status === 'ACTIVE' ? 'green' : 'gray'}>
                {s.status === 'ACTIVE' ? 'Active' : 'Invited'}
              </Status>
            </td>
            <td>
              {s.userId &&
                s.roles.map((r) => (
                  <ActionButton
                    key={r}
                    action={revokeStaff.bind(null, s.userId!, r)}
                    label={`Remove ${ROLE[r]}`}
                    variant="destructive"
                    confirm={{
                      title: `Remove the ${ROLE[r]} role?`,
                      intro: `${s.fullName} loses this role at the next sign-in or token refresh.`,
                      confirmLabel: 'Remove role',
                    }}
                  />
                ))}
            </td>
          </tr>
        ))}
      </Table>
    </>
  );
}
