import type { Metadata } from 'next';
import Link from 'next/link';
import { EmptyState, Muted, PageHeader, Table } from '@/components/ui/primitives';
import { platformAudit } from '@/features/platform/queries';

export const metadata: Metadata = { title: 'Platform audit log' };

function readable(action: string): string {
  const words = action.toLowerCase().split('_').join(' ');
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/** UC-19 step 5 */
export default async function PlatformAuditPage({ searchParams }: PageProps<'/platform/audit'>) {
  const { cursor } = await searchParams;
  const page = await platformAudit(typeof cursor === 'string' ? cursor : undefined);
  return (
    <>
      <PageHeader
        title="Audit log"
        subtitle="Institutions, platform roles, settings and firmware. Entries cannot be edited."
      />
      {page.items.length === 0 ? (
        <EmptyState title="No entries" />
      ) : (
        <Table head={['When', 'Action', 'Item']}>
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
              <td>{readable(e.action)}</td>
              <td>
                <Muted>
                  {e.entityType}
                  {typeof e.data?.name === 'string' && ` · ${e.data.name}`}
                  {typeof e.data?.version === 'string' && ` · ${e.data.version}`}
                </Muted>
              </td>
            </tr>
          ))}
        </Table>
      )}
      {page.nextCursor && (
        <p style={{ marginTop: 14 }}>
          <Link href={`/platform/audit?cursor=${page.nextCursor}`}>Older entries</Link>
        </p>
      )}
    </>
  );
}
