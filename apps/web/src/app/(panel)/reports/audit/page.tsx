import type { Metadata } from 'next';
import Link from 'next/link';
import { EmptyState, Muted, PageHeader, Table, Toolbar } from '@/components/ui/primitives';
import { auditLog } from '@/features/reports/queries';
import { ReportsTabs } from '@/features/reports/tabs';

export const metadata: Metadata = { title: 'Audit log' };

const ACTORS = { USER: 'Person', SYSTEM: 'System', DEVICE: 'Device', INTEGRATION: 'Integration' } as const;

/** "ROLES_CHANGED" → "Roles changed" */
function readable(action: string): string {
  const words = action.toLowerCase().split('_').join(' ');
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/** NFR-S5: who changed what, newest first. */
export default async function AuditPage({ searchParams }: PageProps<'/reports/audit'>) {
  const params = await searchParams;
  const action = typeof params.action === 'string' ? params.action : undefined;
  const cursor = typeof params.cursor === 'string' ? params.cursor : undefined;
  const page = await auditLog({ action, cursor });
  const base = action ? `/reports/audit?action=${action}` : '/reports/audit';
  return (
    <>
      <PageHeader
        title="Reports & retention"
        subtitle="Every change to roles, records, devices, policies and imports. Entries cannot be edited."
      />
      <Toolbar>
        <ReportsTabs current="audit" />
        {action && <Link href="/reports/audit">Show all actions</Link>}
      </Toolbar>
      {page.items.length === 0 ? (
        <EmptyState title="No entries" />
      ) : (
        <Table head={['When', 'Action', 'By', 'Item']}>
          {page.items.map((e) => (
            <tr key={e.id}>
              <td>
                <Muted>
                  {new Date(e.occurredAt).toLocaleString('en-GB', {
                    dateStyle: 'medium',
                    timeStyle: 'short',
                  })}
                </Muted>
              </td>
              <td>
                <Link href={`/reports/audit?action=${e.action}`}>{readable(e.action)}</Link>
              </td>
              <td>{ACTORS[e.actorType]}</td>
              <td>
                <Muted>{e.entityType}</Muted>
              </td>
            </tr>
          ))}
        </Table>
      )}
      {page.nextCursor && (
        <p style={{ marginTop: 14 }}>
          <Link href={`${base}${action ? '&' : '?'}cursor=${page.nextCursor}`}>Older entries</Link>
        </p>
      )}
    </>
  );
}
