import type { Metadata } from 'next';
import Link from 'next/link';
import { FormDialog } from '@/components/ui/form-dialog';
import { EmptyState, PageHeader, Table, Toolbar } from '@/components/ui/primitives';
import { createTerm } from '@/features/courses/actions';
import { listTerms } from '@/features/courses/queries';
import { CoursesTabs } from '@/features/courses/tabs';

export const metadata: Metadata = { title: 'Terms' };

function formatDay(day: string): string {
  return new Date(`${day}T12:00:00Z`).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

/** W04 / UC-12 step 1: the academic calendar. */
export default async function TermsPage() {
  const terms = await listTerms();
  return (
    <>
      <PageHeader
        title="Courses & timetables"
        subtitle="Terms, days without classes and session generation."
        actions={
          <FormDialog
            trigger="New term"
            triggerIcon="plus"
            title="New term"
            submitLabel="Create term"
            action={createTerm}
            fields={[
              { name: 'name', label: 'Name', placeholder: '2026-27 Fall' },
              { name: 'startsOn', label: 'First day of classes', type: 'date' },
              { name: 'endsOn', label: 'Last day of classes', type: 'date' },
            ]}
          />
        }
      />
      <Toolbar>
        <CoursesTabs current="terms" />
      </Toolbar>
      {terms.length === 0 ? (
        <EmptyState title="No terms yet">Create the current term to add courses and timetables.</EmptyState>
      ) : (
        <Table head={['Term', 'From', 'To']}>
          {terms.map((t) => (
            <tr key={t.id}>
              <td>
                <Link href={`/courses/terms/${t.id}`}>{t.name}</Link>
              </td>
              <td>{formatDay(t.startsOn)}</td>
              <td>{formatDay(t.endsOn)}</td>
            </tr>
          ))}
        </Table>
      )}
    </>
  );
}
