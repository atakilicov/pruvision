import type { Metadata } from 'next';
import { FormDialog } from '@/components/ui/form-dialog';
import { Badge, BackLink, Card, Kpi, Kpis, Muted, PageHeader, Table } from '@/components/ui/primitives';
import { requestExport } from '@/features/reports/actions';
import { courseReport } from '@/features/reports/queries';
import { percent } from '@/features/reports/tabs';
import { formatNumber } from '@/lib/format';

export const metadata: Metadata = { title: 'Course report' };

/** UC-10 for the admin: per-student ratios and per-session counts of one course. */
export default async function CourseReportPage({ params }: PageProps<'/reports/courses/[id]'>) {
  const { id } = await params;
  const report = await courseReport(id);
  const below = report.students.filter((s) => s.belowThreshold).length;
  return (
    <>
      <BackLink href="/reports">Reports</BackLink>
      <PageHeader
        title={`${report.course.code} · ${report.course.title}`}
        subtitle={`Threshold ${Math.round(report.minAttendanceRatio * 100)}%`}
        actions={
          <FormDialog
            trigger="Export"
            triggerIcon="export"
            triggerVariant="secondary"
            title="Export the course report"
            intro="The file is prepared in the background and kept for 7 days."
            submitLabel="Prepare file"
            action={requestExport.bind(null, 'COURSE', { courseId: id })}
            fields={[
              {
                name: 'format',
                label: 'Format',
                type: 'select',
                defaultValue: 'PDF',
                options: [
                  { value: 'PDF', label: 'PDF' },
                  { value: 'CSV', label: 'CSV' },
                ],
              },
            ]}
          />
        }
      />
      <Kpis>
        <Kpi label="Attendance" value={percent(report.totals.ratio)} note="of decided records" />
        <Kpi label="Sessions held" value={formatNumber(report.sessions.length)} />
        <Kpi
          label="Below threshold"
          value={formatNumber(below)}
          note={`of ${report.students.length} students`}
        />
        <Kpi label="Undecided" value={formatNumber(report.totals.open)} note="waiting for review" />
      </Kpis>
      <Card title="Students">
        <Table head={['Name', 'Number', 'Attended', 'Absent', 'Undecided', 'Attendance']}>
          {report.students.map((s) => (
            <tr key={s.userId}>
              <td>
                {s.fullName} {s.belowThreshold && <Badge tone="orange">Below threshold</Badge>}
              </td>
              <td>{s.memberNumber ?? <Muted>—</Muted>}</td>
              <td>{s.tally.attended}</td>
              <td>{s.tally.absent}</td>
              <td>{s.tally.open}</td>
              <td>{percent(s.tally.ratio)}</td>
            </tr>
          ))}
        </Table>
      </Card>
      <div style={{ height: 14 }} />
      <Card title="Sessions">
        <Table head={['Date', 'Verified', 'Manually approved', 'In review', 'Rejected']}>
          {report.sessions.map((s) => (
            <tr key={s.id}>
              <td>
                {new Date(s.startsAt).toLocaleString('en-GB', {
                  dateStyle: 'medium',
                  timeStyle: 'short',
                  timeZone: 'Europe/Istanbul',
                })}
              </td>
              <td>{s.counts.VERIFIED}</td>
              <td>{s.counts.MANUALLY_APPROVED}</td>
              <td>{(s.counts.REVIEW_REQUIRED ?? 0) + (s.counts.PENDING ?? 0)}</td>
              <td>{s.counts.REJECTED}</td>
            </tr>
          ))}
        </Table>
      </Card>
    </>
  );
}
