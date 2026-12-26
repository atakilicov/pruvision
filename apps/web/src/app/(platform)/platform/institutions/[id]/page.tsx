import type { Metadata } from 'next';
import { ActionButton } from '@/components/ui/action-button';
import { FormDialog, InlineForm } from '@/components/ui/form-dialog';
import { BackLink, Card, Grid, Muted, PageHeader, Rows, Status } from '@/components/ui/primitives';
import {
  appointInstitutionAdmin,
  renameInstitution,
  setInstitutionStatus,
} from '@/features/platform/actions';
import { getInstitution } from '@/features/platform/queries';
import { formatNumber, TIME_ZONE } from '@/lib/format';

export const metadata: Metadata = { title: 'Institution' };

/** P02 detail / UC-19 steps 2–3, 2a. */
export default async function InstitutionPage({ params }: PageProps<'/platform/institutions/[id]'>) {
  const { id } = await params;
  const institution = await getInstitution(id);
  const active = institution.status === 'ACTIVE';
  return (
    <>
      <BackLink href="/platform/institutions">Institutions</BackLink>
      <PageHeader
        title={institution.name}
        subtitle={institution.slug}
        actions={
          active ? (
            <ActionButton
              action={setInstitutionStatus.bind(null, id, 'SUSPENDED')}
              label="Suspend"
              variant="destructive"
              confirm={{
                title: `Suspend ${institution.name}?`,
                intro:
                  'Its members can no longer sign in, and signed-in sessions end within 15 minutes. Its data is kept until the retention period ends.',
                confirmLabel: 'Suspend',
              }}
            />
          ) : (
            <ActionButton
              action={setInstitutionStatus.bind(null, id, 'ACTIVE')}
              label="Reactivate"
              variant="primary"
            />
          )
        }
      />
      <Grid>
        <Card title="Institution">
          <Rows
            items={[
              [
                'Status',
                <Status key="s" tone={active ? 'green' : 'gray'}>
                  {active ? 'Active' : 'Suspended'}
                </Status>,
              ],
              ['Members', formatNumber(institution.members)],
              ['Physical Masters', formatNumber(institution.devices)],
              [
                'Created',
                new Date(institution.createdAt).toLocaleDateString('en-GB', {
                  dateStyle: 'medium',
                  timeZone: TIME_ZONE,
                }),
              ],
            ]}
          />
          <div style={{ marginTop: 12 }}>
            <InlineForm
              action={renameInstitution.bind(null, id)}
              submitLabel="Rename"
              variant="secondary"
              fields={[{ name: 'name', label: 'Name', defaultValue: institution.name }]}
            />
          </div>
        </Card>
        <Card title="Institution Admins">
          {institution.admins.length === 0 ? (
            <p style={{ marginBottom: 12 }}>
              <Muted>No active admin yet. An invited admin appears here after accepting.</Muted>
            </p>
          ) : (
            <Rows items={institution.admins.map((name) => [name, 'Active'] as [string, string])} />
          )}
          <div style={{ marginTop: 12 }}>
            <FormDialog
              trigger="Invite an admin"
              triggerIcon="plus"
              triggerVariant="secondary"
              title="Invite an Institution Admin"
              intro="An existing account gets the admin role in this institution; a new person receives an invitation."
              submitLabel="Send invitation"
              action={appointInstitutionAdmin.bind(null, id)}
              fields={[
                { name: 'fullName', label: 'Full name' },
                { name: 'email', label: 'E-mail', type: 'email' },
              ]}
            />
          </div>
        </Card>
      </Grid>
    </>
  );
}
