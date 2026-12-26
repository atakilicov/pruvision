import type { Metadata } from 'next';
import { ActionButton } from '@/components/ui/action-button';
import { AutoRefresh } from '@/components/ui/auto-refresh';
import {
  Actions,
  BackLink,
  ButtonLink,
  Card,
  EmptyState,
  Kpi,
  Kpis,
  Muted,
  Note,
  PageHeader,
  Steps,
  Table,
} from '@/components/ui/primitives';
import { cancelImport, commitImport, confirmMapping } from '@/features/imports/actions';
import { ENTITY_LABELS, FAILURES, problemText } from '@/features/imports/labels';
import { MappingForm } from '@/features/imports/mapping-form';
import { getImport, problemRows } from '@/features/imports/queries';
import { formatNumber } from '@/lib/format';

export const metadata: Metadata = { title: 'Data import' };

const STEPS = ['Upload', 'Map columns', 'Validate', 'Commit'];
const STEP_OF = {
  UPLOADED: 1,
  MAPPING_PROPOSED: 1,
  VALIDATING: 2,
  VALIDATED: 2,
  COMMITTING: 3,
  COMMITTED: 4,
  FAILED: 1,
  CANCELLED: 0,
} as const;

/** W05 step 2 and W06 (UC-13 steps 3–5, 4a, SCN-06). */
export default async function ImportPage({ params, searchParams }: PageProps<'/imports/[id]'>) {
  const { id } = await params;
  const { remap } = await searchParams;
  const job = await getImport(id);
  const busy = job.status === 'VALIDATING' || job.status === 'COMMITTING';
  const showMapping = job.status === 'MAPPING_PROPOSED' || (job.status === 'VALIDATED' && remap === '1');
  const problems = job.status === 'VALIDATED' || job.status === 'COMMITTED' ? await problemRows(id) : null;
  const columns = problems ? job.detectedColumns.slice(0, 3) : [];

  return (
    <>
      {busy && <AutoRefresh seconds={2} />}
      <BackLink href="/imports">Data import</BackLink>
      <PageHeader
        title="Data import"
        subtitle={`${job.fileName ?? 'From the information system'} · ${ENTITY_LABELS[job.entityType]} · ${formatNumber(job.totalRows)} rows`}
        actions={
          ['MAPPING_PROPOSED', 'VALIDATED'].includes(job.status) && (
            <ActionButton
              action={cancelImport.bind(null, id)}
              label="Cancel import"
              confirm={{
                title: 'Cancel this import?',
                intro: 'Nothing has been imported yet. The file is deleted.',
                confirmLabel: 'Cancel import',
              }}
            />
          )
        }
      />
      <Steps steps={STEPS} current={STEP_OF[job.status]} />

      {showMapping && (
        <Card title="Map the columns">
          <p style={{ marginBottom: 12 }}>
            <Muted>
              PRUVISION proposed a field for each column it recognised. Correct only what is wrong.
            </Muted>
          </p>
          <MappingForm
            columns={job.detectedColumns}
            mapping={job.mapping ?? {}}
            fields={job.fields}
            sample={job.sample}
            action={confirmMapping.bind(null, id, job.detectedColumns)}
          />
        </Card>
      )}

      {busy && (
        <Card>
          <EmptyState
            title={job.status === 'VALIDATING' ? 'Checking every row…' : 'Importing the valid rows…'}
          >
            This page updates by itself.
          </EmptyState>
        </Card>
      )}

      {job.status === 'VALIDATED' && !showMapping && (
        <>
          <Kpis>
            <Kpi label="Valid rows" value={formatNumber(job.validRows)} note="will be imported" />
            <Kpi label="Skipped" value={formatNumber(job.invalidRows)} note="have a problem" />
          </Kpis>
          {job.validRows === 0 && (
            <Note>No row is valid. Correct the file and upload it again (nothing was imported).</Note>
          )}
          <Actions>
            <ButtonLink href={`/imports/${id}?remap=1`}>Back to mapping</ButtonLink>
            {job.invalidRows > 0 && (
              <ButtonLink href={`/files/imports/${id}`} icon="export" download>
                Download skipped rows
              </ButtonLink>
            )}
            {job.validRows > 0 && (
              <ActionButton
                action={commitImport.bind(null, id)}
                label={`Commit ${formatNumber(job.validRows)} ${job.validRows === 1 ? 'row' : 'rows'}`}
                variant="primary"
                pendingLabel="Starting…"
              />
            )}
          </Actions>
        </>
      )}

      {job.status === 'COMMITTED' && (
        <>
          <Kpis>
            <Kpi label="Imported" value={formatNumber(job.committedRows)} note="rows" />
            <Kpi label="Skipped" value={formatNumber(job.skippedRows)} note="rows" />
          </Kpis>
          {job.skippedRows > 0 && (
            <Note>
              Some rows were not imported. <a href={`/files/imports/${id}`}>Download the skipped rows</a> to
              correct them in the student information system, then import them again.
            </Note>
          )}
        </>
      )}

      {job.status === 'FAILED' && (
        <Note>{FAILURES[job.error ?? ''] ?? 'The import failed. Upload the file again.'}</Note>
      )}
      {job.status === 'CANCELLED' && (
        <Note tone="blue">This import was cancelled. Nothing was imported.</Note>
      )}

      {problems && problems.items.length > 0 && !showMapping && (
        <div style={{ marginTop: 16 }}>
          <Card title="Rows with a problem">
            <Table head={['Row', ...columns, 'Problem']}>
              {problems.items.map((row) => (
                <tr key={row.rowNumber}>
                  <td>{row.rowNumber}</td>
                  {columns.map((c) => (
                    <td key={c}>{row.raw[c]}</td>
                  ))}
                  <td>{row.errors.map(problemText).join('; ')}</td>
                </tr>
              ))}
            </Table>
            {problems.nextCursor && (
              <p style={{ marginTop: 10 }}>
                <Muted>Only the first 100 are shown; the download has all of them.</Muted>
              </p>
            )}
          </Card>
        </div>
      )}
    </>
  );
}
