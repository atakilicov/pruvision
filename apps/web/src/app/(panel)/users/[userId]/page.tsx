import type { Metadata } from 'next';
import { ActionButton } from '@/components/ui/action-button';
import {
  Actions,
  BackLink,
  Badge,
  Card,
  Grid,
  Muted,
  PageHeader,
  Rows,
  Status,
} from '@/components/ui/primitives';
import { activate, deactivate, resetPhone, sendInvitation, setRoles } from '@/features/users/member-actions';
import { getUser } from '@/features/users/queries';
import { RolesForm } from '@/features/users/roles-form';
import { formatSince } from '@/lib/format';

export const metadata: Metadata = { title: 'User' };

const STATUS = {
  ACTIVE: { label: 'Active', tone: 'green' },
  INVITED: { label: 'Invited', tone: 'gray' },
  INACTIVE: { label: 'Inactive', tone: 'orange' },
} as const;

/** W03 detail / UC-11: roles, membership status and the student's phone (NFR-S2). */
export default async function UserPage({ params }: PageProps<'/users/[userId]'>) {
  const { userId } = await params;
  const user = await getUser(userId);
  const now = new Date();
  return (
    <>
      <BackLink href="/users">Users & roles</BackLink>
      <PageHeader
        title={user.fullName}
        subtitle={user.email}
        actions={
          <Actions>
            {user.status === 'INACTIVE' ? (
              <ActionButton action={activate.bind(null, userId)} label="Activate" />
            ) : (
              <ActionButton
                action={deactivate.bind(null, userId)}
                label="Deactivate"
                variant="destructive"
                confirm={{
                  title: `Deactivate ${user.fullName}?`,
                  intro:
                    'They can no longer sign in to this institution. Their attendance records are kept, and you can activate them again.',
                  confirmLabel: 'Deactivate',
                }}
              />
            )}
          </Actions>
        }
      />
      <Grid>
        <Card title="Membership">
          <Rows
            items={[
              [
                'Status',
                <Status key="s" tone={STATUS[user.status].tone}>
                  {STATUS[user.status].label}
                </Status>,
              ],
              ['Member number', user.memberNumber ?? <Muted key="m">—</Muted>],
              ['Member since', formatSince(user.createdAt, now)],
            ]}
          />
        </Card>
        <Card title="Roles">
          <RolesForm roles={user.roles} action={setRoles.bind(null, userId)} />
        </Card>
        {user.roles.includes('STUDENT') && (
          <Card title="Phone">
            {user.phone ? (
              <>
                <Rows
                  items={[
                    [
                      'Bound phone',
                      `${user.phone.platform === 'IOS' ? 'iPhone' : 'Android'}${user.phone.model ? ` · ${user.phone.model}` : ''}`,
                    ],
                    ['Bound', formatSince(user.phone.boundAt, now)],
                  ]}
                />
                <p style={{ marginTop: 10 }}>
                  <ActionButton
                    action={resetPhone.bind(null, userId)}
                    label="Reset phone binding"
                    confirm={{
                      title: 'Reset the phone binding?',
                      intro:
                        'Evidence is accepted only from the bound phone. After the reset, the next phone the student signs in with is bound instead. Use it when a phone is lost or replaced.',
                      confirmLabel: 'Reset binding',
                    }}
                  />
                </p>
              </>
            ) : (
              <Muted>No phone is bound yet. The first phone the student signs in with is bound.</Muted>
            )}
          </Card>
        )}
      </Grid>
      {user.status === 'INVITED' && (
        <p style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 12 }}>
          <Badge tone="gray">Waiting for the invitation to be accepted</Badge>
          <ActionButton
            action={sendInvitation.bind(null, userId)}
            label="Send invitation"
            pendingLabel="Sending…"
            title="E-mails a new link to set a password"
          />
        </p>
      )}
    </>
  );
}
