import { useState } from 'react';

import { Group, PickerSheet, Row } from '@/components/ui';
import { useCourses, type Course } from '@/lib/api/queries';

/** The instructor's courses and the one in view; a row opens the picker when there are several. */
export function useCoursePicker() {
  const courses = useCourses();
  const [chosen, setChosen] = useState<string | undefined>();
  const [open, setOpen] = useState(false);
  const list = courses.data?.items ?? [];
  const course: Course | undefined = list.find((c) => c.id === chosen) ?? list[0];

  const picker =
    list.length > 1 ? (
      <>
        <Group>
          <Row title="Course" right={course?.code ?? ''} onPress={() => setOpen(true)} />
        </Group>
        <PickerSheet
          visible={open}
          title="Course"
          value={course?.id}
          options={list.map((c) => ({ value: c.id, label: c.code, detail: c.title }))}
          onCancel={() => setOpen(false)}
          onPick={(id) => {
            setChosen(id);
            setOpen(false);
          }}
        />
      </>
    ) : null;

  return { courses, course, picker };
}
