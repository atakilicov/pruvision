import type { Metadata } from 'next';
import Link from 'next/link';
import { FormDialog } from '@/components/ui/form-dialog';
import { EmptyState, Muted, PageHeader, Status, Table } from '@/components/ui/primitives';
import { createInstitution } from '@/features/platform/actions';
import { listInstitutions } from '@/features/platform/queries';
import { formatNumber } from '@/lib/format';

export const metadata: Metadata = { title: 'Institutions' };

/** P02 / UC-19 */
export default async function InstitutionsPage() {
  const institutions = await listInstitutions();
  return (
    <>
      <PageHeader
        title="Institutions"
        subtitle="Suspending an institution blocks access but keeps its data until its retention period ends."
        actions={
          <FormDialog
            trigger="New institution"
            triggerIcon="plus"
            title="New institution"
            intro="Creates an isolated tenant and invites its first Institution Admin by e-mail."
            submitLabel="Create institution"
            action={createInstitution}
            fields={[
              { name: 'name', label: 'Name', placeholder: 'Işık University' },
              {
                name: 'slug',
                label: 'Short name',
                hint: 'Optional; made from the name, e.g. isik-university.',
              },
              { name: 'fullName', label: 'First admin’s name' },
              { name: 'email', label: 'First admin’s e-mail', type: 'email' },
            ]}
          />
        }
      />
      {institutions.length === 0 ? (
        <EmptyState title="No institutions yet" />
      ) : (
        <Table head={['Institution', 'Status', 'Members', 'Devices', 'Institution Admin']}>
          {institutions.map((i) => (
            <tr key={i.id}>
              <td>
                <Link href={`/platform/institutions/${i.id}`}>{i.name}</Link>
              </td>
              <td>
                <Status tone={i.status === 'ACTIVE' ? 'green' : 'gray'}>
                  {i.status === 'ACTIVE' ? 'Active' : 'Suspended'}
                </Status>
              </td>
              <td>{formatNumber(i.members)}</td>
              <td>{formatNumber(i.devices)}</td>
              <td>{i.admins.length ? i.admins.join(', ') : <Muted>—</Muted>}</td>
            </tr>
          ))}
        </Table>
      )}
    </>
  );
}
