import type { Metadata } from 'next';
import Link from 'next/link';
import { ActionButton } from '@/components/ui/action-button';
import { AutoRefresh } from '@/components/ui/auto-refresh';
import { FormDialog, InlineForm } from '@/components/ui/form-dialog';
import {
  BackLink,
  Badge,
  Card,
  EmptyState,
  Grid,
  Kpi,
  Kpis,
  Muted,
  Note,
  PageHeader,
  Rows,
  Status,
  Table,
  linkClass,
  monoClass,
} from '@/components/ui/primitives';
import { listTerms } from '@/features/courses/queries';
import {
  confirmRun,
  mergeSections,
  retryPush,
  saveTermLinks,
  startSync,
  testConnection,
} from '@/features/sis/actions';
import { ConnectionForm } from '@/features/sis/connection-form';
import { issueLabel, PUSH_STATUS, RUN_STATUS, sisError } from '@/features/sis/labels';
import { getConnection, listOpenPushes, listSections, listSisTerms } from '@/features/sis/queries';
import { formatDateTime, formatSince } from '@/lib/format';

export const metadata: Metadata = { title: 'Student information system' };

/** UC-13 (extended): the EduMetrics connection, its terms, runs, sections and attendance pushes. */
export default async function SisPage() {
  const connection = await getConnection();
  const configured = connection.configured;
  const [sisTerms, terms, sections, pushes] = configured
    ? await Promise.all([listSisTerms(), listTerms(), listSections(), listOpenPushes()])
    : [null, [], [], []];
  const now = new Date();
  const run = connection.lastRun;
  const termKeys = sisTerms?.items.map((t) => `${t.year}|${t.semester}`) ?? [];
  const linked = sisTerms?.items.some((t) => t.termId) ?? false;

  return (
    <>
      <BackLink href="/imports">Data import</BackLink>
      <PageHeader
        title="Student information system"
        subtitle="Courses, instructors and students come from EduMetrics; attendance goes back after each lecture."
      />
      {run?.status === 'RUNNING' && <AutoRefresh seconds={3} />}
      {connection.lastError && <Note>{sisError(connection.lastError)}</Note>}
      {configured && !connection.enabled && (
        <Note tone="blue">
          The connection is saved but switched off: nothing is synchronised by itself and no attendance is
          sent. Tick “Synchronise every day and send attendance” when the first synchronisation looks right.
        </Note>
      )}

      <Grid>
        <Card title="Connection">
          <ConnectionForm
            fields={[
              {
                name: 'baseUrl',
                label: 'Address of EduMetrics',
                placeholder: 'https://edumetrics.example.edu.tr',
                defaultValue: connection.baseUrl ?? '',
              },
              {
                name: 'apiKey',
                label: 'API key',
                type: 'password',
                placeholder: connection.apiKeyPrefix ? `${connection.apiKeyPrefix}… (stored)` : 'emk_…',
                hint: configured
                  ? 'Leave empty to keep the stored key. It is never shown again.'
                  : 'Created on the EduMetrics server; it is printed once.',
              },
              {
                name: 'studentEmailTemplate',
                label: 'Student e-mail',
                placeholder: '{studentNo}@ogr.example.edu.tr',
                defaultValue: connection.studentEmailTemplate ?? '',
                hint: 'EduMetrics has student numbers only. {studentNo} is replaced by the number.',
              },
              {
                name: 'syncHourLocal',
                label: 'Daily synchronisation at (hour, 0–23)',
                type: 'number',
                defaultValue: connection.syncHourLocal,
              },
              {
                name: 'options',
                label: 'Options',
                type: 'checkboxes',
                options: [
                  { value: 'enabled', label: 'Synchronise every day and send attendance' },
                  {
                    value: 'inviteNewMembers',
                    label: 'E-mail an invitation to people a synchronisation adds',
                  },
                ],
                defaultValue: [
                  ...(connection.enabled ? ['enabled'] : []),
                  ...(connection.inviteNewMembers ? ['inviteNewMembers'] : []),
                ],
              },
            ]}
          />
          {configured && (
            <p style={{ marginTop: 12 }}>
              <ActionButton action={testConnection} label="Test connection" pendingLabel="Testing…" />
            </p>
          )}
        </Card>

        {configured && sisTerms && (
          <Card title="Terms">
            {sisTerms.error && <Note>{sisError(sisTerms.error)}</Note>}
            {sisTerms.items.length === 0 ? (
              <EmptyState title="No terms yet">
                {sisTerms.error
                  ? 'The terms appear once the SIS can be reached.'
                  : 'EduMetrics has no sections.'}
              </EmptyState>
            ) : terms.length === 0 ? (
              <EmptyState title="Create a term first">
                A term needs dates, which EduMetrics does not have. Create it under{' '}
                <Link href="/courses/terms" className={linkClass}>
                  Terms
                </Link>
                , then link it here.
              </EmptyState>
            ) : (
              <InlineForm
                action={saveTermLinks.bind(null, termKeys)}
                submitLabel="Save links"
                variant="secondary"
                fields={sisTerms.items.map((t) => ({
                  name: `term:${t.year}|${t.semester}`,
                  label: `${t.semester} ${t.year}${t.sectionCount === null ? '' : ` · ${t.sectionCount} sections`}${
                    sisTerms.active?.year === t.year && sisTerms.active.semester === t.semester
                      ? ' · current'
                      : ''
                  }`,
                  type: 'select' as const,
                  options: [
                    { value: 'none', label: 'Not synchronised' },
                    ...terms.map((term) => ({ value: term.id, label: term.name })),
                  ],
                  defaultValue: t.termId ?? 'none',
                }))}
              />
            )}
          </Card>
        )}
      </Grid>

      {configured && (
        <Card title="Synchronisation">
          {!linked && <Note tone="blue">Link a term above; only linked terms are synchronised.</Note>}
          {run ? (
            <>
              <Rows
                items={[
                  [
                    'Last run',
                    <span key="s">
                      <Status tone={RUN_STATUS[run.status].tone}>{RUN_STATUS[run.status].label}</Status>{' '}
                      <Muted>
                        {formatSince(run.startedAt, now)} ·{' '}
                        {run.trigger === 'SCHEDULED' ? 'daily run' : 'started by hand'}
                      </Muted>
                    </span>,
                  ],
                  ...(run.status === 'FAILED' ? [['Reason', sisError(run.error)] as [string, string]] : []),
                ]}
              />
              {run.status === 'NEEDS_CONFIRMATION' && run.counts && (
                <>
                  <Note>
                    This run would withdraw {run.counts.wouldWithdraw} of {run.counts.linkedEnrolments}{' '}
                    students, so nothing was changed. If EduMetrics is right, apply it; if a term or section
                    list looks wrong there, fix it first and synchronise again.
                  </Note>
                  <p style={{ marginBottom: 12 }}>
                    <ActionButton
                      action={confirmRun.bind(null, run.id)}
                      label="Apply anyway"
                      variant="destructive"
                      confirm={{
                        title: `Withdraw ${run.counts.wouldWithdraw} students?`,
                        intro:
                          'They are withdrawn from their courses here. Attendance already taken is kept, and they are enrolled again when EduMetrics lists them again.',
                        confirmLabel: 'Withdraw and apply',
                      }}
                    />
                  </p>
                </>
              )}
              {run.status === 'COMPLETED' && run.counts && (
                <Kpis>
                  <Kpi label="Sections read" value={run.counts.sections} />
                  <Kpi
                    label="Courses"
                    value={run.counts.coursesCreated + run.counts.coursesLinked}
                    note={`new or taken over · ${run.counts.coursesUpdated} updated`}
                  />
                  <Kpi label="People added" value={run.counts.membersCreated} />
                  <Kpi
                    label="Enrolled"
                    value={run.counts.enrolled}
                    note={`${run.counts.withdrawn} withdrawn`}
                  />
                </Kpis>
              )}
              {run.issues.length > 0 && (
                <Table head={['Needs attention', 'About']}>
                  {run.issues.map((issue, i) => (
                    <tr key={i}>
                      <td>{issueLabel(issue.code)}</td>
                      <td>
                        <span className={monoClass}>{issue.subject}</span>
                      </td>
                    </tr>
                  ))}
                </Table>
              )}
            </>
          ) : (
            <Muted>No synchronisation has run yet.</Muted>
          )}
          <p style={{ marginTop: 12 }}>
            <ActionButton
              action={startSync}
              label="Synchronise now"
              pendingLabel="Starting…"
              variant="primary"
              icon="upload"
            />
          </p>
        </Card>
      )}

      {configured && sections.length > 0 && (
        <Card title="Sections">
          <Table head={['EduMetrics section', 'Taught as', 'Students']}>
            {sections.map((s) => (
              <tr key={s.sectionKey}>
                <td>
                  <span className={monoClass}>{s.sectionKey.replaceAll('|', ' · ')}</span>
                </td>
                <td>
                  <Link href={`/courses/${s.courseId}`} className={linkClass}>
                    {s.courseCode ?? 'Course'}
                  </Link>{' '}
                  <Muted>{s.courseTitle}</Muted> {s.courseArchived && <Badge tone="orange">Archived</Badge>}
                  {!s.createdBySync && <Badge tone="gray">Made by hand</Badge>}
                </td>
                <td>{s.students}</td>
              </tr>
            ))}
          </Table>
          {sections.length > 1 && (
            <p style={{ marginTop: 12 }}>
              <FormDialog
                trigger="Merge sections"
                triggerVariant="secondary"
                title="Merge sections"
                intro="Sections taught together in one room become one course, so one session serves all of them. Each student's result still goes back to their own section. Possible before the first session only."
                submitLabel="Merge"
                action={mergeSections}
                fields={[
                  {
                    name: 'sectionKeys',
                    label: 'Sections taught together',
                    type: 'checkboxes',
                    options: sections.map((s) => ({
                      value: s.sectionKey,
                      label: `${s.sectionKey.replaceAll('|', ' · ')} (${s.courseCode ?? '—'})`,
                    })),
                  },
                ]}
              />
            </p>
          )}
        </Card>
      )}

      {configured && (
        <Card title="Attendance sent to EduMetrics">
          <Kpis>
            <Kpi label="Sessions sent" value={connection.pushes.delivered} />
            <Kpi label="Waiting" value={connection.pushes.pending} />
            <Kpi label="Failed" value={connection.pushes.failed} />
          </Kpis>
          {pushes.length > 0 && (
            <Table head={['Session', 'Status', 'Last try', '']}>
              {pushes.map((p) => (
                <tr key={p.sessionId}>
                  <td>
                    {p.courseCode ?? 'Session'}
                    <br />
                    <Muted>{p.sessionStartsAt ? formatDateTime(p.sessionStartsAt) : ''}</Muted>
                  </td>
                  <td>
                    <Status tone={PUSH_STATUS[p.status].tone}>{PUSH_STATUS[p.status].label}</Status>
                    {p.lastError && (
                      <>
                        <br />
                        <Muted>{sisError(p.lastError)}</Muted>
                      </>
                    )}
                  </td>
                  <td>
                    <Muted>{p.lastAttemptAt ? formatSince(p.lastAttemptAt, now) : '—'}</Muted>
                  </td>
                  <td>
                    {p.status === 'FAILED' && (
                      <ActionButton action={retryPush.bind(null, p.sessionId)} label="Send again" />
                    )}
                  </td>
                </tr>
              ))}
            </Table>
          )}
          <p style={{ marginTop: 10 }}>
            <Muted>
              A session is sent when it has ended and been evaluated, and again after every review decision.
              “Under review” is sent as such, never as an absence. Students enrolled here by hand are not
              sent.
            </Muted>
          </p>
        </Card>
      )}
    </>
  );
}
