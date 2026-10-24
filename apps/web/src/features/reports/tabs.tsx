import { Segmented } from '@/components/ui/primitives';

const TABS = [
  { key: 'attendance', label: 'Attendance', href: '/reports' },
  { key: 'exports', label: 'Exports', href: '/reports/exports' },
  { key: 'retention', label: 'Retention', href: '/reports/retention' },
  { key: 'audit', label: 'Audit log', href: '/reports/audit' },
] as const;

export function ReportsTabs({ current }: { current: (typeof TABS)[number]['key'] }) {
  return <Segmented items={TABS.map((t) => ({ label: t.label, href: t.href, active: t.key === current }))} />;
}

export function percent(ratio: number | null): string {
  return ratio === null ? '—' : `${Math.round(ratio * 1000) / 10}%`;
}
