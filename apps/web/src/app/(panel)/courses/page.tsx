import type { Metadata } from 'next';
import { LinkSelect } from '@/components/ui/link-select';
import Link from 'next/link';
import { FormDialog } from '@/components/ui/form-dialog';
import { EmptyState, LinkRow, Muted, PageHeader, Table, Toolbar } from '@/components/ui/primitives';
import { createCourse } from '@/features/courses/actions';
import { listCourses, listMembers, listTerms } from '@/features/courses/queries';
import { CoursesTabs } from '@/features/courses/tabs';

export const metadata: Metadata = { title: 'Courses' };

/** W04 / UC-12 step 2: the courses of a term. */
export default async function CoursesPage({ searchParams }: PageProps<'/courses'>) {
  const params = await searchParams;
  const [terms, instructors] = await Promise.all([listTerms(), listMembers('INSTRUCTOR')]);
  const termId = typeof params.term === 'string' ? params.term : terms[0]?.id;
  const q = typeof params.q === 'string' ? params.q.trim() : undefined;
  const page = termId ? await listCourses({ termId, q }) : { items: [], nextCursor: null };

  return (
    <>
      <PageHeader
        title="Courses & timetables"
        subtitle="Courses, rooms and the weekly timetable from which sessions are generated."
        actions={
          terms.length > 0 && (
            <FormDialog
              trigger="New course"
              triggerIcon="plus"
              title="New course"
              submitLabel="Create course"
              action={createCourse}
              fields={[
                {
                  name: 'termId',
                  label: 'Term',
                  type: 'select',
                  options: terms.map((t) => ({ value: t.id, label: t.name })),
                  defaultValue: termId,
                },
                { name: 'code', label: 'Code', placeholder: 'COMP4902' },
                { name: 'title', label: 'Title' },
                { name: 'department', label: 'Department', hint: 'Optional; reports group by it.' },
                {
                  name: 'instructors',
                  label: 'Instructors',
                  type: 'checkboxes',
                  options: instructors.map((i) => ({ value: i.id, label: i.name })),
                  hint: 'No active instructors yet. Invite them in Users & roles; you can assign them later.',
                },
              ]}
            />
          )
        }
      />
      <Toolbar>
        <CoursesTabs current="courses" />
        {terms.length > 1 && (
          <LinkSelect
            label="Term"
            value={`/courses?term=${termId ?? ''}`}
            options={terms.map((t) => ({ label: t.name, href: `/courses?term=${t.id}` }))}
          />
        )}
      </Toolbar>
      {terms.length === 0 ? (
        <EmptyState title="Create a term first">
          Courses belong to a term. Open <Link href="/courses/terms">Terms</Link> to add one.
        </EmptyState>
      ) : page.items.length === 0 ? (
        <EmptyState title="No courses in this term">Create them here or import them from a file.</EmptyState>
      ) : (
        <Table head={['Code', 'Title', 'Department', 'Instructors', '']}>
          {page.items.map((c) => (
            <LinkRow key={c.id} href={`/courses/${c.id}`} title={c.code}>
              <td>{c.title}</td>
              <td>{c.department ?? <Muted>—</Muted>}</td>
              <td>
                {c.instructors.length ? (
                  c.instructors.map((i) => i.fullName).join(', ')
                ) : (
                  <Muted>none yet</Muted>
                )}
              </td>
            </LinkRow>
          ))}
        </Table>
      )}
    </>
  );
}
