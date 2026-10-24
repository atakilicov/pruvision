'use client';

import { useRouter } from 'next/navigation';
import { selectClass } from './primitives';

/** A labelled select whose options are pages, e.g. one per term (filters stay in the URL). */
export function LinkSelect({
  label,
  options,
  value,
}: {
  label: string;
  options: { label: string; href: string }[];
  value: string;
}) {
  const router = useRouter();
  const id = `pick-${label.replace(/\W+/g, '-').toLowerCase()}`;
  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8, fontSize: 13 }}>
      <label htmlFor={id}>{label}</label>
      <select
        id={id}
        className={selectClass}
        style={{ width: 'auto', minWidth: 160 }}
        value={value}
        onChange={(event) => router.push(event.target.value)}
      >
        {options.map((o) => (
          <option key={o.href} value={o.href}>
            {o.label}
          </option>
        ))}
      </select>
    </span>
  );
}
