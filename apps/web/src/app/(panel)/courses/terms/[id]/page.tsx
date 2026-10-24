import type { Metadata } from 'next';
import { ActionButton } from '@/components/ui/action-button';
import { InlineForm } from '@/components/ui/form-dialog';
import { Actions, BackLink, Card, Grid, Muted, PageHeader, Table } from '@/components/ui/primitives';
import { addHoliday, generateSessions, removeHoliday } from '@/features/courses/actions';
import { getTerm } from '@/features/courses/queries';

export const metadata: Metadata = { title: 'Term' };

function formatDay(day: string): string {
  return new Date(`${day}T12:00:00Z`).toLocaleDateString('en-GB', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

/** W04 / UC-12 steps 1 and 4. */
export default async function TermPage({ params }: PageProps<'/courses/terms/[id]'>) {
  const { id } = await params;
  const { term, holidays } = await getTerm(id);
  return (
    <>
      <BackLink href="/courses/terms">Terms</BackLink>
      <PageHeader title={term.name} subtitle={`${formatDay(term.startsOn)} – ${formatDay(term.endsOn)}`} />
      <Grid>
        <Card title="Generate sessions">
          <p style={{ marginBottom: 12 }}>
            <Muted>
              Creates one session for every timetable slot in every week of the term, in the institution’s
              time zone. Days without classes and lectures that already started are skipped. Running it again
              only adds what is missing.
            </Muted>
          </p>
          <Actions>
            <ActionButton
              action={generateSessions.bind(null, id, true)}
              label="Preview"
              pendingLabel="Counting…"
            />
            <ActionButton
              action={generateSessions.bind(null, id, false)}
              label="Generate sessions"
              variant="primary"
              pendingLabel="Generating…"
            />
          </Actions>
        </Card>
        <Card title="Days without classes">
          {holidays.length === 0 ? (
            <p style={{ marginBottom: 12 }}>
              <Muted>None yet. Add public holidays before generating sessions.</Muted>
            </p>
          ) : (
            <Table head={['Date', 'Reason', '']}>
              {holidays.map((h) => (
                <tr key={h.id}>
                  <td>{formatDay(h.date)}</td>
                  <td>{h.reason}</td>
                  <td>
                    <ActionButton action={removeHoliday.bind(null, id, h.date)} label="Remove" />
                  </td>
                </tr>
              ))}
            </Table>
          )}
          <div style={{ marginTop: 12 }}>
            <InlineForm
              action={addHoliday.bind(null, id)}
              submitLabel="Add day"
              variant="secondary"
              fields={[
                { name: 'date', label: 'Date', type: 'date' },
                { name: 'reason', label: 'Reason', placeholder: 'Republic Day' },
              ]}
            />
          </div>
        </Card>
      </Grid>
    </>
  );
}
