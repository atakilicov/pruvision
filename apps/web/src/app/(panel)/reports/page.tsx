import type { Metadata } from 'next';
import { LinkSelect } from '@/components/ui/link-select';
import Link from 'next/link';
import { FormDialog } from '@/components/ui/form-dialog';
import {
  Bar,
  Card,
  EmptyState,
  Grid,
  Kpi,
  Kpis,
  Muted,
  PageHeader,
  Table,
  Toolbar,
} from '@/components/ui/primitives';
import { defaultTerm, listTerms } from '@/features/courses/queries';
import { requestExport } from '@/features/reports/actions';
import { institutionReport } from '@/features/reports/queries';
import { percent, ReportsTabs } from '@/features/reports/tabs';
import { formatNumber } from '@/lib/format';

export const metadata: Metadata = { title: 'Reports & retention' };

const FORMATS = [
  { value: 'PDF', label: 'PDF, to read or print' },
  { value: 'CSV', label: 'CSV, for a spreadsheet' },
];

/** W10 / UC-17: institution-wide attendance. */
export default async function ReportsPage({ searchParams }: PageProps<'/reports'>) {
  const params = await searchParams;
  const terms = await listTerms();
  const termId = typeof params.term === 'string' ? params.term : defaultTerm(terms)?.id;
  const report = await institutionReport(termId);
  const term = terms.find((t) => t.id === termId);

  // Attendance by department: decided records only, as in the report itself.
  const departments = new Map<string, { attended: number; absent: number }>();
  for (const line of report.courses) {
    const key = line.course.department ?? 'No department';
    const d = departments.get(key) ?? { attended: 0, absent: 0 };
    d.attended += line.tally.attended;
    d.absent += line.tally.absent;
    departments.set(key, d);
  }
  const byDepartment = [...departments.entries()]
    .map(([name, d]) => ({
      name,
      ratio: d.attended + d.absent === 0 ? null : d.attended / (d.attended + d.absent),
    }))
    .sort((a, b) => a.name.localeCompare(b.name, 'tr'));

  return (
    <>
      <PageHeader
        title="Reports & retention"
        subtitle={term?.name ?? 'All terms'}
        actions={
          <FormDialog
            trigger="Export"
            triggerIcon="export"
            triggerVariant="secondary"
            title="Export the institution report"
            intro="The file is prepared in the background and kept for 7 days. You find it under Exports."
            submitLabel="Prepare file"
            action={requestExport.bind(null, 'INSTITUTION', termId ? { termId } : {})}
            fields={[
              { name: 'format', label: 'Format', type: 'select', options: FORMATS, defaultValue: 'PDF' },
            ]}
          />
        }
      />
      <Toolbar>
        <ReportsTabs current="attendance" />
        {terms.length > 1 && (
          <LinkSelect
            label="Term"
            value={`/reports?term=${termId ?? ''}`}
            options={terms.map((t) => ({ label: t.name, href: `/reports?term=${t.id}` }))}
          />
        )}
      </Toolbar>
      <Kpis>
        <Kpi label="Attendance" value={percent(report.totals.tally.ratio)} note="of decided records" />
        <Kpi
          label="Sessions held"
          value={formatNumber(report.totals.sessionsHeld)}
          note={`${report.courses.length} courses`}
        />
        <Kpi
          label="Below threshold"
          value={formatNumber(report.totals.studentsBelowThreshold)}
          note={`students under ${Math.round(report.minAttendanceRatio * 100)}% in a course`}
        />
        <Kpi
          label="Undecided"
          value={formatNumber(report.totals.tally.open)}
          note="records not counted yet"
        />
      </Kpis>
      {report.courses.length === 0 ? (
        <EmptyState title="No courses in this term yet" />
      ) : (
        <>
          <Grid>
            <Card title="Attendance by department" wide>
              {byDepartment.map((d) => (
                <Bar
                  key={d.name}
                  label={d.name}
                  value={d.ratio ?? 0}
                  text={percent(d.ratio)}
                  tone={d.ratio !== null && d.ratio < report.minAttendanceRatio ? 'orange' : undefined}
                />
              ))}
            </Card>
          </Grid>
          <Table head={['Course', 'Department', 'Sessions', 'Attendance', 'Below threshold', 'Undecided']}>
            {report.courses.map((line) => (
              <tr key={line.course.id}>
                <td>
                  <Link href={`/reports/courses/${line.course.id}`}>{line.course.code}</Link>{' '}
                  <Muted>{line.course.title}</Muted>
                </td>
                <td>{line.course.department ?? <Muted>—</Muted>}</td>
                <td>{line.sessionsHeld}</td>
                <td>{percent(line.tally.ratio)}</td>
                <td>
                  {line.studentsBelowThreshold ? (
                    `${line.studentsBelowThreshold} of ${line.students}`
                  ) : (
                    <Muted>none</Muted>
                  )}
                </td>
                <td>{line.tally.open || <Muted>0</Muted>}</td>
              </tr>
            ))}
          </Table>
          <p style={{ marginTop: 12, fontSize: 12.5 }}>
            <Muted>
              Attendance counts decided records only: verified and manually approved, against rejected ones.
              Missing evidence alone is never counted as absence.
            </Muted>
          </p>
        </>
      )}
    </>
  );
}
