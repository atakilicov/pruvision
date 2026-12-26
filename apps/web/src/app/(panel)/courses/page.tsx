import type { Metadata } from 'next';
import { LinkSelect } from '@/components/ui/link-select';
import Link from 'next/link';
import { FormDialog } from '@/components/ui/form-dialog';
import { Icon } from '@/components/ui/icon';
import { EmptyState, LinkRow, Muted, PageHeader, Table, Toolbar } from '@/components/ui/primitives';
import { createCourse } from '@/features/courses/actions';
import { defaultTerm, listCourses, listMembers, listRooms, listTerms } from '@/features/courses/queries';
import { CoursesTabs, DAY_NAMES } from '@/features/courses/tabs';
import search from '@/features/users/users.module.css';

export const metadata: Metadata = { title: 'Courses' };

function href(termId: string | undefined, q?: string, cursor?: string): string {
  const params = new URLSearchParams();
  if (termId) params.set('term', termId);
  if (q) params.set('q', q);
  if (cursor) params.set('cursor', cursor);
  const query = params.toString();
  return query ? `/courses?${query}` : '/courses';
}

/** W04 / UC-12 step 2: the courses of a term. */
export default async function CoursesPage({ searchParams }: PageProps<'/courses'>) {
  const params = await searchParams;
  const [terms, instructors, rooms] = await Promise.all([listTerms(), listMembers('INSTRUCTOR'), listRooms()]);
  const termId = typeof params.term === 'string' ? params.term : defaultTerm(terms)?.id;
  const q = typeof params.q === 'string' ? params.q.trim() : undefined;
  const cursor = typeof params.cursor === 'string' ? params.cursor : undefined;
  const page = termId ? await listCourses({ termId, q, cursor }) : { items: [], nextCursor: null };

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
                  options: instructors.items.map((i) => ({
                    value: i.id,
                    label: i.invited ? `${i.name} (invited)` : i.name,
                  })),
                  hint: 'No active instructors yet. Invite them in Users & roles; you can assign them later.',
                },
                {
                  name: 'lectureDays',
                  label: 'Weekly lectures (optional)',
                  type: 'checkboxes',
                  options: [1, 2, 3, 4, 5, 6].map((d) => ({ value: String(d), label: DAY_NAMES[d] })),
                },
                { name: 'lectureStart', label: 'Lectures start', type: 'time', defaultValue: '09:00' },
                {
                  name: 'lectureLength',
                  label: 'Length',
                  type: 'select',
                  defaultValue: '50',
                  options: [
                    { value: '50', label: '50 minutes' },
                    { value: '80', label: '1 hour 20 minutes' },
                    { value: '110', label: '1 hour 50 minutes' },
                    { value: '170', label: '2 hours 50 minutes' },
                  ],
                },
                {
                  name: 'lectureRoom',
                  label: 'Lecture room',
                  type: 'select',
                  options: rooms.map((r) => ({ value: r.id, label: r.name })),
                  hint: 'Only needed with lecture days. More lectures can be added on the course page.',
                },
              ]}
            />
          )
        }
      />
      <Toolbar>
        <CoursesTabs current="courses" />
        {termId && (
          <form className={search.search} role="search" action="/courses">
            <Icon name="search" size={14} />
            <label className="visually-hidden" htmlFor="course-search">
              Search code or title
            </label>
            <input id="course-search" name="q" defaultValue={q} placeholder="Search code or title" />
            <input type="hidden" name="term" value={termId} />
          </form>
        )}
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
        <EmptyState title={q ? `No course matches “${q}”` : 'No courses in this term'}>
          {q ? 'Search by course code or title.' : 'Create them here or import them from a file.'}
        </EmptyState>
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
      <nav className={search.pager} aria-label="Pages">
        {cursor && <Link href={href(termId, q)}>First page</Link>}
        {page.nextCursor && <Link href={href(termId, q, page.nextCursor)}>Next page</Link>}
      </nav>
    </>
  );
}
