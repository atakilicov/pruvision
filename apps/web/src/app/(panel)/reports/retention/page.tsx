import type { Metadata } from 'next';
import { InlineForm } from '@/components/ui/form-dialog';
import { Card, Grid, Muted, PageHeader, Rows, Table, Toolbar } from '@/components/ui/primitives';
import { saveRetention } from '@/features/reports/actions';
import { retention } from '@/features/reports/queries';
import { ReportsTabs } from '@/features/reports/tabs';

export const metadata: Metadata = { title: 'Retention' };

/** W10 / UC-17 steps 3–4, NFR-L1 (KVKK). */
export default async function RetentionPage() {
  const { settings, runs } = await retention();
  const last = runs[0];
  return (
    <>
      <PageHeader
        title="Reports & retention"
        subtitle="Personal attendance data is removed after these periods. Records under an open review are kept until it is closed."
      />
      <Toolbar>
        <ReportsTabs current="retention" />
      </Toolbar>
      <Grid>
        <Card title="Retention periods">
          <InlineForm
            action={saveRetention}
            submitLabel="Save"
            fields={[
              {
                name: 'evidenceRetentionDays',
                label: 'Raw evidence (days)',
                type: 'number',
                defaultValue: settings.evidenceRetentionDays,
                hint: 'BLE and QR observations are deleted afterwards.',
              },
              {
                name: 'recordRetentionDays',
                label: 'Attendance records (days)',
                type: 'number',
                defaultValue: settings.recordRetentionDays,
                hint: 'Records are anonymised afterwards: counts stay for statistics, names go.',
              },
            ]}
          />
        </Card>
        <Card title="Daily run">
          <Rows
            items={[
              [
                'Last run',
                last
                  ? new Date(last.startedAt).toLocaleString('en-GB', {
                      dateStyle: 'medium',
                      timeStyle: 'short',
                    })
                  : 'not yet',
              ],
              ['Evidence deleted', last ? String(last.evidenceDeleted) : '—'],
              ['Records anonymised', last ? String(last.recordsAnonymised) : '—'],
              ['Postponed (open review)', last ? String(last.postponed) : '—'],
            ]}
          />
        </Card>
      </Grid>
      {runs.length > 1 && (
        <Card title="Earlier runs">
          <Table head={['Started', 'Evidence deleted', 'Records anonymised', 'Postponed', 'Result']}>
            {runs.slice(1).map((run) => (
              <tr key={run.id}>
                <td>
                  {new Date(run.startedAt).toLocaleString('en-GB', {
                    dateStyle: 'medium',
                    timeStyle: 'short',
                  })}
                </td>
                <td>{run.evidenceDeleted}</td>
                <td>{run.recordsAnonymised}</td>
                <td>{run.postponed}</td>
                <td>{run.error ? <Muted>failed: {run.error}</Muted> : 'done'}</td>
              </tr>
            ))}
          </Table>
        </Card>
      )}
    </>
  );
}
