import type { Metadata } from 'next';
import { AutoRefresh } from '@/components/ui/auto-refresh';
import { EmptyState, Muted, PageHeader, Status, Table, Toolbar } from '@/components/ui/primitives';
import { listExports } from '@/features/reports/queries';
import { ReportsTabs } from '@/features/reports/tabs';
import { formatSince } from '@/lib/format';

export const metadata: Metadata = { title: 'Exports' };

const STATUS = {
  PENDING: { label: 'Waiting', tone: 'gray' },
  RUNNING: { label: 'Preparing', tone: 'blue' },
  READY: { label: 'Ready', tone: 'green' },
  FAILED: { label: 'Failed', tone: 'red' },
  EXPIRED: { label: 'Expired', tone: 'gray' },
} as const;

/** UC-10 step 4, UC-17: the admin's exports. */
export default async function ExportsPage() {
  const exports = await listExports();
  const now = new Date();
  const busy = exports.some((e) => e.status === 'PENDING' || e.status === 'RUNNING');
  return (
    <>
      {/* While a file is being prepared, reload every few seconds. */}
      {busy && <AutoRefresh seconds={4} />}
      <PageHeader
        title="Reports & retention"
        subtitle="Files you exported in the last days. Each is kept for 7 days."
      />
      <Toolbar>
        <ReportsTabs current="exports" />
      </Toolbar>
      {exports.length === 0 ? (
        <EmptyState title="No exports yet">Use Export on a report to prepare a PDF or CSV file.</EmptyState>
      ) : (
        <Table head={['Report', 'Format', 'Requested', 'Status', '']}>
          {exports.map((e) => (
            <tr key={e.id}>
              <td>{e.scope === 'COURSE' ? 'Course report' : 'Institution report'}</td>
              <td>{e.format}</td>
              <td>
                <Muted>{formatSince(e.createdAt, now)}</Muted>
              </td>
              <td>
                <Status tone={STATUS[e.status].tone}>{STATUS[e.status].label}</Status>
              </td>
              <td>{e.status === 'READY' && <a href={`/files/exports/${e.id}`}>Download</a>}</td>
            </tr>
          ))}
        </Table>
      )}
    </>
  );
}
