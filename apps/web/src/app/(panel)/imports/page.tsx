import type { Metadata } from 'next';
import Link from 'next/link';
import { ActionButton } from '@/components/ui/action-button';
import { InlineForm } from '@/components/ui/form-dialog';
import {
  ButtonLink,
  Card,
  EmptyState,
  Grid,
  Muted,
  PageHeader,
  Status,
  Steps,
  Table,
} from '@/components/ui/primitives';
import { revokeApiKey, uploadImport } from '@/features/imports/actions';
import { ApiKeyDialog } from '@/features/imports/api-key-dialog';
import { ENTITY_LABELS, IMPORT_STATUS } from '@/features/imports/labels';
import { listApiKeys, listImports } from '@/features/imports/queries';
import { formatSince } from '@/lib/format';

export const metadata: Metadata = { title: 'Data import' };

/** W05 step 1 / UC-13: upload, plus the institution's integration keys (NFR-E1). */
export default async function ImportsPage() {
  const [imports, keys] = await Promise.all([listImports(), listApiKeys()]);
  const now = new Date();
  const activeKeys = keys.filter((k) => !k.revokedAt);
  return (
    <>
      <PageHeader
        title="Data import"
        subtitle="People, rooms, courses and enrolments from your student information system."
      />
      <Steps steps={['Upload', 'Map columns', 'Validate', 'Commit']} current={0} />
      <Grid>
        <Card title="Upload a file">
          <InlineForm
            action={uploadImport}
            submitLabel="Upload"
            fields={[
              {
                name: 'entityType',
                label: 'The file contains',
                type: 'select',
                options: [
                  { value: 'USERS', label: 'People (students, instructors, admins)' },
                  { value: 'ROOMS', label: 'Rooms' },
                  { value: 'COURSES', label: 'Courses' },
                  { value: 'ENROLLMENTS', label: 'Enrolments' },
                ],
              },
              {
                name: 'file',
                label: 'File',
                type: 'file',
                accept: '.csv,.xlsx',
                hint: 'CSV or Excel (.xlsx), first row with column names, at most 10 MB. Turkish column names are recognised.',
              },
            ]}
          />
        </Card>
        <Card title="Automatic imports">
          <p style={{ marginBottom: 10 }}>
            <Muted>
              Your information system can send the same data as JSON to{' '}
              <code>/api/v1/integrations/imports</code>. Import people first, then courses, then enrolments.
            </Muted>
          </p>
          {activeKeys.length > 0 && (
            <Table head={['Key', 'Last used', '']}>
              {activeKeys.map((k) => (
                <tr key={k.id}>
                  <td>
                    {k.name}
                    <br />
                    <Muted>{k.keyPrefix}…</Muted>
                  </td>
                  <td>
                    <Muted>{k.lastUsedAt ? formatSince(k.lastUsedAt, now) : 'never'}</Muted>
                  </td>
                  <td>
                    <ActionButton
                      action={revokeApiKey.bind(null, k.id)}
                      label="Revoke"
                      variant="destructive"
                      confirm={{
                        title: `Revoke “${k.name}”?`,
                        intro: 'The system using it can no longer send data.',
                        confirmLabel: 'Revoke key',
                      }}
                    />
                  </td>
                </tr>
              ))}
            </Table>
          )}
          <div style={{ marginTop: 10 }}>
            <ApiKeyDialog />
          </div>
        </Card>
      </Grid>
      <Card title="Student information system">
        <p style={{ marginBottom: 10 }}>
          <Muted>
            With an EduMetrics connection, courses, instructors and students come in every day, and attendance
            goes back after each lecture.
          </Muted>
        </p>
        <ButtonLink href="/imports/sis" variant="secondary">
          EduMetrics connection
        </ButtonLink>
      </Card>
      <Card title="Recent imports">
        {imports.length === 0 ? (
          <EmptyState title="No imports yet" />
        ) : (
          <Table head={['File', 'Contains', 'Rows', 'Status', 'Started']}>
            {imports.map((job) => (
              <tr key={job.id}>
                <td>
                  <Link href={`/imports/${job.id}`}>{job.fileName ?? 'From the information system'}</Link>
                </td>
                <td>{ENTITY_LABELS[job.entityType]}</td>
                <td>{job.totalRows}</td>
                <td>
                  <Status tone={IMPORT_STATUS[job.status].tone}>{IMPORT_STATUS[job.status].label}</Status>
                </td>
                <td>
                  <Muted>{formatSince(job.createdAt, now)}</Muted>
                </td>
              </tr>
            ))}
          </Table>
        )}
      </Card>
    </>
  );
}
