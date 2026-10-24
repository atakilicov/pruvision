import { Segmented } from '@/components/ui/primitives';

const TABS = [
  { key: 'courses', label: 'Courses', href: '/courses' },
  { key: 'rooms', label: 'Rooms', href: '/courses/rooms' },
  { key: 'terms', label: 'Terms', href: '/courses/terms' },
] as const;

/** W04 sections, as in the mock-up's segmented control. */
export function CoursesTabs({ current }: { current: (typeof TABS)[number]['key'] }) {
  return <Segmented items={TABS.map((t) => ({ label: t.label, href: t.href, active: t.key === current }))} />;
}

export const DAY_NAMES = ['', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
export const DAY_OPTIONS = [1, 2, 3, 4, 5, 6, 7].map((d) => ({
  value: String(d),
  label: ['', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'][d],
}));
